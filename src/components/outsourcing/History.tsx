import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { Json } from "@/integrations/supabase/types";
import { useI18n, type TKey } from "@/lib/i18n";
import { ASPECTS, CONTINGENCY, QUESTIONS, type TpEvaluation, type TpParams } from "@/lib/outsourcing";
import { tpLogQuery } from "@/lib/queries";
import { ClassBadge, EvaluationStatus, forceIds, Section } from "./parts";

const PLAIN: Record<string, TKey> = {
  unit_name: "tpUnit", service_type: "tpType", service_name: "tpService", provider_name: "tpProvider", evaluator: "tpEvaluator", follow_up: "tpFollowUp", evaluated_on: "tpDate", amount: "tpAmount", term: "tpTerm", evaluation_type: "tpKind", scope: "tpScope",
  filter_note: "tpFilterWhy", conclusions: "tpConclusion", conditions: "tpConditions", prepared_by: "tpPrepared", validated_by: "tpValidated", next_review: "tpNext", applicability: "tpApplicability", score: "tpScore", class_name: "tpClass",
};
const PART: Record<string, TKey> = { value: "tpRating", note: "tpWhy", decision: "tpDecision", status: "status", responsible: "responsible", due: "dueDate", result: "tpResultWord", evidence: "tpEvidenceRef", gap: "tpGap", action: "tpAction" };
function label(field: string, p: TpParams, t: (k: TKey) => string): string {
  const [a = "", b = "", c = ""] = field.split("."), of = (l: Array<readonly [string, TKey, ...unknown[]]>, k: string) => { const x = l.find(([y]) => y === k); return x ? t(x[1]) : k; };
  if (a === "filter") return of(QUESTIONS, b);
  if (a === "contingency") return of(CONTINGENCY, b);
  const name = a === "ratings" ? p.variables.find((v) => v.key === b)?.name : a === "measures" ? p.measures.find((m) => m.key === b)?.name : a === "capacity" ? of(ASPECTS, b) : undefined;
  return name ? `${name} · ${PART[c] ? t(PART[c]) : c}` : PLAIN[a] ? t(PLAIN[a]) : a;
}
const text = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));

export function History({ e, list, params }: { e: TpEvaluation; list: TpEvaluation[]; params: TpParams }) {
  const { t } = useI18n();
  const { data: log, error } = useQuery(tpLogQuery(e.id));
  const force = forceIds(list), same = list.filter((x) => x.service_id === e.service_id).sort((a, b) => b.number - a.number);
  const diffs = (v: Json) => (Array.isArray(v) ? (v as Array<{ field: string; old: unknown; new: unknown }>) : []);
  return (
    <div className="space-y-6">
      <Section title={t("tpServiceHistory")} note={t("tpServiceHistoryNote")}>
        <ul className="divide-y text-sm">{same.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-3 py-2" data-testid="tp-version">{x.id === e.id ? <b>{t("tpNumber")} {x.number}</b> : <Link to="/tercerizados/$evaluationId" params={{ evaluationId: x.id }} search={{ tab: "historial" }} className="text-primary underline-offset-4 hover:underline">{t("tpNumber")} {x.number}</Link>}<span>{x.evaluated_on?.split("-").reverse().join("/")}</span><b>{x.score?.toFixed(2) ?? "—"}</b><ClassBadge e={x} /><EvaluationStatus e={x} current={force.has(x.id)} /></li>)}</ul>
      </Section>
      <Section title={t("tpLog")}>
        {error && <p className="text-sm text-destructive">{error.message}</p>}
        <ul className="divide-y text-sm">{(log ?? []).map((l) => <li key={l.id} className="space-y-1 py-3" data-testid="tp-log"><p><b>{t(`tpL_${l.action}` as TKey)}</b> <span className="text-muted-foreground">· {l.actor_name} · {new Date(l.created_at).toLocaleString()}</span>{l.note && <> — {l.note}</>}</p>
          {diffs(l.changes).length > 0 && <ul className="ml-4 list-disc space-y-0.5 text-xs">{diffs(l.changes).map((d) => <li key={d.field} className="break-words">{label(d.field, params, t)}: <span className="text-muted-foreground">{text(d.old)}</span> → {text(d.new)}</li>)}</ul>}</li>)}</ul>
      </Section>
    </div>
  );
}
