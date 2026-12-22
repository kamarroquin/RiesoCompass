// Where a risk is in its flow, who has to act, and which buttons of the risk form are available to whom.
export type FlowStage = "draft" | "returned" | "review" | "validated" | "archived";
export type FlowActor = "owner" | "risk" | "none";
type RiskLike = { status: string; archived_at: string | null; needs_review: boolean };

/** `returned`: a draft that Risk sent back (the risk page knows it from the history; lists pass false). */
export const flowStage = (r: RiskLike, returned = false): FlowStage =>
  r.archived_at ? "archived" : r.status === "validado" ? "validated" : r.status === "enviado" ? "review" : returned ? "returned" : "draft";

/** Who has to act now: the owner while it is a draft, Risk while it is in review or an event waits on it. */
export const flowActor = (r: RiskLike, returned = false): FlowActor => {
  const stage = flowStage(r, returned);
  if (stage === "archived") return "none";
  if (stage === "draft" || stage === "returned") return "owner";
  return stage === "review" || r.needs_review ? "risk" : "none";
};

export type ActionKey = "saveDraft" | "submit" | "save" | "validate" | "sendBack" | "archive";
export type ActionWhy = "whyInReview" | "whyNoDepartment" | "takenByOther" | "whyAlreadyValid" | "whyDraftOwner" | "planRequired" | "whyAlreadyDraft" | "whyOwnRisk" | "whyArchived";
export type ActionState = { key: ActionKey; enabled: boolean; why?: ActionWhy };
export type ActionInput = {
  isStaff: boolean; isNew: boolean; status: string;
  /** The user registered this risk. */
  mine: boolean;
  /** Another analyst has it. */
  locked: boolean; archived: boolean; planMissing: boolean; noDepartment: boolean;
};

const on = (key: ActionKey): ActionState => ({ key, enabled: true });
const off = (key: ActionKey, why: ActionWhy): ActionState => ({ key, enabled: false, why });

/**
 * The buttons a user sees on a risk and whether each can be used at this stage.
 * Owners work only on drafts. Risk staff validate what was sent to them (or what they registered themselves),
 * send back what is not a draft, and never validate a draft its owner has not sent.
 */
export function riskActions(i: ActionInput): ActionState[] {
  if (!i.isStaff) {
    const why: ActionWhy | null = i.noDepartment ? "whyNoDepartment" : !i.isNew && i.status !== "borrador" ? "whyInReview" : null;
    return (["saveDraft", "submit"] as const).map((k) => (why ? off(k, why) : on(k)));
  }
  if (i.isNew) return [on("saveDraft")];
  if (i.locked) return (["save", "validate", "sendBack", "archive"] as const).map((k) => off(k, "takenByOther"));
  const draft = i.status === "borrador";
  return [
    on(draft && i.mine ? "saveDraft" : "save"),
    i.archived ? off("validate", "whyArchived") : i.status === "validado" ? off("validate", "whyAlreadyValid")
      : draft && !i.mine ? off("validate", "whyDraftOwner") : i.planMissing ? off("validate", "planRequired") : on("validate"),
    draft ? off("sendBack", "whyAlreadyDraft") : i.mine ? off("sendBack", "whyOwnRisk") : on("sendBack"),
    on("archive"),
  ];
}

/** A draft can be kept with anything written in it; sending or validating needs the risk itself described. */
export const canKeepDraft = (text: { activity: string; risk: string; cause: string; consequence: string }) =>
  [text.activity, text.risk, text.cause, text.consequence].some((v) => v.trim() !== "");

// Review of an owner's monthly report: one decision per risk still waiting, applied together at the end.
type ReviewRisk = { id: string; status: string; archived_at: string | null };
type Decision = { risk_id: string; applied_at: string | null };
/** The risks of a report that still wait for Risk. */
export const waitingRisks = <T extends ReviewRisk>(risks: T[]) => risks.filter((r) => r.status === "enviado" && !r.archived_at);
/** How many waiting risks have a decision, and whether the review can be applied (all of them, or nothing waiting). */
export function reviewProgress(risks: ReviewRisk[], decisions: Decision[]) {
  const waiting = waitingRisks(risks);
  const decided = waiting.filter((r) => decisions.some((d) => d.risk_id === r.id && !d.applied_at)).length;
  return { total: waiting.length, decided, ready: decided === waiting.length };
}
