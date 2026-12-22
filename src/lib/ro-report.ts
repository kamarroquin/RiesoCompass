// The monthly report of operational risk events: its data as the screens use it. The database validates and decides everything again.
import type { Json, Tables } from "@/integrations/supabase/types";
import type { TKey } from "./i18n";
import type { StagedChange } from "@/components/risk/RiskForm";
import { asImpacts, riskScale } from "./method";
import { scoreRisk, type ControlRating } from "./scoring";

export const REPORT_STATUSES = ["draft", "submitted", "review", "returned", "approved"] as const;
export type RoEvent = {
  /** Only for the screen's list; not used by the database. */
  key: string;
  description: string; occurred_on: string; discovered_on: string; booked_on: string;
  process_code: string; process_other: string; municipality: string; currency: string; line_code: string;
  gross: string; recovered_cover: string; recovered_other: string; has_account: boolean; account: string;
  associated_risk: string; associated_other: string; alert_id: string;
};
export type Disposition = "keep" | "update" | "new";
export type ItemData = { declaration: "PT" | "OC" | null; events: RoEvent[]; disposition: Disposition | null; no_changes_confirmed: boolean; proposal: Omit<StagedChange, "reason"> | null; justification: string; note: string };

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const EVENT_TEXT = ["description", "occurred_on", "discovered_on", "booked_on", "process_code", "process_other", "municipality", "currency", "line_code", "gross", "recovered_cover", "recovered_other", "account", "associated_risk", "associated_other", "alert_id"] as const;

export const emptyEvent = (key: string, line = ""): RoEvent => ({ key, description: "", occurred_on: "", discovered_on: "", booked_on: "", process_code: "", process_other: "", municipality: "", currency: "1", line_code: line, gross: "", recovered_cover: "", recovered_other: "", has_account: false, account: "", associated_risk: "", associated_other: "", alert_id: "" });

export function readItem(i: Tables<"ro_items">): ItemData {
  const p = rec(i.proposal);
  return {
    declaration: i.declaration === "PT" || i.declaration === "OC" ? i.declaration : null,
    events: (Array.isArray(i.events) ? i.events : []).map((raw, k) => {
      const o = rec(raw);
      return { ...emptyEvent(text(o["key"]) || String(k)), ...(Object.fromEntries(EVENT_TEXT.map((f) => [f, text(o[f])])) as Partial<RoEvent>), has_account: o["has_account"] === true };
    }),
    disposition: i.disposition === "keep" || i.disposition === "update" || i.disposition === "new" ? i.disposition : null,
    no_changes_confirmed: i.no_changes_confirmed,
    proposal: i.proposal ? { fields: rec(p["fields"]), controls: (Array.isArray(p["controls"]) ? p["controls"] : []).map(rec) } : null,
    justification: i.justification ?? "", note: i.note ?? "",
  };
}

type RiskRow = Tables<"risks"> & { process_ids: string[]; controls: Array<Tables<"controls"> & { cdc_f_saved?: number | null; cdc_i_saved?: number | null }> };
/** The official risk as photographed in the report. The reporter of a whole unit can't read other departments' risks, only this. */
export function baseRisk(base: Json): RiskRow {
  const b = rec(base);
  return { ...(rec(b["risk"]) as unknown as Tables<"risks">), assigned_to: null, assigned_name: null, process_ids: (Array.isArray(b["process_ids"]) ? b["process_ids"] : []).map(text), controls: (Array.isArray(b["controls"]) ? b["controls"] : []) as unknown as RiskRow["controls"] };
}
export const baseNames = (base: Json) => ({ area: text(rec(base)["area"]), unit: text(rec(base)["unit"]) });

/** The risk with the proposal applied: linked controls come from the photograph or the catalog; new ones are ratings not saved yet. */
export function proposedRisk(base: Json, proposal: ItemData["proposal"], catalog: RiskRow["controls"]): RiskRow & { drafts: Array<Record<string, unknown>> } {
  const r = baseRisk(base);
  if (!proposal) return { ...r, drafts: [] };
  const ids = proposal.controls.flatMap((c) => (typeof c["id"] === "string" ? [c["id"]] : []));
  const controls = ids.flatMap((id) => { const c = r.controls.find((x) => x.id === id) ?? catalog.find((x) => x.id === id); return c ? [c] : []; });
  const fields = proposal.fields as Partial<Tables<"risks">> & { process_ids?: string[] };
  return { ...r, ...fields, id: r.id, code: r.code, area_id: r.area_id, management_unit_id: r.management_unit_id, status: r.status, process_ids: fields.process_ids ?? r.process_ids, controls, drafts: proposal.controls.filter((c) => typeof c["id"] !== "string") };
}
/** The levels a reported risk has officially and with its proposal, with today's methodology. */
export function itemLevels(ref: Parameters<typeof riskScale>[0], photo: Json, proposal: ItemData["proposal"], catalog: RiskRow["controls"]) {
  const base = baseRisk(photo), next = proposedRisk(photo, proposal, catalog);
  const score = (r: RiskRow, drafts: Array<Record<string, unknown>> = []) => {
    const scale = riskScale(ref, r);
    return { scale, s: scoreRisk({ probability: r.probability, impacts: asImpacts(r.impacts), controls: [...r.controls, ...(drafts as unknown as ControlRating[])] }, scale) };
  };
  return { base, next, official: score(base), proposed: proposal ? score(next, next.drafts) : null };
}

/** Balance: gross minus both recoveries, in cents to avoid floating point. */
export function netLoss(e: Pick<RoEvent, "gross" | "recovered_cover" | "recovered_other">): number {
  const cents = (s: string) => Math.round((Number(s) || 0) * 100);
  return (cents(e.gross) - cents(e.recovered_cover) - cents(e.recovered_other)) / 100;
}

/** The last closed month in Guatemala, as the first day of that month. */
export function lastPeriod(now = new Date()): string {
  const [y = 0, m = 1] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guatemala", year: "numeric", month: "2-digit" }).format(now).split("-").map(Number);
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`;
}
export const periodLabel = (p: string, lang: "es" | "en") => {
  const s = new Intl.DateTimeFormat(lang === "es" ? "es-GT" : "en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${p.slice(0, 7)}-01T00:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const PROBLEMS: Record<string, TKey> = {
  undeclared: "roP_undeclared", no_events: "roP_no_events", disposition: "roP_disposition", confirm: "roP_confirm", justification: "roP_justification", proposal: "roP_proposal", evidence: "roP_evidence",
  not_accepted: "roP_not_accepted", base: "roP_base", overlap: "roP_overlap", method: "roP_method", event_type: "roP_event_type", factor: "roP_factor", plan_note: "roP_plan_note", plan_stages: "roP_plan_stages",
};
const FIELD: Record<string, TKey> = {
  description: "roE_description", occurred_on: "roE_occurred_on", discovered_on: "roE_discovered_on", booked_on: "roE_booked_on", gross: "roE_gross", recovered: "roE_recovered", process_code: "roE_process_code", process_other: "roE_process_other",
  municipality: "roE_municipality", currency: "roE_currency", associated_risk: "roE_associated_risk", associated_other: "roE_associated_other", line_code: "roE_line_code", account: "roE_account", alert_id: "roE_alert_id", format: "roE_format",
};
/** A problem code from ro_problems in words: "event:2:municipality" → "Evento 2: …". */
export function problemText(code: string, t: (k: TKey) => string): string {
  const m = /^event:(\d+):(\w+)$/.exec(code);
  if (m) { const k = FIELD[m[2] ?? ""]; return `${t("eventWord")} ${m[1]}: ${k ? t(k) : m[2]}`; }
  const k = PROBLEMS[code];
  return k ? t(k) : code;
}
const ERRORS: Record<string, TKey> = {
  "ro: period": "roX_period", "ro: no scope": "roX_no_scope", "ro: no risks": "roX_no_risks", "ro: locked": "roX_locked", "ro: conflict": "roX_conflict", "ro: incomplete": "roX_incomplete", "ro: own report": "roX_own_report",
  "ro: check changes": "roX_check_changes", "ro: nothing to correct": "roX_nothing", "ro: sequence full": "roX_sequence", "ro: owner only": "roX_owner_only", "ro: method": "roP_method", "note required": "roX_note", "not allowed": "evErrPermission", "evidence required": "evRequired",
};
export function roError(message: string, t: (k: TKey) => string): string {
  if (message.startsWith("taken by ")) return `${t("takenBy")} ${message.slice(9)}`;
  const k = ERRORS[message];
  return k ? t(k) : message;
}
