import { describe, expect, it } from "vitest";
import { exportName, exportRows, matchesRecord, R1_COLUMNS, R2_COLUMNS, recordTotals, type RoRecord } from "@/lib/ro-records";
import { buildXlsx } from "@/lib/xlsx";

const rec = (code: string, more: Partial<RoRecord> = {}, data: Record<string, unknown> = {}) => ({ code, class: code.slice(0, 2), period: "2026-12-01", currency: null, gross: null, net: null, recovered_cover: null, recovered_other: null, ...more, data: { gerencia: "Operaciones", riesgo: "Falla", riesgo_codigo: "RO-01", ...data } }) as unknown as RoRecord;
const rows = [
  rec("OC0002122026", { currency: "1", gross: 0.1, net: 0.1 }), rec("OC0001122026", { currency: "1", gross: 0.2, net: 0.2 }, { descripcion: "=1+1", cuenta: "00123" }),
  rec("OC0003122026", { currency: "2", gross: 50, net: 40 }), rec("PT0001122026"), rec("PT0002112026", { period: "2026-11-01" }, { gerencia: "Negocios", procedimiento: "Uno | Dos", procedimiento_codigo: "P1 | P2" }),
];
describe("event database", () => {
  it("counts losses of events only, by currency", () => {
    expect(recordTotals(rows)).toEqual({ oc: 3, pt: 2, national: { gross: 0.3, net: 0.3 }, foreign: { gross: 50, net: 40 } });
  });
  it("combines filters", () => {
    const n = (f: Parameters<typeof matchesRecord>[1]) => rows.filter((r) => matchesRecord(r, f)).length;
    expect([n({}), n({ month: "12" }), n({ class: "PT", month: "12" }), n({ unit: "Negocios" }), n({ proc: "Dos" }), n({ q: "oc0001" }), n({ q: "FALLA", class: "OC" })]).toEqual([5, 4, 1, 1, 1, 1, 3]);
  });
  it("keeps each class in its own file, in code order", () => {
    const r1 = exportRows(rows, "R1"), r2 = exportRows(rows, "R2");
    expect([R1_COLUMNS.length, R2_COLUMNS.length]).toEqual([31, 16]);
    expect(r1.rows.map((r) => r[5])).toEqual(["OC0001122026", "OC0002122026", "OC0003122026"]);
    expect(r2.rows.map((r) => r[5])).toEqual(["PT0002112026", "PT0001122026"]);
    expect(R2_COLUMNS.some((c) => /Monto|Fecha|Municipio|moneda/i.test(c.title))).toBe(false);
    expect([exportName("R1", { year: "2026", month: "12" }), exportName("R2", {})]).toEqual(["R1_2026_12.xlsx", "R2_historico.xlsx"]);
  });
  it("writes typed text as text, never as a formula", () => {
    const { columns, rows: body } = exportRows(rows, "R1");
    const s = new TextDecoder().decode(buildXlsx("R1", columns, body));
    expect(s).toContain('<t xml:space="preserve">=1+1</t>');
    expect(s).toContain('<t xml:space="preserve">00123</t>');
    expect(s).not.toContain("<f>");
  });
});
