import { describe, expect, it } from "vitest";
import cases from "./fixtures/outsourcing-excel.json";
import params from "./fixtures/outsourcing-params.json";
import { applicability, ASPECTS, capacityState, classify, evaluationSheet, inForce, needsReview, pendingMeasures, readParams, requirement, scoreOf, suggestedReview, topFactors, weightsAddUp, type TpEvaluation } from "@/lib/outsourcing";

const p = readParams(params);
const CAP = { pendiente: "Pendiente de completar", brechas: "Brechas por gestionar", completada: "Evaluación completada" };
const APPLIES = { aplica: "Aplica", no_aplica: "No aplica", pendiente: "Pendiente" };
describe("outsourced services", () => {
  // The fixture holds what the bank's own workbook gave for 120 made-up cases.
  it("gives the workbook's results", () => {
    for (const c of cases) {
      const filter = Object.fromEntries(c.filter.flatMap((a, i) => (a ? [[`q${i + 1}`, a === "Sí" ? "si" : "no"]] : [])));
      const ratings = Object.fromEntries(p.variables.flatMap((v, i) => (c.ratings[i] ? [[v.key, { value: String(c.ratings[i]) }]] : [])));
      const applies = applicability(c.amount, filter, p.threshold), score = scoreOf(p, ratings, applies), cls = classify(p, score);
      expect({ applies: APPLIES[applies], score, cls: applies === "no_aplica" ? "No requiere evaluación" : (cls?.name ?? "Pendiente"), red: topFactors(p, ratings).length > 0, measures: p.measures.map((m) => requirement(p, m, cls?.key ?? null)),
        capacity: CAP[capacityState(Object.fromEntries(ASPECTS.flatMap(([k], i) => (c.capacity[i] ? [[k, { result: c.capacity[i] ?? "" }]] : []))))] })
        .toEqual({ applies: c.out.applies, score: c.out.score, cls: c.out.cls, red: c.out.red !== "", measures: c.out.measures, capacity: c.out.capacity });
    }
  });
  it("classifies the edges of every range", () => {
    expect([1, 1.49, 1.5, 2.49, 2.5, 3.49, 3.5, 4.49, 4.5, 5].map((s) => classify(p, s)?.key)).toEqual(["bajo", "bajo", "estandar", "estandar", "significativo", "significativo", "importante", "importante", "critico", "critico"]);
    expect(weightsAddUp(p)).toBe(true);
    expect(weightsAddUp({ variables: p.variables.slice(1) })).toBe(false);
  });
  it("counts as pending only what the class asks for and nobody closed", () => {
    const e = (class_key: string | null, measures = {}) => pendingMeasures(p, { class_key, measures } as TpEvaluation).length;
    expect([e(null), e("bajo"), e("critico"), e("critico", { seguimiento_contractual: { status: "cumplida", decision: "x" } })]).toEqual([0, 5, 10, 9]);
  });
  it("keeps one evaluation in force per service", () => {
    const l = [{ id: "a", service_id: "s", number: 1, status: "completed" }, { id: "b", service_id: "s", number: 2, status: "completed" }, { id: "c", service_id: "s", number: 3, status: "draft" }, { id: "d", service_id: "z", number: 1, status: "draft" }];
    expect(inForce(l).map((x) => x.id)).toEqual(["b"]);
    expect([needsReview({ next_review: "2026-12-22" }, "2026-12-22"), needsReview({ next_review: "2026-12-23" }, "2026-12-22"), needsReview({ next_review: null }, "2026-12-22")]).toEqual([true, false, false]);
  });
  it("suggests a date only for named periods", () => {
    expect([suggestedReview("Anual", "2028-02-29"), suggestedReview("Semestral", "2026-08-31"), suggestedReview("Ante cambios", "2026-01-01")]).toEqual(["2029-02-28", "2027-02-28", null]);
  });
  it("exports an empty list without failing", () => { expect(evaluationSheet([], () => p, (k) => k).rows).toEqual([]); });
});
