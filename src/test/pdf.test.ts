import { describe, expect, it } from "vitest";
import { DEFAULT_SCALE } from "@/lib/scale-default";
import { pdfText } from "@/lib/pdf";
import { panelPdf } from "@/lib/pdf-panel";
import { reportPdf } from "@/lib/pdf-report";
import { scoreRisk } from "@/lib/scoring";

const tools = { t: (k: string) => k, loc: (v: unknown) => (v as { es?: string } | null)?.es ?? "", lang: "es" as const };
const ref = { companies: [], units: [], scales: {} };
const item = (i: number) => ({ id: `i${i}`, declaration: i % 2 ? "OC" : "PT", review: "pending", disposition: "keep", events: i % 2 ? [{ description: `Evento ${i}`, gross: "10", currency: "1", occurred_on: "2026-11-02" }] : [], base: { risk: { code: i, risk: "Riesgo ficticio con descripción larga ".repeat(3), probability: 3, impacts: {} }, controls: [] } });
const report = (status: string) => reportPdf(tools as never, {
  report: { period: "2026-11-01", status, user_name: "Dueño", late: true } as never, items: Array.from({ length: 120 }, (_, i) => item(i + 1)) as never, plans: [], ref, catalog: [],
  records: [{ item_id: "i1", class: "OC", code: "OC0001112026" }] as never,
}).doc;
const textOf = (d: { output: () => string; internal: unknown }) => (d.internal as { pages: string[][] }).pages.flat().join("\n");
describe("PDF", () => {
  it("keeps accents and replaces what the font lacks", () => {
    expect(pdfText("Año → ≥ 5 “ñ” – € 漢 ő")).toBe("Año -> >= 5 “ñ” – € ? o");
    expect(pdfText(null)).toBe("");
  });
  it("says when a report is not official and leaves final codes out", () => {
    const draft = report("draft"), done = report("approved");
    expect(draft.getNumberOfPages()).toBeGreaterThan(3);
    expect(textOf(draft)).toContain("pdfNotOfficial");
    expect(textOf(draft)).not.toContain("OC0001112026");
    expect(textOf(done)).toContain("OC0001112026");
    expect(textOf(done)).not.toContain("pdfNotOfficial");
  });
  it("lists every risk of the panel, also with none", () => {
    const s = scoreRisk({ probability: 4, impacts: {}, controls: [] }, DEFAULT_SCALE);
    const make = (n: number) => panelPdf(tools as never, { title: "Todas", filters: [["Tipo", "Legal"]], scale: DEFAULT_SCALE, overduePlans: 2, risks: Array.from({ length: n }, (_, i) => ({ code: i + 1, risk: "Riesgo", area: "", status: "validado", needsReview: false, scale: DEFAULT_SCALE, s })) }).doc;
    expect(textOf(make(300))).toContain("R300");
    expect(make(0).getNumberOfPages()).toBe(1);
  });
});
