// The common sheet of the application's PDFs: PRISMA header, footer with page numbers, tables and level colours.
import { jsPDF } from "jspdf";
import { autoTable, type CellDef, type UserOptions } from "jspdf-autotable";
import type { Lang, TKey } from "./i18n";
import { levelDef, textOn, type LevelKey, type ScaleSet } from "./scoring";

export type PdfTools = { t: (k: TKey) => string; loc: (v: unknown) => string; lang: Lang };
export type PdfCell = string | number | CellDef;
const NAVY = "#102B46", TEAL = "#008D83", GOLD = "#C7A15B", MUTED = "#5B6875", LINE = "#D5DBE1";
export const PAGE = { left: 14, right: 196, width: 182, top: 30, bottom: 279 };

/** The PDF's built-in fonts cover Western European text only; anything else is written with its nearest equivalent. */
export function pdfText(v: unknown): string {
  return String(v ?? "").replaceAll("→", "->").replaceAll("≥", ">=").replaceAll("≤", "<=").replace(/[\u00a0\u2000-\u200a\u202f]/g, " ").replace(/[\u200b-\u200f\ufeff]/g, "").normalize("NFC")
    .replace(/[^\t\n\u0020-\u007e\u00a1-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu, (c) => { const b = c.normalize("NFKD").replace(/[\u0300-\u036f]/g, ""); return /^[\u0020-\u007e]+$/.test(b) ? b : "?"; });
}

/** The mark of public/brand/prisma-mark.svg, drawn as vectors. `k` = millimetres per SVG unit. */
function mark(doc: jsPDF, x: number, y: number, k: number) {
  const shape = (color: string, pts: number[][]) => { doc.setFillColor(color); const [first = [0, 0], ...rest] = pts; doc.lines(rest.map((p, i) => { const q = pts[i] ?? first; return [(p[0] ?? 0) - (q[0] ?? 0), (p[1] ?? 0) - (q[1] ?? 0)]; }), x + (first[0] ?? 0) * k, y + (first[1] ?? 0) * k, [k, k], "F", true); };
  shape(TEAL, [[0, 30], [29.5, 14], [29.5, 109], [0, 92]]);
  shape(NAVY, [[29.5, 14], [52, 0], [100, 26], [100, 54]]);
  shape(GOLD, [[44.5, 88], [100, 57], [100, 84], [44.5, 114]]);
  const c = 9.5 * 0.5523;
  doc.setFillColor(NAVY);
  doc.lines([[14.5, 0], [c, 0, 9.5, 9.5 - c, 9.5, 9.5], [0, c, c - 9.5, 9.5, -9.5, 9.5], [-14.5, 0]], x + 45 * k, y + 45 * k, [k, k], "F", true);
}

export type Sheet = ReturnType<typeof newSheet>;
export function newSheet({ t, loc, lang }: PdfTools, title: string, subtitle: string) {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const generated = new Date().toLocaleString(lang === "es" ? "es-GT" : "en-US", { dateStyle: "long", timeStyle: "short" });
  let y = PAGE.top + 4;
  doc.setProperties({ title: `${title} — ${subtitle}`, author: t("appName"), creator: t("appName"), subject: title });
  doc.setLanguage(lang);
  const room = (h: number) => { if (y + h > PAGE.bottom) { doc.addPage(); y = PAGE.top; } };
  const text = (v: string, size = 9.5, color = "#1D2733", style: "normal" | "bold" = "normal", gap = 1.5) => {
    doc.setFont("helvetica", style); doc.setFontSize(size); doc.setTextColor(color);
    const step = size * 0.45;
    for (const line of doc.splitTextToSize(pdfText(v), PAGE.width) as string[]) { room(step); doc.setFont("helvetica", style); doc.setFontSize(size); doc.setTextColor(color); doc.text(line, PAGE.left, y + step * 0.75); y += step; }
    y += gap;
  };
  const clean = (c: PdfCell): PdfCell => (typeof c === "object" ? { ...c, content: pdfText(c.content) } : pdfText(c));
  return {
    doc, text, room,
    get y() { return y; },
    set y(v: number) { y = v; },
    generated,
    title() { text(title, 16, NAVY, "bold", 0.5); text(subtitle, 11.5, "#1D2733", "normal", 2.5); },
    heading(v: string) { room(36); y += 3; text(v, 12, NAVY, "bold", 1.5); },
    note(v: string) { text(v, 8.5, MUTED); },
    /** A framed line that has to be read, such as "this is not official". */
    notice(v: string, strong: boolean) {
      doc.setFont("helvetica", "bold"); doc.setFontSize(9.5);
      const lines = doc.splitTextToSize(pdfText(v), PAGE.width - 8) as string[], h = lines.length * 4.4 + 4;
      room(h);
      doc.setDrawColor(strong ? "#B42318" : TEAL); doc.setLineWidth(0.4); doc.rect(PAGE.left, y, PAGE.width, h); doc.setTextColor(strong ? "#B42318" : "#005E57"); doc.text(lines, PAGE.left + 4, y + 5.4); y += h + 3;
    },
    table(head: string[], body: PdfCell[][], columns: UserOptions["columnStyles"] = {}) {
      autoTable(doc, { startY: y, margin: { left: PAGE.left, right: 14, top: PAGE.top, bottom: 297 - PAGE.bottom }, theme: "grid", ...(head.length ? { head: [head.map(pdfText)] } : {}), body: body.map((r) => r.map(clean)), columnStyles: columns ?? {}, rowPageBreak: "avoid",
        styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.6, lineColor: LINE, lineWidth: 0.15, textColor: "#1D2733", overflow: "linebreak", valign: "top" }, headStyles: { fillColor: NAVY, textColor: "#FFFFFF", fontStyle: "bold" } });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 3;
    },
    /** Pairs of label and value, two per row. */
    facts(pairs: Array<[string, string]>) {
      const cell = (p?: [string, string]): PdfCell[] => (p ? [{ content: p[0], styles: { textColor: MUTED } }, p[1] || "—"] : ["", ""]);
      this.table([], Array.from({ length: Math.ceil(pairs.length / 2) }, (_, i) => [...cell(pairs[i * 2]), ...cell(pairs[i * 2 + 1])]), { 0: { cellWidth: 32 }, 1: { cellWidth: 59 }, 2: { cellWidth: 32 }, 3: { cellWidth: 59 } });
    },
    level(scale: ScaleSet, key: LevelKey, suffix = ""): PdfCell {
      const d = levelDef(scale, key);
      return { content: loc(d.name) + suffix, styles: { fillColor: d.color, textColor: textOn(d.color), fontStyle: "bold", halign: "center" } };
    },
    /** Header and footer go on last, when the number of pages is known. */
    finish(name: string, footer: string) {
      const pages = doc.getNumberOfPages();
      for (let p = 1; p <= pages; p++) {
        doc.setPage(p);
        mark(doc, PAGE.left, 8, 0.125);
        doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(NAVY); doc.text("PRISMA CHN", PAGE.left + 16, 14);
        doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(MUTED); doc.text(pdfText(t("brandDescriptor")), PAGE.left + 16, 18.5);
        doc.text(pdfText(title), PAGE.right, 14, { align: "right" }); doc.text(pdfText(`${t("pdfGenerated")}: ${generated}`), PAGE.right, 18.5, { align: "right" });
        doc.setDrawColor(GOLD); doc.setLineWidth(0.5); doc.line(PAGE.left, 24.5, PAGE.right, 24.5);
        doc.setDrawColor(LINE); doc.setLineWidth(0.2); doc.line(PAGE.left, 283, PAGE.right, 283);
        doc.text(pdfText(`${t("appName")} · ${footer}`), PAGE.left, 288); doc.text(pdfText(t("pdfPage").replace("{a}", String(p)).replace("{b}", String(pages))), PAGE.right, 288, { align: "right" });
      }
      return { doc, save: () => { doc.save(name); } };
    },
  };
}
