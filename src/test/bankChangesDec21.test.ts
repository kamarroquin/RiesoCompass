import { describe, expect, it } from "vitest";
import { alertKind } from "@/lib/alerts";
import { canKeepDraft, flowActor, flowStage, reviewProgress, riskActions } from "@/lib/flow";
import { eventReportError, filledEffects, type EventReport } from "@/lib/events";
import { riskCompany, riskScale } from "@/lib/method";
import { canFinishPlan, cleanStages, stageState } from "@/lib/plans";
import { DEFAULT_SCALE as S } from "@/lib/scale-default";

describe("event report (bank changes of 21 Dec)", () => {
  const ok: EventReport = { occurrence: "ocurrio", description: "Falla del sistema", effects: { operaciones: "Atención detenida 2 horas" }, amount: "", procedureChoice: "own", processId: "p1" };
  it("accepts a report with a timing, a detail, one affectation and a procedure", () => {
    expect(eventReportError(ok)).toBeNull();
  });
  it("needs one of the three timings", () => {
    expect(eventReportError({ ...ok, occurrence: "" })).toBe("errOccurrence");
    expect(eventReportError({ ...ok, occurrence: "puede_repetirse" })).toBeNull();
    expect(eventReportError({ ...ok, occurrence: "no_ocurre" })).toBeNull();
  });
  it("needs at least one affectation; an amount under Recursos / Dinero counts", () => {
    expect(eventReportError({ ...ok, effects: {} })).toBe("errEffects");
    expect(eventReportError({ ...ok, effects: { clientes: "   " } })).toBe("errEffects");
    expect(eventReportError({ ...ok, effects: {}, amount: "1500" })).toBeNull();
    expect(filledEffects({ clientes: " Quejas ", otros: "" })).toEqual({ clientes: "Quejas" });
  });
  it("the procedure is mandatory: own, another unit's, or 'I don't know'", () => {
    expect(eventReportError({ ...ok, procedureChoice: "" })).toBe("errProcedure");
    expect(eventReportError({ ...ok, procedureChoice: "other", processId: "" })).toBe("errProcedure");
    expect(eventReportError({ ...ok, procedureChoice: "unknown", processId: "" })).toBeNull();
  });
});

describe("action plan stages", () => {
  const done = { done_at: "2026-12-20", verified_at: null };
  const verified = { done_at: "2026-12-20", verified_at: "2026-12-21" };
  it("a stage is pending, then fulfilled and waiting for Risk, then verified", () => {
    expect([stageState({ done_at: null, verified_at: null }), stageState(done), stageState(verified)]).toEqual(["pending", "waiting", "verified"]);
  });
  it("only Risk staff finish a plan, and only with every stage verified", () => {
    expect(canFinishPlan(false, [verified])).toBe(false);
    expect(canFinishPlan(true, [verified, done])).toBe(false);
    expect(canFinishPlan(true, [verified, verified])).toBe(true);
    expect(canFinishPlan(true, [])).toBe(true);
  });
  it("each stage needs its activity, responsible and due date; empty rows are dropped", () => {
    expect(cleanStages([{ description: " Capacitar ", responsible: " Ana Pérez ", due: "2027-01-15" }, { description: "", responsible: "", due: "" }]))
      .toEqual([{ description: "Capacitar", responsible: "Ana Pérez", due: "2027-01-15" }]);
    expect(cleanStages([{ description: "Capacitar", responsible: "", due: "2027-01-15" }])).toBeNull();
  });
});

describe("several methodologies", () => {
  const other = { ...S, points: [10, 20, 30, 40, 50] };
  const ref = { companies: [{ id: "main", name: "Principal", is_default: true }, { id: "seg", name: "Seguros", is_default: false }], units: [{ id: "u1", company_id: null }], scales: { main: S, seg: other }, companiesEnabled: false };
  it("a risk uses the main methodology unless it names another", () => {
    expect(riskCompany(ref, { management_unit_id: "u1", method_id: null })?.id).toBe("main");
    expect(riskScale(ref, { management_unit_id: "u1" })).toBe(S);
    expect(riskCompany(ref, { management_unit_id: "u1", method_id: "seg" })?.id).toBe("seg");
    expect(riskScale(ref, { management_unit_id: "u1", method_id: "seg" })).toBe(other);
  });
});

describe("alerts", () => {
  it("the owner's copy of a monthly report is listed with the matrix updates", () => {
    expect(alertKind("matrix_update")).toBe("matrix_update");
    expect(alertKind("matrix_update_sent")).toBe("matrix_update");
  });
});

describe("risk flow and buttons (bank adjustments of 21 Dec, second file)", () => {
  const base = { isStaff: true, isNew: false, status: "enviado", mine: false, locked: false, archived: false, planMissing: false, noDepartment: false };
  const state = (list: ReturnType<typeof riskActions>, key: string) => list.find((a) => a.key === key);
  it("says who has to act at each stage", () => {
    const r = { status: "borrador", archived_at: null, needs_review: false };
    expect([flowStage(r), flowActor(r)]).toEqual(["draft", "owner"]);
    expect([flowStage(r, true), flowActor(r, true)]).toEqual(["returned", "owner"]);
    expect([flowStage({ ...r, status: "enviado" }), flowActor({ ...r, status: "enviado" })]).toEqual(["review", "risk"]);
    expect([flowStage({ ...r, status: "validado" }), flowActor({ ...r, status: "validado" })]).toEqual(["validated", "none"]);
    expect(flowActor({ ...r, status: "validado", needs_review: true })).toBe("risk");
    expect(flowActor({ ...r, status: "enviado", archived_at: "2026-01-01" })).toBe("none");
  });
  it("owners save and send only drafts", () => {
    expect(riskActions({ ...base, isStaff: false, status: "borrador" }).map((a) => [a.key, a.enabled])).toEqual([["saveDraft", true], ["submit", true]]);
    expect(riskActions({ ...base, isStaff: false, status: "enviado" }).every((a) => !a.enabled && a.why === "whyInReview")).toBe(true);
    expect(riskActions({ ...base, isStaff: false, status: "validado" }).every((a) => !a.enabled)).toBe(true);
  });
  it("Risk validates what was sent, not a draft its owner has not sent, nor a validated risk", () => {
    expect(state(riskActions(base), "validate")?.enabled).toBe(true);
    expect(state(riskActions({ ...base, status: "borrador" }), "validate")).toMatchObject({ enabled: false, why: "whyDraftOwner" });
    expect(state(riskActions({ ...base, status: "borrador", mine: true }), "validate")?.enabled).toBe(true);
    expect(state(riskActions({ ...base, status: "validado" }), "validate")).toMatchObject({ enabled: false, why: "whyAlreadyValid" });
    expect(state(riskActions({ ...base, planMissing: true }), "validate")).toMatchObject({ enabled: false, why: "planRequired" });
  });
  it("Risk sends back only what is not a draft and has an owner", () => {
    expect(state(riskActions(base), "sendBack")?.enabled).toBe(true);
    expect(state(riskActions({ ...base, status: "borrador" }), "sendBack")?.enabled).toBe(false);
    expect(state(riskActions({ ...base, mine: true }), "sendBack")?.enabled).toBe(false);
  });
  it("an analyst gets no button on a risk another analyst has", () => {
    expect(riskActions({ ...base, locked: true }).every((a) => !a.enabled && a.why === "takenByOther")).toBe(true);
  });
  it("a draft is kept with anything written; an empty one is not", () => {
    expect(canKeepDraft({ activity: "Cobro en ventanilla", risk: "", cause: "", consequence: "" })).toBe(true);
    expect(canKeepDraft({ activity: " ", risk: "", cause: "", consequence: "" })).toBe(false);
  });
  it("a report's review is applied only when every waiting risk has a decision", () => {
    const risks = [{ id: "a", status: "enviado", archived_at: null }, { id: "b", status: "enviado", archived_at: null }, { id: "c", status: "validado", archived_at: null }];
    expect(reviewProgress(risks, [{ risk_id: "a", applied_at: null }])).toEqual({ total: 2, decided: 1, ready: false });
    expect(reviewProgress(risks, [{ risk_id: "a", applied_at: null }, { risk_id: "b", applied_at: null }])).toEqual({ total: 2, decided: 2, ready: true });
    expect(reviewProgress([], [])).toEqual({ total: 0, decided: 0, ready: true });
  });
  it("lists the owner's result alert with the monthly reports", () => {
    expect(alertKind("matrix_update_reviewed")).toBe("matrix_update");
  });
});
