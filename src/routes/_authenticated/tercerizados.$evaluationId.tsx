import { createFileRoute, Link, useBlocker } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PdfButton } from "@/components/brand/PdfButton";
import { EvidencePanel } from "@/components/evidence/Evidence";
import { Capacity, Contingency } from "@/components/outsourcing/Complements";
import { Criticality, ResultCard, type Live } from "@/components/outsourcing/Criticality";
import { amountOf, changes, toForm, type Form } from "@/components/outsourcing/form";
import { History } from "@/components/outsourcing/History";
import { EvaluationStatus, forceIds, Section } from "@/components/outsourcing/parts";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/lib/i18n";
import { applicability, classify, entries, missing, scoreOf, topFactors, tpError, type TpEvaluation, type TpParams } from "@/lib/outsourcing";
import type { PdfTools } from "@/lib/pdf";
import { meQuery, refQuery, tpEvaluationsQuery, tpParamsQuery, tpProvidersQuery } from "@/lib/queries";

const TABS = ["criticidad", "capacidad", "contingencia", "historial"] as const;
type Tab = (typeof TABS)[number];
export const Route = createFileRoute("/_authenticated/tercerizados/$evaluationId")({
  head: () => ({ meta: [{ title: "Gestión de Terceros — PRISMA Risk CHN" }, { name: "description", content: "Evaluación de criticidad de un servicio tercerizado." }] }),
  validateSearch: (s: Record<string, unknown>): { tab?: Tab | undefined } => ({ tab: TABS.find((x) => x === s["tab"]) }),
  loader: ({ context: { queryClient: q } }) => Promise.all([q.fetchQuery(tpEvaluationsQuery), q.ensureQueryData(tpParamsQuery), q.ensureQueryData(tpProvidersQuery), q.ensureQueryData(refQuery)]),
  component: Page,
});

function Page() {
  const { t } = useI18n();
  const { evaluationId } = Route.useParams();
  const { data: list } = useSuspenseQuery(tpEvaluationsQuery);
  const { data: versions } = useSuspenseQuery(tpParamsQuery);
  const e = list.find((x) => x.id === evaluationId), v = versions.find((x) => x.id === e?.params_id);
  if (!e || !v) return <p className="rounded border bg-card p-6">{t("tpGone")}</p>;
  return <Editor key={e.id} e={e} list={list} params={v.data} version={v.version} outdated={v.id !== versions[0]?.id} />;
}

function Editor({ e, list, params, version, outdated }: { e: TpEvaluation; list: TpEvaluation[]; params: TpParams; version: number; outdated: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const navigate = Route.useNavigate();
  const { tab = "criticidad" } = Route.useSearch();
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: ref } = useSuspenseQuery(refQuery);
  const { data: providers } = useSuspenseQuery(tpProvidersQuery);
  // What was on the screen when it was last read or saved: a refresh in the background never touches what is being typed.
  const [base, setBase] = useState(() => ({ rev: e.rev, form: toForm(e) }));
  const [form, setForm] = useState(base.form);
  const [busy, setBusy] = useState(false);
  const force = forceIds(list), current = force.has(e.id), draft = e.status === "draft";
  const mayWrite = me.isStaff;
  const canEdit = draft && mayWrite, canFollow = (draft || current) && mayWrite;
  const pending = changes(form, base.form), dirty = canFollow && Object.keys(pending).length > 0;
  useBlocker({ shouldBlockFn: ({ current: a, next: b }) => dirty && a.pathname !== b.pathname && !confirm(t("tpLeave")), enableBeforeUnload: () => dirty });
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  // A draft shows its result while it is typed; a finished one shows the stored result.
  const ap = applicability(amountOf(form), form.filter, params.threshold), score = scoreOf(params, form.ratings, ap), cls = classify(params, score);
  const live: Live = draft ? { applicability: ap, score, class_key: cls?.key ?? null, class_name: cls?.name ?? null } : { applicability: e.applicability as Live["applicability"], score: e.score, class_key: e.class_key, class_name: e.class_name };
  const previous = list.filter((x) => x.service_id === e.service_id && x.status === "completed" && x.number < e.number).sort((a, b) => b.number - a.number)[0];
  const units = ref.units.filter((u) => u.id === e.management_unit_id || u.active);

  /** The row itself, never the shared list: a refresh of the list already on its way could bring what there was before the save. */
  async function read(): Promise<TpEvaluation> {
    const { data, error } = await supabase.from("tp_evaluations").select("*").eq("id", e.id).single();
    if (error) throw new Error(error.message);
    return data;
  }
  /** Reads the evaluation again and starts over from what the database has. */
  async function reload() {
    const next = await read(), f = toForm(next);
    await qc.cancelQueries({ queryKey: tpEvaluationsQuery.queryKey });
    qc.setQueryData(tpEvaluationsQuery.queryKey, (l) => l?.map((x) => (x.id === next.id ? next : x)));
    setBase({ rev: next.rev, form: f }); setForm(f);
    void qc.invalidateQueries({ queryKey: ["tp"] });
    return next;
  }
  async function save(quiet = false): Promise<TpEvaluation | null> {
    if (dirty) {
      const { error } = await supabase.rpc("tp_save", { p_id: e.id, p_rev: base.rev, p_data: pending });
      if (error) { toast.error(tpError(error.message, t)); return null; }
      if (!quiet) toast.success(t("roSaved"));
    }
    return reload();
  }
  const act = (fn: () => Promise<unknown>) => async () => { setBusy(true); try { await fn(); } catch (x) { toast.error(tpError(x instanceof Error ? x.message : String(x), t)); } finally { setBusy(false); } };
  const call = async (r: PromiseLike<{ error: { message: string } | null }>) => { const { error } = await r; if (error) throw new Error(error.message); };
  const complete = act(async () => {
    const now = await save(true);
    if (!now) return;
    const lacks = missing(now, params);
    if (lacks.length) { toast.error(`${t("tpMissing")}: ${lacks.map((k) => t(k)).join(", ")}`); return; }
    const r = entries(now.ratings), blank = now.applicability === "aplica" ? params.variables.filter((v) => !r[v.key]?.["note"]).length : 0, top = topFactors(params, r);
    if (!confirm([t("tpFinishConfirm"), blank ? t("tpFinishBlank").replace("{n}", String(blank)) : "", top.length ? `${t("tpTop")}: ${top.map((v) => v.name).join(", ")}.` : ""].filter(Boolean).join("\n\n"))) return;
    await call(supabase.rpc("tp_complete", { p_id: now.id, p_rev: now.rev }));
    await reload();
    toast.success(t("tpFinished"));
  });
  const drop = act(async () => {
    const note = prompt(t("tpCancelWhy"))?.trim();
    if (!note) return;
    await call(supabase.rpc("tp_cancel", { p_id: e.id, p_note: note }));
    await reload();
  });
  const again = act(async () => {
    if (!confirm(t("tpAgainConfirm"))) return;
    if (!(await save(true))) return;
    const { data, error } = await supabase.rpc("tp_reevaluate", { p_id: e.id });
    if (error) throw new Error(error.message);
    await qc.invalidateQueries({ queryKey: ["tp"] });
    void navigate({ to: "/tercerizados/$evaluationId", params: { evaluationId: data }, search: {} });
  });
  const update = act(async () => { const now = await save(true); if (!now || !confirm(t("tpUseNewConfirm"))) return; await call(supabase.rpc("tp_use_params", { p_id: now.id, p_rev: now.rev })); await reload(); });
  const pdf = async (tools: PdfTools) => {
    return (await import("@/lib/pdf-outsourcing")).outsourcingPdf(tools, await read(), params, version);
  };
  const shared = { form, set, params, live, canFollow };
  const labels = { criticidad: "tpTabCriticality", capacidad: "tpTabCapacity", contingencia: "tpTabContingency", historial: "tpTabHistory" } as const;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1"><Link to="/tercerizados" search={{ tab: "evaluaciones" }} className="text-sm text-primary underline-offset-4 hover:underline">← {t("tpNav")}</Link>
          <h1 className="break-words text-3xl">{e.service_name}</h1><p className="text-sm text-muted-foreground">{t("tpNumber")} {e.number} · {e.unit_name}{e.provider_name ? ` · ${e.provider_name}` : ""}</p><EvaluationStatus e={e} current={current} />{e.completed_at && <span className="ml-2 text-xs text-muted-foreground">{e.completed_by_name} · {new Date(e.completed_at).toLocaleString()}</span>}</div>
        <div className="flex flex-wrap gap-2">
          <PdfButton make={pdf} disabled={dirty} />
          {canEdit && <Button variant="ghost" disabled={busy} onClick={() => void drop()}>{t("tpCancel")}</Button>}
          {canFollow && !draft && !list.some((x) => x.service_id === e.service_id && x.status === "draft") && <Button variant="outline" disabled={busy} onClick={() => void again()}>{t("tpAgain")}</Button>}
          {canFollow && <Button variant={draft ? "outline" : "default"} disabled={busy || !dirty} onClick={() => void act(() => save())()}>{t("tpSave")}</Button>}
          {canEdit && <Button disabled={busy} onClick={() => void complete()}>{t("tpFinish")}</Button>}
        </div>
      </div>
      {dirty && <p role="status" className="text-sm text-muted-foreground" data-testid="tp-dirty">{t("tpUnsaved")}</p>}
      {canEdit && outdated && <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-warning bg-warning/15 p-3 text-sm" data-testid="tp-outdated"><span>{t("tpOutdated")}</span><Button size="sm" variant="outline" disabled={busy} onClick={() => void update()}>{t("tpUseNew")}</Button></div>}
      {e.status === "completed" && !current && <p className="rounded border bg-card p-3 text-sm">{t("tpHistoricNote")}</p>}
      <ResultCard params={params} live={live} ratings={form.ratings} note={`${t("tpVersion")} ${version}`} />
      <Tabs value={tab} onValueChange={(v) => void navigate({ search: { tab: v as Tab }, replace: true })}>
        <TabsList className="h-auto flex-wrap justify-start">{TABS.map((x) => <TabsTrigger key={x} value={x}>{t(labels[x])}</TabsTrigger>)}</TabsList>
        <fieldset disabled={busy} className="mt-4 min-w-0">
          <TabsContent value="criticidad"><Criticality {...shared} canEdit={canEdit} units={units} providers={providers.map((p) => p.name)} previous={previous ? entries(previous.ratings) : null} /></TabsContent>
          <TabsContent value="capacidad"><Capacity {...shared} /></TabsContent>
          <TabsContent value="contingencia"><Contingency {...shared} /></TabsContent>
          <TabsContent value="historial"><History e={e} list={list} params={params} /></TabsContent>
        </fieldset>
      </Tabs>
      <Section title={t("tpFiles")} note={t("tpFilesNote")}><EvidencePanel kind="tp" id={e.id} canAttach={canFollow} /></Section>
    </div>
  );
}
