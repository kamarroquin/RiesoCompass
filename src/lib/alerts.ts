// Filters of the alerts page. An alert is unread, read or archived; archiving only hides it for its user.
export const ALERT_KINDS = ["event", "submitted", "assigned", "action_plan", "matrix_update", "ro_report", "change"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
/** Kinds the page has no name for are shown as changes to a risk. */
/** The owner's copy of a monthly report ("matrix_update_sent") is listed with the monthly reports. */
export const alertKind = (kind: string): AlertKind => (kind === "matrix_update_sent" || kind === "matrix_update_reviewed" ? "matrix_update" : (ALERT_KINDS.find((k) => k === kind) ?? "change"));

export type AlertLike = { read: boolean; archived_at: string | null; kind: string; unit: string | null };
export type AlertFilter = { status?: string | undefined; type?: string | undefined; unit?: string | undefined };

/** Status filter: by default unread and read alerts, without archived ones. */
export const matchesStatus = (a: AlertLike, status: string | undefined) =>
  status === "archived" ? !!a.archived_at : !a.archived_at && (status === "unread" ? !a.read : status === "read" ? a.read : true);
/** Management unit filter: a unit's id, or "none" for alerts whose risk or event has no unit (or is not visible to the user). */
export const matchesUnit = (a: AlertLike, unit: string | undefined) => !unit || (unit === "none" ? !a.unit : a.unit === unit);
export const matchesType = (a: AlertLike, type: string | undefined) => !type || alertKind(a.kind) === type;
export const matchesAlert = (a: AlertLike, f: AlertFilter) => matchesStatus(a, f.status) && matchesType(a, f.type) && matchesUnit(a, f.unit);
