// PDF of one evaluation of an outsourced service: the same sections as the bank's workbook.
import { ASPECTS, CAPACITY_LABEL, capacityState, CONTINGENCY, entries, EVALUATION_TYPES, MEASURE_STATUSES, QUESTIONS, ratingOf, requirement, RESULTS, texts, topFactors, weighted, type TpEvaluation, type TpParams } from "./outsourcing";
import { newSheet, type PdfCell, type PdfTools } from "./pdf";
import type { TKey } from "./i18n";

const COLOR: Record<string, string> = { bajo: "#DDF2E3", estandar: "#E2EED5", significativo: "#FFF0C1", importante: "#FCE0BD", critico: "#FADADD" };
export function outsourcingPdf(tools: PdfTools, e: TpEvaluation, p: TpParams, version: number) {
  const { t, lang } = tools;
  const date = (v: string | null | undefined) => (v ? v.split("-").reverse().join("/") : "—");
  const of = (l: Array<[string, TKey]>, v: string | null | undefined) => { const x = l.find(([k]) => k === v); return x ? t(x[1]) : "—"; };
  const s = newSheet(tools, t("tpPdfTitle"), `${e.service_name} · ${t("tpNumber")} ${e.number}`);
  const ratings = entries(e.ratings), filter = texts(e.filter), measures = entries(e.measures), capacity = entries(e.capacity), plan = texts(e.contingency), top = topFactors(p, ratings);
  const className = e.class_name ?? t(e.applicability === "no_aplica" ? "tpNotNeeded" : "tpPending"), status = t(e.status === "draft" ? "tpDraft" : e.status === "cancelled" ? "tpCancelled" : "tpFinishedWord");
  s.title();
  s.notice(`${status}.`, e.status !== "completed");
  s.table([t("tpScore"), t("tpClass"), t("tpApplicability")], [[e.score === null ? "—" : e.score.toFixed(2), { content: className, styles: { fillColor: COLOR[e.class_key ?? ""] ?? "#FFFFFF", fontStyle: "bold" } }, t(`tpAp_${e.applicability as "aplica" | "no_aplica" | "pendiente"}`)]]);
  if (top.length) s.text(`${t("tpTop")}: ${top.map((v) => v.name).join(", ")}`, 9.5, "#B42318", "bold");
  s.heading(t("tpContract"));
  s.facts([[t("tpUnit"), e.unit_name], [t("tpType"), e.service_type ?? ""], [t("tpProvider"), e.provider_name ?? ""], [t("tpAmount"), e.amount === null ? "" : new Intl.NumberFormat(lang === "es" ? "es-GT" : "en-US", { minimumFractionDigits: 2 }).format(e.amount)], [t("tpEvaluator"), e.evaluator ?? ""], [t("tpFollowUp"), e.follow_up ?? ""], [t("tpDate"), date(e.evaluated_on)], [t("tpTerm"), e.term ?? ""], [t("tpKind"), of(EVALUATION_TYPES, e.evaluation_type)], [t("tpVersion"), String(version)]]);
  if (e.scope) s.text(`${t("tpScope")}: ${e.scope}`);
  s.heading(t("tpFilter"));
  s.table([], QUESTIONS.map(([k, label]) => [t(label), filter[k] === "si" ? t("tpYes") : filter[k] === "no" ? t("tpNo") : "—"]), { 1: { cellWidth: 20 } });
  if (e.filter_note) s.text(`${t("tpFilterWhy")}: ${e.filter_note}`);
  if (e.applicability !== "no_aplica") {
    s.heading(t("tpVariables"));
    s.table([t("tpVariable"), t("tpWeight"), t("tpRating"), t("tpCriterion"), t("tpWeighted"), t("tpWhy")], p.variables.map((v): PdfCell[] => {
      const r = ratings[v.key] ?? {}, n = ratingOf(r["value"]);
      return [v.name, `${Number((v.weight * 100).toFixed(6))}%`, n === 5 ? { content: "5", styles: { fillColor: "#FADADD", fontStyle: "bold" } } : n ? String(n) : "—", n ? (v.criteria[n - 1] ?? "") : "—", weighted(r["value"], v.weight)?.toFixed(2) ?? "—", r["note"] ?? "—"];
    }), { 0: { cellWidth: 34 }, 1: { cellWidth: 13 }, 2: { cellWidth: 23 }, 4: { cellWidth: 20 }, 5: { cellWidth: 46 } });
    s.heading(t("tpMeasures"));
    s.table([t("tpMeasure"), t("tpRequirement"), t("status"), t("responsible"), t("dueDate"), t("tpDecision")], p.measures.map((m): PdfCell[] => { const r = measures[m.key] ?? {}; return [m.name, requirement(p, m, e.class_key) ?? "—", of(MEASURE_STATUSES, r["status"]), r["responsible"] ?? "—", date(r["due"]), r["decision"] ?? "—"]; }), { 0: { cellWidth: 38 }, 1: { cellWidth: 24 }, 2: { cellWidth: 20 }, 3: { cellWidth: 26 }, 4: { cellWidth: 21 } });
  }
  if (Object.keys(capacity).length) {
    s.heading(t("tpCapacity"));
    s.text(`${t("status")}: ${t(CAPACITY_LABEL[capacityState(capacity)])}`);
    s.table([t("tpAspect"), t("tpResultWord"), t("tpEvidenceRef"), t("tpGap"), t("tpAction")], ASPECTS.map(([k, label]): PdfCell[] => { const r = capacity[k] ?? {}; return [t(label), of(RESULTS, r["result"]), r["evidence"] ?? "—", r["gap"] ?? "—", r["action"] ?? "—"]; }), { 0: { cellWidth: 42 }, 1: { cellWidth: 20 } });
    s.note(t("tpCapacityNote"));
  }
  if (Object.keys(plan).length) {
    s.heading(t("tpContingency"));
    s.table([], CONTINGENCY.flatMap(([k, label]) => (plan[k] ? [[t(label), k === "tested_on" ? date(plan[k]) : plan[k]]] : [])), { 0: { cellWidth: 60 } });
  }
  s.heading(t("tpConclusions"));
  if (e.conclusions) s.text(`${t("tpConclusion")}: ${e.conclusions}`);
  if (e.conditions) s.text(`${t("tpConditions")}: ${e.conditions}`);
  s.facts([[t("tpPrepared"), e.prepared_by ?? ""], [t("tpValidated"), e.validated_by ?? ""], [t("tpNext"), date(e.next_review)], [t("tpFinishedWord"), e.completed_at ? new Date(e.completed_at).toLocaleDateString(lang === "es" ? "es-GT" : "en-US") : "—"]]);
  s.note(t("tpScoreNote"));
  return s.finish(`Criticidad_${e.service_name.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "_").slice(0, 60)}_${e.number}.pdf`, `${e.service_name.slice(0, 60)} · ${status}`);
}
