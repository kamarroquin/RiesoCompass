// What a report of an event must say (the database checks the same on insert).
export const OCCURRENCES = ["ocurrio", "puede_repetirse", "no_ocurre"] as const;
export type Occurrence = (typeof OCCURRENCES)[number];
export const EFFECT_KEYS = ["clientes", "operaciones", "recursos", "informacion", "cumplimiento", "otros"] as const;
export type EffectKey = (typeof EFFECT_KEYS)[number];
export type ProcedureChoice = "own" | "other" | "unknown" | "";

export type EventReport = {
  occurrence: string; description: string; effects: Partial<Record<EffectKey, string>>; amount: string;
  procedureChoice: ProcedureChoice; processId: string;
};

/** The affectations that were filled in, trimmed. */
export const filledEffects = (effects: Partial<Record<EffectKey, string>>) =>
  Object.fromEntries(EFFECT_KEYS.flatMap((k) => ((effects[k] ?? "").trim() ? [[k, (effects[k] ?? "").trim().slice(0, 1000)]] : []))) as Partial<Record<EffectKey, string>>;

/** Why a report cannot be sent (an i18n key), or null. Date and event types are optional. */
export function eventReportError(r: EventReport): "errOccurrence" | "eventDescRequired" | "errEffects" | "errProcedure" | null {
  if (!OCCURRENCES.some((o) => o === r.occurrence)) return "errOccurrence";
  if (!r.description.trim()) return "eventDescRequired";
  // At least one affectation: a text in any of the six, or an amount under Recursos / Dinero.
  if (Object.keys(filledEffects(r.effects)).length === 0 && !(Number(r.amount) > 0)) return "errEffects";
  // The procedure is mandatory: one of the reporter's department, one of another unit, or "I don't know".
  if (r.procedureChoice === "") return "errProcedure";
  if (r.procedureChoice !== "unknown" && !r.processId) return "errProcedure";
  return null;
}
