// The event database (BDD RO): its rows, filters, totals and the two Excel files, R1 (OC) and R2 (PT).
import type { Tables } from "@/integrations/supabase/types";
import { normName } from "./catalogs";
import type { Cell, Column } from "./xlsx";

export type RoRecord = Tables<"ro_records">;
export type RoFilter = { year?: string | undefined; month?: string | undefined; class?: string | undefined; unit?: string | undefined; proc?: string | undefined; q?: string | undefined };

/** A value of the photograph taken at closing. */
export function snap(r: Pick<RoRecord, "data">, key: string): string {
  const d = r.data && typeof r.data === "object" && !Array.isArray(r.data) ? (r.data as Record<string, unknown>)[key] : null;
  return typeof d === "string" ? d : typeof d === "number" ? String(d) : "";
}
export const procedures = (r: Pick<RoRecord, "data">) => { const c = snap(r, "procedimiento_codigo").split(" | "), n = snap(r, "procedimiento").split(" | "); return n.filter(Boolean).map((name, i) => ({ code: c.length === n.length ? (c[i] ?? "") : "", name })); };

export function matchesRecord(r: RoRecord, f: RoFilter): boolean {
  return (!f.year || r.period.slice(0, 4) === f.year) && (!f.month || r.period.slice(5, 7) === f.month) && (!f.class || r.class === f.class)
    && (!f.unit || snap(r, "gerencia") === f.unit) && (!f.proc || procedures(r).some((p) => p.name === f.proc))
    && (!f.q?.trim() || [r.code, snap(r, "riesgo_codigo"), snap(r, "riesgo_interno"), snap(r, "riesgo"), snap(r, "descripcion")].some((x) => normName(x).includes(normName(f.q ?? ""))));
}

const cents = (n: number | null) => Math.round((n ?? 0) * 100);
/** Losses count events only and are never added across currencies. */
export function recordTotals(rows: RoRecord[]) {
  const oc = rows.filter((r) => r.class === "OC");
  const by = (cur: string) => { const x = oc.filter((r) => r.currency === cur); return { gross: x.reduce((s, r) => s + cents(r.gross), 0) / 100, net: x.reduce((s, r) => s + cents(r.net), 0) / 100 }; };
  return { oc: oc.length, pt: rows.length - oc.length, national: by("1"), foreign: by("2") };
}

type Col = Column & { of: (r: RoRecord) => Cell };
const t = (title: string, key: string, width?: number): Col => ({ title, ...(width ? { width } : {}), of: (r) => snap(r, key) || null });
const d = (title: string, key: string): Col => ({ title, width: 14, of: (r) => ({ date: snap(r, key) || null }) });
const n = (title: string, key: "gross" | "recovered_cover" | "recovered_other" | "net"): Col => ({ title, width: 16, of: (r) => ({ number: r[key] }) });
const code: Col = { title: "Código de identificación del evento", width: 18, of: (r) => r.code };
/** Dictionary columns 01-31, in GAR's order. File headers are always in Spanish: they are the bank's format, not the screen's. */
export const R1_COLUMNS: Col[] = [
  t("Mes", "mes", 14), t("Año", "anio", 8), t("Área que reporta", "area_reporta", 28), t("Gerencia que reporta", "gerencia", 28), t("Departamento", "departamento", 28), code,
  t("Código de tipo de evento", "tipo_evento", 12), t("Código de factor de riesgo", "factor", 12), t("Código de línea de negocio", "linea", 12), t("Descripción del evento", "descripcion", 44),
  t("Código de probabilidad/frecuencia", "probabilidad", 14), t("Código de impacto o severidad", "severidad", 14), t("Código de proceso o área con que guarda relación", "proceso", 16), t("Detalle de otro proceso o área", "proceso_otro", 24),
  t("Código de procedimiento", "procedimiento_codigo", 18), t("Procedimiento", "procedimiento", 36), d("Fecha de ocurrencia", "fecha_ocurrencia"), d("Fecha de descubrimiento", "fecha_descubrimiento"), d("Fecha de registro contable", "fecha_contable"),
  t("Código de municipio", "municipio", 12), t("Código de moneda", "moneda", 10), n("Monto bruto de pérdida", "gross"), n("Monto recuperado con coberturas", "recovered_cover"), n("Otras recuperaciones", "recovered_other"), n("Saldo de pérdida", "net"),
  t("Código de cuenta contable asociada", "cuenta", 20), t("Código de tipo de riesgo asociado", "riesgo_asociado", 12), t("Descripción de otros riesgos asociados", "riesgo_asociado_otro", 24), t("Código de riesgo", "riesgo_codigo", 14), t("Riesgo", "riesgo", 50), t("Tipo de matriz", "tipo_matriz", 16),
];
export const R2_COLUMNS: Col[] = [
  t("Mes", "mes", 14), t("Año", "anio", 8), t("Área que reporta", "area_reporta", 28), t("Gerencia que reporta", "gerencia", 28), t("Departamento", "departamento", 28), code,
  t("Código de tipo de evento", "tipo_evento", 12), t("Código de factor de riesgo", "factor", 12), t("Código de línea de negocio", "linea", 12), t("Código de probabilidad/frecuencia", "probabilidad", 14), t("Código de impacto o severidad", "severidad", 14),
  t("Código de procedimiento", "procedimiento_codigo", 18), t("Procedimiento", "procedimiento", 36), t("Código de riesgo", "riesgo_codigo", 14), t("Riesgo", "riesgo", 50), t("Tipo de matriz", "tipo_matriz", 16),
];
/** The rows of one file: only its own class, oldest month first, in code order. */
export function exportRows(rows: RoRecord[], kind: "R1" | "R2") {
  const columns = kind === "R1" ? R1_COLUMNS : R2_COLUMNS;
  const mine = rows.filter((r) => r.class === (kind === "R1" ? "OC" : "PT")).sort((a, b) => a.period.localeCompare(b.period) || a.code.localeCompare(b.code));
  return { columns, rows: mine.map((r) => columns.map((c) => c.of(r))) };
}
export const exportName = (kind: "R1" | "R2", f: RoFilter) => `${kind}_${[f.year ?? "historico", f.month].filter(Boolean).join("_")}.xlsx`;
