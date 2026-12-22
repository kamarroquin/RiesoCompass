// Criticality of outsourced services: the workbook's calculations, repeated from tp_compute() (drizzle/migrations/0039) so the
// screen can show them while someone types. What counts is what the database computes when it saves.
import { z } from "zod";
import type { Json, Tables } from "@/integrations/supabase/types";
import type { TKey } from "./i18n";
import type { Cell, Column } from "./xlsx";

const paramsSchema = z.object({
  variables: z.array(z.object({ key: z.string(), name: z.string(), weight: z.number(), criteria: z.array(z.string()).length(5) })),
  services: z.array(z.object({ name: z.string(), active: z.boolean() })),
  ranges: z.array(z.object({ key: z.string(), name: z.string(), from: z.number(), to: z.number() })),
  threshold: z.number(),
  /** One requirement per range, in the same order. */
  measures: z.array(z.object({ key: z.string(), name: z.string(), requirements: z.array(z.string()).length(5) })),
});
export type TpParams = z.infer<typeof paramsSchema>;
export const readParams = (v: Json): TpParams => paramsSchema.parse(v);

export type TpEvaluation = Tables<"tp_evaluations">;
export type Entries = Record<string, Record<string, string>>;
/** A jsonb of the form {key: {field: text}}. */
export function entries(v: Json): Entries {
  const obj = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
  return Object.fromEntries(Object.entries(obj(v)).map(([k, x]) => [k, texts(obj(x) as Json)]));
}
export function texts(v: Json): Record<string, string> {
  return v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (typeof x === "string" ? [[k, x]] : []))) : {};
}

export const QUESTIONS: Array<[key: string, label: TKey]> = [["q1", "tpQ1"], ["q2", "tpQ2"], ["q3", "tpQ3"], ["q4", "tpQ4"], ["q5", "tpQ5"]];
export const ASPECTS: Array<[key: string, label: TKey]> = Array.from({ length: 12 }, (_, i) => [`a${i + 1}`, `tpA${i + 1}` as TKey]);
/** Values stored as in the workbook's lists. */
export const EVALUATION_TYPES: Array<[value: string, label: TKey]> = [["Nueva contratación", "tpTypeNew"], ["Renovación", "tpTypeRenewal"], ["Modificación", "tpTypeChange"], ["Reevaluación", "tpTypeAgain"]];
export const RESULTS: Array<[value: string, label: TKey]> = [["Cumple", "tpResYes"], ["Parcial", "tpResPartial"], ["No cumple", "tpResNo"], ["No aplica", "tpResNA"]];
export const MEASURE_STATUSES: Array<[value: string, label: TKey]> = [["pendiente", "tpMsPending"], ["en_proceso", "tpMsDoing"], ["cumplida", "tpMsDone"], ["no_aplica", "tpMsNA"]];
export const CONTINGENCY: Array<[key: string, label: TKey, long: boolean]> = [
  ["scenario", "tpC_scenario", true], ["affected", "tpC_affected", true], ["max_downtime", "tpC_max_downtime", false], ["rto", "tpC_rto", false], ["alternative", "tpC_alternative", true], ["resources", "tpC_resources", true],
  ["exit", "tpC_exit", true], ["activation", "tpC_activation", false], ["provider_plan", "tpC_provider_plan", false], ["tested_on", "tpC_tested_on", false], ["test_result", "tpC_test_result", true], ["follow_up", "tpC_follow_up", false], ["notes", "tpC_notes", true],
];

export type Applicability = "aplica" | "no_aplica" | "pendiente";
/** One "yes" or an amount at the threshold is enough; it doesn't apply only with a lower amount and five "no". */
export function applicability(amount: number | null, filter: Record<string, string>, threshold: number): Applicability {
  const answers = QUESTIONS.map(([k]) => filter[k]);
  if ((amount !== null && amount >= threshold) || answers.includes("si")) return "aplica";
  return amount !== null && amount >= 0 && answers.every((a) => a === "no") ? "no_aplica" : "pendiente";
}

// Weights are decimals such as 0.07: adding them as whole hundred-millionths keeps the sum exact.
const UNIT = 1e8;
const units = (n: number) => Math.round(n * UNIT);
export const weightsAddUp = (p: Pick<TpParams, "variables">) => p.variables.reduce((s, v) => s + units(v.weight), 0) === UNIT;
export const ratingOf = (v: string | undefined) => (v && /^[1-5]$/.test(v) ? Number(v) : null);
export const weighted = (value: string | undefined, weight: number) => { const r = ratingOf(value); return r === null ? null : (r * units(weight)) / UNIT; };
export function scoreOf(p: TpParams, ratings: Entries, applies: Applicability): number | null {
  const values = p.variables.map((v) => ratingOf(ratings[v.key]?.["value"]));
  if (applies !== "aplica" || values.some((v) => v === null) || !weightsAddUp(p)) return null;
  return Math.round(p.variables.reduce((s, v, i) => s + (values[i] ?? 0) * units(v.weight), 0) / (UNIT / 100)) / 100;
}
export const classify = (p: TpParams, score: number | null) => (score === null ? null : (p.ranges.filter((r) => r.from <= score).at(-1) ?? null));
/** What a measure requires for a class; null while there is no class. */
export const requirement = (p: TpParams, m: TpParams["measures"][number], classKey: string | null) => (classKey ? (m.requirements[p.ranges.findIndex((r) => r.key === classKey)] ?? null) : null);
export const topFactors = (p: TpParams, ratings: Entries) => p.variables.filter((v) => ratings[v.key]?.["value"] === "5");

export type CapacityState = "pendiente" | "brechas" | "completada";
export function capacityState(capacity: Entries): CapacityState {
  const r = ASPECTS.map(([k]) => capacity[k]?.["result"]);
  if (r.some((x) => !x || !RESULTS.some(([v]) => v === x))) return "pendiente";
  return r.some((x) => x === "No cumple" || x === "Parcial") ? "brechas" : "completada";
}
export const CAPACITY_LABEL: Record<CapacityState, TKey> = { pendiente: "tpCapPending", brechas: "tpCapGaps", completada: "tpCapDone" };

/** Measures the class calls for ("No previsto" doesn't) that nobody has closed yet. */
export function pendingMeasures(p: TpParams, e: Pick<TpEvaluation, "class_key" | "measures">) {
  const done = entries(e.measures);
  return p.measures.flatMap((m) => { const req = requirement(p, m, e.class_key), row = done[m.key] ?? {}; return req && req.toLowerCase() !== "no previsto" && row["status"] !== "cumplida" && row["status"] !== "no_aplica" ? [{ key: m.key, name: m.name, requirement: req, status: row["status"] ?? "pendiente", responsible: row["responsible"] ?? "", due: row["due"] ?? "" }] : []; });
}
/** The evaluation in force of each service: its last finished one. */
export function inForce<T extends Pick<TpEvaluation, "id" | "service_id" | "number" | "status">>(list: T[]): T[] {
  const last = new Map<string, T>();
  for (const e of list) if (e.status === "completed" && (last.get(e.service_id)?.number ?? 0) < e.number) last.set(e.service_id, e);
  return [...last.values()];
}
export const needsReview = (e: Pick<TpEvaluation, "next_review">, today: string) => !!e.next_review && e.next_review <= today;

/** The date the measure suggests ("Anual", "Semestral"), or null when it names no period. */
export function suggestedReview(req: string | null, from: string | null): string | null {
  const months = ({ mensual: 1, trimestral: 3, semestral: 6, anual: 12 } as Record<string, number>)[req?.trim().toLowerCase() ?? ""];
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from ?? "");
  if (!months || !m) return null;
  const y = Number(m[1]), mo = Number(m[2]) - 1 + months, last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, mo, Math.min(Number(m[3]), last))).toISOString().slice(0, 10);
}

/** What stops a draft from being finished; the database checks the same. */
export function missing(e: TpEvaluation, p: TpParams): TKey[] {
  const out: TKey[] = [];
  if (!e.service_type) out.push("tpType");
  if (!e.evaluator) out.push("tpEvaluator");
  if (!e.evaluated_on) out.push("tpDate");
  if (!e.evaluation_type) out.push("tpKind");
  if (!e.prepared_by) out.push("tpPrepared");
  if (e.applicability === "pendiente") out.push("tpFilter");
  if (e.applicability === "aplica" && e.score === null) out.push(weightsAddUp(p) ? "tpAllRatings" : "tpWeights");
  return out;
}

const ERRORS: Record<string, TKey> = {
  "tp: conflict": "tpX_conflict", "tp: locked": "tpX_locked", "tp: unit": "tpX_unit", "tp: incomplete": "tpX_incomplete", "tp: applicability": "tpX_applicability", "tp: ratings": "tpX_ratings", "tp: rating": "tpX_ratings", "tp: next review": "tpX_review",
  "tp: service exists": "tpX_exists", "tp: draft exists": "tpX_draft", "tp: measure note": "tpX_measure", "tp: text too long": "tpX_long", "tp: weights": "tpX_weights", "tp: ranges": "tpX_ranges", "tp: threshold": "tpX_threshold", "tp: empty parameter": "tpX_empty", "tp: repeated service type": "tpX_repeated",
  "note required": "roX_note", "not allowed": "evErrPermission",
};
export const tpError = (message: string, t: (k: TKey) => string) => { const k = ERRORS[message]; return k ? t(k) : message; };

/** One row per evaluation, with the answers behind each score. Headers in Spanish: they are the bank's format. */
export function evaluationSheet(list: TpEvaluation[], paramsOf: (id: string) => TpParams, t: (k: TKey) => string): { columns: Column[]; rows: Cell[][] } {
  const vars = list[0] ? paramsOf(list[0].params_id).variables : [];
  const c = (title: string, width = 18): Column => ({ title, width });
  const status: Record<string, string> = { draft: "En elaboración", completed: "Finalizada", cancelled: "Anulada" };
  const current = new Set(inForce(list).map((e) => e.id));
  const columns = [c("Servicio", 36), c("Evaluación n.º", 10), c("Estado", 16), c("Vigente", 10), c("Gerencia requirente", 28), c("Tipo de servicio", 30), c("Proveedor", 28), c("Responsable de la evaluación", 24), c("Responsable del seguimiento", 24), c("Fecha de evaluación", 14), c("Monto estimado (Q)"), c("Plazo"), c("Tipo de evaluación"), c("Objeto, alcance y procesos", 44),
    ...QUESTIONS.map(([k]) => c(`Filtro ${k.slice(1)}`, 9)), c("Aplicabilidad", 14), ...vars.map((v) => c(v.name, 14)), c("Puntaje ponderado", 12), c("Clasificación", 26), c("Factores con nivel 5", 36), c("Capacidad del proveedor", 24), c("Medidas pendientes", 12), c("Próxima reevaluación", 14), c("Elaborado por", 24), c("Validado por", 24)];
  const rows = list.map((e): Cell[] => {
    const p = paramsOf(e.params_id), r = entries(e.ratings), f = texts(e.filter);
    return [e.service_name, String(e.number), status[e.status] ?? e.status, current.has(e.id) ? "Sí" : "No", e.unit_name, e.service_type, e.provider_name, e.evaluator, e.follow_up, { date: e.evaluated_on }, { number: e.amount }, e.term, e.evaluation_type, e.scope,
      ...QUESTIONS.map(([k]) => (f[k] === "si" ? "Sí" : f[k] === "no" ? "No" : null)), e.applicability === "aplica" ? "Aplica" : e.applicability === "no_aplica" ? "No aplica" : "Pendiente", ...vars.map((v) => ({ number: ratingOf(r[v.key]?.["value"]) })), { number: e.score },
      e.class_name ?? (e.applicability === "no_aplica" ? "No requiere evaluación" : "Pendiente"), topFactors(p, r).map((v) => v.name).join("; "), t(CAPACITY_LABEL[capacityState(entries(e.capacity))]), { number: e.status === "completed" ? pendingMeasures(p, e).length : null }, { date: e.next_review }, e.prepared_by, e.validated_by];
  });
  return { columns, rows };
}
