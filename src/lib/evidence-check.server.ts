// What an evidence file really is. The browser's file type and the extension are never trusted: the bytes must match the extension,
// and files with macros, scripts, encryption or misleading names are refused.
import { inflateRawSync } from "node:zlib";

export type CheckError = "signature" | "macros" | "encrypted" | "active" | "double" | "corrupt";
const MIME: Record<string, string> = {
  pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xls: "application/vnd.ms-excel",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", csv: "text/csv", txt: "text/plain", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
};
export const mimeOf = (ext: string) => MIME[ext] ?? "application/octet-stream";

const RISKY = /\.(exe|dll|scr|com|bat|cmd|ps1|vbs|vbe|js|jse|wsf|wsh|hta|msi|jar|sh|py|php|asp|aspx|html?|svg|xlsm|xlsb|docm|dotm|pptm|zip|rar|7z|iso|lnk|reg)\b/i;
const MAX_UNZIPPED = 100 * 1024 * 1024;

type Entry = { name: string; method: number; packed: number; size: number; offset: number; encrypted: boolean };

/** Reads a zip's directory. Null = not a readable zip. */
function zipEntries(b: Buffer): Entry[] | null {
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0 || end + 22 > b.length) return null;
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  const out: Entry[] = [];
  for (let i = 0; i < count; i++) {
    if (at + 46 > b.length || b.readUInt32LE(at) !== 0x02014b50) return null;
    const n = b.readUInt16LE(at + 28);
    out.push({ encrypted: (b.readUInt16LE(at + 8) & 1) === 1, method: b.readUInt16LE(at + 10), packed: b.readUInt32LE(at + 20), size: b.readUInt32LE(at + 24), offset: b.readUInt32LE(at + 42), name: b.toString("utf8", at + 46, at + 46 + n) });
    at += 46 + n + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return out;
}
function unzip(b: Buffer, e: Entry): string {
  const start = e.offset + 30 + b.readUInt16LE(e.offset + 26) + b.readUInt16LE(e.offset + 28);
  const raw = b.subarray(start, start + e.packed);
  return (e.method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: 5 * 1024 * 1024 })).toString("utf8");
}

function checkOffice(b: Buffer, main: string): CheckError | null {
  // An Office file with a password is an OLE container, not a zip.
  if (b.length > 8 && b.readUInt32BE(0) === 0xd0cf11e0) return b.includes(Buffer.from("EncryptedPackage", "utf16le")) ? "encrypted" : "signature";
  if (b.readUInt32BE(0) !== 0x504b0304) return "signature";
  const entries = zipEntries(b);
  if (!entries) return "corrupt";
  if (entries.some((e) => e.encrypted)) return "encrypted";
  if (entries.reduce((n, e) => n + e.size, 0) > MAX_UNZIPPED) return "corrupt";
  const types = entries.find((e) => e.name === "[Content_Types].xml");
  if (!types || !entries.some((e) => e.name === main)) return "signature";
  if (entries.some((e) => /vbaProject|vbaData|macrosheets\//i.test(e.name)) || /macroEnabled|vbaProject/i.test(unzip(b, types))) return "macros";
  if (entries.some((e) => /activeX|\/embeddings\/.*\.(bin|exe)$/i.test(e.name))) return "active";
  return null;
}

function checkXls(b: Buffer): CheckError | null {
  if (b.length < 512 || !b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) return "signature";
  const has = (s: string) => b.includes(Buffer.from(s, "utf16le"));
  if (has("EncryptedPackage")) return "encrypted";
  if (has("_VBA_PROJECT") || has("VBA_PROJECT_CUR") || has("Macros")) return "macros";
  if (!has("Workbook") && !has("Book")) return "signature";
  // The workbook's first record; a password adds a FILEPASS record (0x2F) in the first few.
  const bof = b.indexOf(Buffer.from([0x09, 0x08, 0x10, 0x00, 0x00, 0x06, 0x05, 0x00]));
  for (let at = bof, i = 0; at >= 0 && at + 4 <= b.length && i < 12; i++) {
    if (b.readUInt16LE(at) === 0x2f) return "encrypted";
    at += 4 + b.readUInt16LE(at + 2);
  }
  // A sheet record of type 1 is an Excel 4.0 macro sheet.
  for (let at = b.indexOf(Buffer.from([0x85, 0x00])); at >= 0 && at + 12 < b.length; at = b.indexOf(Buffer.from([0x85, 0x00]), at + 1)) {
    const len = b.readUInt16LE(at + 2);
    if (len >= 8 && len < 80 && (b[at + 8] ?? 9) <= 2 && b[at + 9] === 1) return "macros";
  }
  return null;
}

function checkPdf(b: Buffer): CheckError | null {
  if (b.indexOf("%PDF-") < 0 || b.indexOf("%PDF-") > 1024) return "signature";
  if (b.lastIndexOf("%%EOF") < 0) return "corrupt";
  // Names can be written with #xx escapes to hide them.
  const text = b.toString("latin1").replace(/#([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  if (/\/Encrypt[\s/<\d]/.test(text)) return "encrypted";
  if (/\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA)[\s/<([\d]/.test(text)) return "active";
  return null;
}

function checkText(b: Buffer): CheckError | null {
  for (const c of b) if (c === 0 || (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12)) return "signature";
  if (b.subarray(0, 4).toString("latin1") === "%PDF" || /^\s*(<!doctype|<html|<script|<\?php|<svg|#!)/i.test(b.subarray(0, 200).toString("latin1"))) return "active";
  return null;
}

/** Null when the content matches the extension and is safe to keep. */
export function checkEvidence(name: string, ext: string, b: Buffer): CheckError | null {
  if (RISKY.test(name.slice(0, name.length - ext.length - 1))) return "double";
  try {
    switch (ext) {
      case "pdf": return checkPdf(b);
      case "xlsx": return checkOffice(b, "xl/workbook.xml");
      case "docx": return checkOffice(b, "word/document.xml");
      case "xls": return checkXls(b);
      case "jpg": case "jpeg": return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b.lastIndexOf(Buffer.from([0xff, 0xd9])) > 0 ? null : "signature";
      case "png": return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && b.includes("IEND") ? null : "signature";
      case "csv": case "txt": return checkText(b);
      default: return "signature";
    }
  } catch {
    return "corrupt";
  }
}
