export const PLAN_STATUSES = ["pendiente", "en_curso", "completado", "cancelado"] as const;
type PlanLike = { status: string; due_date: string };

/** Today's date (YYYY-MM-DD) where the user is, so a plan isn't late hours early in the evening. */
export function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const isClosed = (p: { status: string }) => p.status === "completado" || p.status === "cancelado";

/** Late: the due date has passed and the plan is neither completed nor cancelled. */
export const isOverdue = (p: PlanLike, today: string = todayLocal()) => p.due_date < today && !isClosed(p);

/** A risk is covered by a plan that is pending, in progress or completed; a cancelled plan doesn't count. */
export const hasCoveringPlan = (plans: { status: string }[]) => plans.some((p) => p.status !== "cancelado");

/** Overdue plans first, then open ones, then closed ones; each group by due date. */
export function sortPlans<T extends PlanLike>(plans: T[], today: string = todayLocal()): T[] {
  const rank = (p: T) => (isOverdue(p, today) ? 0 : isClosed(p) ? 2 : 1);
  return [...plans].sort((a, b) => rank(a) - rank(b) || a.due_date.localeCompare(b.due_date));
}

export type StageDraft = { description: string; responsible: string; due: string };
type StageLike = { done_at: string | null; verified_at: string | null };
/** A stage is pending, fulfilled and waiting for Risk to verify it, or verified. */
export const stageState = (s: StageLike): "pending" | "waiting" | "verified" => (s.verified_at ? "verified" : s.done_at ? "waiting" : "pending");
/** A plan can be finished only by Risk staff, once every stage has been verified. */
export const canFinishPlan = (isStaff: boolean, stages: StageLike[]) => isStaff && stages.every((s) => !!s.verified_at);
/** Stages typed in the form: empty rows are dropped; a row that was started needs its three fields. */
export function cleanStages(rows: StageDraft[]): StageDraft[] | null {
  const used = rows.map((r) => ({ description: r.description.trim(), responsible: r.responsible.trim(), due: r.due })).filter((r) => r.description || r.responsible || r.due);
  return used.every((r) => r.description && r.responsible && r.due) ? used : null;
}
