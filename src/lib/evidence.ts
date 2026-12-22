import type { Tables } from "@/integrations/supabase/types";
import type { TKey } from "./i18n";

export type EvidenceFile = Tables<"evidence_files">;
export type EvidenceItem = Omit<Tables<"evidence_links">, "evidence_id"> & { file: EvidenceFile };
export type EvidenceConfig = { maxMb: number; maxFiles: number; extensions: string[]; required: string[] };

export const EVIDENCE_EXTENSIONS = ["pdf", "xlsx", "xls", "docx", "csv", "txt", "jpg", "jpeg", "png"] as const;
/** Movements an administrator can make depend on evidence. */
export const EVIDENCE_MOVEMENTS = ["risk_change", "control_change", "control_execution", "plan_update", "plan_step", "plan_close"] as const;

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
export function parseEvidenceConfig(v: unknown): EvidenceConfig {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  return { maxMb: Number(o["max_mb"]) || 5, maxFiles: Number(o["max_files"]) || 5, extensions: strings(o["extensions"]), required: strings(o["required"]) };
}

const ERRORS: Record<string, TKey> = {
  "evidence required": "evRequired", "evidence: file type not allowed": "evErrType", "evidence: empty file": "evErrEmpty", "evidence: file too large": "evErrSize", "evidence: too many files": "evErrCount",
  "evidence: signature": "evErrSignature", "evidence: macros": "evErrMacros", "evidence: encrypted": "evErrEncrypted", "evidence: active": "evErrActive", "evidence: double": "evErrDouble", "evidence: corrupt": "evErrCorrupt",
  "evidence: infected": "evErrInfected", "evidence: storage": "evErrStorage", "evidence: scanner": "evErrScanner", "evidence: not available": "evErrGone", "evidence: already sent": "evErrSent", "evidence: own file": "evErrOwn",
  "not allowed": "evErrPermission",
};
/** The database's and server's evidence messages in the user's language; any other message is returned as it is. */
export const evidenceError = (message: string, t: (k: TKey) => string): string => {
  const key = ERRORS[message];
  return key ? t(key) : message;
};

/** The problem the browser can already see, before sending anything. The server checks everything again. */
export function preCheck(file: { name: string; size: number }, cfg: EvidenceConfig): string | null {
  const ext = file.name.includes(".") ? (file.name.split(".").pop() ?? "").toLowerCase() : "";
  if (!cfg.extensions.includes(ext)) return "evidence: file type not allowed";
  if (file.size === 0) return "evidence: empty file";
  if (file.size > cfg.maxMb * 1048576) return "evidence: file too large";
  return null;
}

export const fileSize = (n: number) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** crypto.randomUUID exists only on https and localhost; the bank's server may still be on http. */
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
