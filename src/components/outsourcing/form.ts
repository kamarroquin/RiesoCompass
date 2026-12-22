// The evaluation as the form edits it: every value is text, and only what changed is sent.
import type { Json } from "@/integrations/supabase/types";
import { entries, texts, type Entries, type TpEvaluation } from "@/lib/outsourcing";

const PLAIN = ["management_unit_id", "service_type", "service_name", "provider_name", "evaluator", "follow_up", "evaluated_on", "term", "evaluation_type", "scope", "filter_note", "conclusions", "conditions", "prepared_by", "validated_by", "next_review"] as const;
export type Plain = (typeof PLAIN)[number] | "amount";
export type Form = Record<Plain, string> & { filter: Record<string, string>; ratings: Entries; measures: Entries; capacity: Entries; contingency: Record<string, string> };

export const toForm = (e: TpEvaluation): Form => ({
  ...(Object.fromEntries(PLAIN.map((k) => [k, e[k] ?? ""])) as Record<Plain, string>), amount: e.amount === null ? "" : String(e.amount),
  filter: texts(e.filter), ratings: entries(e.ratings), measures: entries(e.measures), capacity: entries(e.capacity), contingency: texts(e.contingency),
});
/** Same content whatever the order of the keys, ignoring empty values. */
const canon = (v: unknown): string => (typeof v === "string" ? v.trim() : JSON.stringify(Object.entries(v as object).map(([k, x]) => [k, canon(x)]).filter(([, x]) => x !== "" && x !== "[]").sort(([a], [b]) => String(a).localeCompare(String(b)))));
export function changes(form: Form, saved: Form): Record<string, Json> {
  return Object.fromEntries((Object.keys(form) as Array<keyof Form>).filter((k) => canon(form[k]) !== canon(saved[k])).map((k) => [k, form[k] as Json]));
}
export const amountOf = (f: Form) => (f.amount.trim() === "" || !Number.isFinite(Number(f.amount)) ? null : Number(f.amount));
