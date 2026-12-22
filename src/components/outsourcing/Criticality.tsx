import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useI18n, type TKey } from "@/lib/i18n";
import { EVALUATION_TYPES, MEASURE_STATUSES, QUESTIONS, ratingOf, requirement, suggestedReview, topFactors, weighted, type Applicability, type Entries, type TpParams } from "@/lib/outsourcing";
import type { Form, Plain } from "./form";
import { ClassBadge, Field, Section, select } from "./parts";

export type Live = { applicability: Applicability; score: number | null; class_key: string | null; class_name: string | null };
type Props = { form: Form; set: (patch: Partial<Form>) => void; params: TpParams; live: Live; canEdit: boolean; canFollow: boolean; units: Array<{ id: string; name: string }>; providers: string[]; previous: Entries | null };

/** Section A: always visible while the rest is filled in. */
export function ResultCard({ params, live, ratings, note }: { params: TpParams; live: Live; ratings: Entries; note?: string | undefined }) {
  const { t } = useI18n();
  const top = topFactors(params, ratings), done = params.variables.filter((v) => ratingOf(ratings[v.key]?.["value"]) !== null).length;
  return (
    <section className="rounded border bg-card p-5" data-testid="tp-result" aria-live="polite">
      <h2 className="text-xl">{t("tpResult")}</h2>
      <dl className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div><dt className="text-sm text-muted-foreground">{t("tpScore")}</dt><dd className="font-display text-4xl" data-testid="tp-score">{live.score === null ? "—" : live.score.toFixed(2)}</dd></div>
        <div><dt className="text-sm text-muted-foreground">{t("tpClass")}</dt><dd className="mt-2"><ClassBadge e={live} /></dd></div>
        <div><dt className="text-sm text-muted-foreground">{t("tpApplicability")}</dt><dd className="mt-1 font-medium" data-testid="tp-applies">{t(`tpAp_${live.applicability}`)}</dd></div>
        <div><dt className="text-sm text-muted-foreground">{t("tpRated")}</dt><dd className="mt-1 font-medium">{done} / {params.variables.length}</dd></div>
      </dl>
      {top.length > 0 && <p className="mt-3 flex items-start gap-2 rounded border border-warning bg-warning/15 p-2 text-sm" data-testid="tp-top"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span><b>{t("tpTop")}:</b> {top.map((v) => v.name).join(", ")}</span></p>}
      {note && <p className="mt-3 text-xs text-muted-foreground">{note}</p>}
    </section>
  );
}

const STEPS: TKey[] = ["tpStep1", "tpStep2", "tpStep3", "tpStep4"];
export function Criticality(p: Props) {
  const { t } = useI18n();
  const [step, setStep] = useState(0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("tpSteps")}>{STEPS.map((k, i) => <Button key={k} type="button" size="sm" variant={i === step ? "default" : "outline"} aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}>{i + 1}. {t(k)}</Button>)}</div>
      {step === 0 && <Contract {...p} />}
      {step === 1 && <Ratings {...p} />}
      {step === 2 && <Measures {...p} />}
      {step === 3 && <Conclusions {...p} />}
      <div className="flex justify-between"><Button type="button" variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>{t("bdPrev")}</Button><Button type="button" variant="outline" disabled={step === 3} onClick={() => setStep(step + 1)}>{t("bdNext")}</Button></div>
    </div>
  );
}

function Contract({ form, set, params, live, canEdit, canFollow, units, providers }: Props) {
  const { t, money } = useI18n();
  const text = (k: Plain, label: TKey, more: { type?: string; list?: string; max?: number; hint?: string; can?: boolean } = {}) => (
    <Field id={`tp-${k}`} label={t(label)} {...(more.hint ? { hint: more.hint } : {})}><Input id={`tp-${k}`} type={more.type ?? "text"} {...(more.type === "number" ? { min: 0, step: "0.01" } : { maxLength: more.max ?? 300 })} list={more.list} disabled={!(more.can ?? canEdit)} value={form[k]} onChange={(e) => set({ [k]: e.target.value })} /></Field>
  );
  const types = params.services.filter((s) => s.active || s.name === form.service_type).map((s) => s.name);
  return (
    <>
      <Section title={t("tpContract")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="tp-unit" label={t("tpUnit")}><select id="tp-unit" className={select} disabled={!canEdit} value={form.management_unit_id} onChange={(e) => set({ management_unit_id: e.target.value })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
          <Field id="tp-type" label={t("tpType")}><select id="tp-type" className={select} disabled={!canEdit} value={form.service_type} onChange={(e) => set({ service_type: e.target.value })}><option value="">{t("tpChoose")}</option>{[...new Set([...types, ...(form.service_type ? [form.service_type] : [])])].map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
          {text("service_name", "tpService")}
          {text("provider_name", "tpProvider", { list: "tp-providers", max: 200 })}
          <datalist id="tp-providers">{providers.map((x) => <option key={x} value={x} />)}</datalist>
          {text("evaluator", "tpEvaluator")}
          {text("follow_up", "tpFollowUp", { can: canFollow })}
          {text("evaluated_on", "tpDate", { type: "date" })}
          {text("amount", "tpAmount", { type: "number", hint: `${t("tpThresholdHint")} Q ${money(params.threshold)}` })}
          {text("term", "tpTerm")}
          <Field id="tp-kind" label={t("tpKind")}><select id="tp-kind" className={select} disabled={!canEdit} value={form.evaluation_type} onChange={(e) => set({ evaluation_type: e.target.value })}><option value="">{t("tpChoose")}</option>{EVALUATION_TYPES.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}</select></Field>
          <Field id="tp-scope" label={t("tpScope")} wide><Textarea id="tp-scope" rows={3} maxLength={4000} disabled={!canEdit} value={form.scope} onChange={(e) => set({ scope: e.target.value })} /></Field>
        </div>
      </Section>
      <Section title={t("tpFilter")} note={t("tpFilterNote")}>
        <ul className="divide-y">{QUESTIONS.map(([k, label]) => (
          <li key={k} className="flex flex-wrap items-center justify-between gap-3 py-2" data-testid={`tp-${k}`}><span className="min-w-0 flex-1 text-sm">{t(label)}</span>
            <span className="flex gap-1" role="group" aria-label={t(label)}>{(["si", "no"] as const).map((v) => <Button key={v} type="button" size="sm" disabled={!canEdit} aria-pressed={form.filter[k] === v} variant={form.filter[k] === v ? "default" : "outline"} onClick={() => set({ filter: { ...form.filter, [k]: form.filter[k] === v ? "" : v } })}>{t(v === "si" ? "tpYes" : "tpNo")}</Button>)}</span></li>
        ))}</ul>
        <p className="text-sm">{t("tpAutomatic")}: <b>{t(`tpAp_${live.applicability}`)}</b></p>
        <Field id="tp-filter-note" label={t("tpFilterWhy")}><Textarea id="tp-filter-note" rows={2} maxLength={4000} disabled={!canEdit} value={form.filter_note} onChange={(e) => set({ filter_note: e.target.value })} /></Field>
      </Section>
    </>
  );
}

function Ratings({ form, set, params, live, canEdit, previous }: Props) {
  const { t } = useI18n();
  const put = (key: string, patch: Record<string, string>) => set({ ratings: { ...form.ratings, [key]: { ...form.ratings[key], ...patch } } });
  return (
    <Section title={t("tpVariables")} note={t("tpVariablesNote")}>
      {live.applicability !== "aplica" && <p className="rounded border border-warning bg-warning/15 p-2 text-sm">{t(live.applicability === "no_aplica" ? "tpNotNeededNote" : "tpFilterFirst")}</p>}
      <ol className="divide-y">{params.variables.map((v, i) => {
        const r = form.ratings[v.key] ?? {}, n = ratingOf(r["value"]), w = weighted(r["value"], v.weight), before = previous?.[v.key]?.["value"];
        return (
          <li key={v.key} className="grid gap-3 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" data-testid="tp-variable">
            <div className="space-y-2">
              <p className="font-medium">{i + 1}. {v.name} <span className="ml-1 text-sm font-normal text-muted-foreground">{t("tpWeight")} {Number((v.weight * 100).toFixed(6))}%</span></p>
              <div className="flex flex-wrap gap-1" role="group" aria-label={v.name}>{[1, 2, 3, 4, 5].map((x) => <Button key={x} type="button" size="sm" className="w-10" disabled={!canEdit} title={v.criteria[x - 1]} aria-pressed={n === x} variant={n === x ? (x === 5 ? "destructive" : "default") : "outline"} onClick={() => put(v.key, { value: n === x ? "" : String(x) })}>{x}</Button>)}</div>
              <p className="text-sm" data-testid="tp-criterion">{n ? v.criteria[n - 1] : <span className="text-muted-foreground">{t("tpUnrated")}</span>}</p>
              <p className="text-xs text-muted-foreground">{t("tpWeighted")}: <b className="text-foreground">{w === null ? "—" : w.toFixed(2)}</b>{before && <> · {t("tpBefore")}: {before}</>}</p>
            </div>
            <Field id={`tp-n-${v.key}`} label={t("tpWhy")}><Textarea id={`tp-n-${v.key}`} rows={3} maxLength={2000} disabled={!canEdit} value={r["note"] ?? ""} onChange={(e) => put(v.key, { note: e.target.value })} /></Field>
          </li>
        );
      })}</ol>
      <p className="border-t pt-3 text-right">{t("tpScore")}: <b className="text-lg">{live.score === null ? "—" : live.score.toFixed(2)}</b></p>
    </Section>
  );
}

function Measures({ form, set, params, live, canFollow }: Props) {
  const { t } = useI18n();
  const put = (key: string, patch: Record<string, string>) => set({ measures: { ...form.measures, [key]: { ...form.measures[key], ...patch } } });
  return (
    <Section title={t("tpMeasures")}>
      {!live.class_key && <p className="text-sm text-muted-foreground">{t("tpNoClass")}</p>}
      <ul className="divide-y">{params.measures.map((m) => {
        const r = form.measures[m.key] ?? {}, req = requirement(params, m, live.class_key), id = `tp-m-${m.key}`;
        const lacks = (r["status"] === "cumplida" || r["status"] === "no_aplica") && !r["decision"]?.trim();
        return (
          <li key={m.key} className="space-y-3 py-4" data-testid="tp-measure">
            <p className="flex flex-wrap items-center gap-2"><b>{m.name}</b>{req && <span className="rounded border px-2 py-0.5 text-xs" data-testid="tp-requirement">{req}</span>}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field id={`${id}-s`} label={t("status")}><select id={`${id}-s`} className={select} disabled={!canFollow} value={r["status"] ?? ""} onChange={(e) => put(m.key, { status: e.target.value })}><option value="">—</option>{MEASURE_STATUSES.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}</select></Field>
              <Field id={`${id}-r`} label={t("responsible")}><Input id={`${id}-r`} maxLength={200} disabled={!canFollow} value={r["responsible"] ?? ""} onChange={(e) => put(m.key, { responsible: e.target.value })} /></Field>
              <Field id={`${id}-d`} label={t("dueDate")}><Input id={`${id}-d`} type="date" disabled={!canFollow} value={r["due"] ?? ""} onChange={(e) => put(m.key, { due: e.target.value })} /></Field>
            </div>
            <Field id={`${id}-n`} label={t("tpDecision")}><Textarea id={`${id}-n`} rows={2} maxLength={2000} disabled={!canFollow} value={r["decision"] ?? ""} onChange={(e) => put(m.key, { decision: e.target.value })} /></Field>
            {lacks && <p className="text-sm text-destructive">{t("tpX_measure")}</p>}
          </li>
        );
      })}</ul>
    </Section>
  );
}

function Conclusions({ form, set, params, live, canEdit, canFollow }: Props) {
  const { t } = useI18n();
  const again = params.measures.find((m) => m.key === "reevaluacion_de_criticidad"), req = again ? requirement(params, again, live.class_key) : null;
  const date = suggestedReview(req, form.evaluated_on);
  return (
    <Section title={t("tpConclusions")}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="tp-conclusions" label={t("tpConclusion")} wide><Textarea id="tp-conclusions" rows={4} maxLength={4000} disabled={!canEdit} value={form.conclusions} onChange={(e) => set({ conclusions: e.target.value })} /></Field>
        <Field id="tp-conditions" label={t("tpConditions")} wide><Textarea id="tp-conditions" rows={3} maxLength={4000} disabled={!canEdit} value={form.conditions} onChange={(e) => set({ conditions: e.target.value })} /></Field>
        <Field id="tp-prepared" label={t("tpPrepared")}><Input id="tp-prepared" maxLength={300} disabled={!canEdit} value={form.prepared_by} onChange={(e) => set({ prepared_by: e.target.value })} /></Field>
        <Field id="tp-validated" label={t("tpValidated")} hint={t("tpValidatedHint")}><Input id="tp-validated" maxLength={300} disabled={!canFollow} value={form.validated_by} onChange={(e) => set({ validated_by: e.target.value })} /></Field>
        <Field id="tp-next" label={t("tpNext")} {...(req ? { hint: `${t("tpNextHint")}: ${req}` } : {})}><div className="flex gap-2"><Input id="tp-next" type="date" disabled={!canFollow} value={form.next_review} onChange={(e) => set({ next_review: e.target.value })} />{canFollow && date && date !== form.next_review && <Button type="button" variant="outline" onClick={() => set({ next_review: date })}>{date.split("-").reverse().join("/")}</Button>}</div></Field>
      </div>
      <p className="text-xs text-muted-foreground">{t("tpScoreNote")}</p>
    </Section>
  );
}
