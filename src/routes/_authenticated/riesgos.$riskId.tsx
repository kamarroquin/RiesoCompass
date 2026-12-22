import { createFileRoute, Link, notFound, useNavigate, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CalendarClock, ClipboardList, History } from "lucide-react";
import { FlowStatus } from "@/components/risk/FlowStatus";
import { EventDrafts, ReportForm } from "@/components/events/ReportForm";
import { EFFECT_KEYS } from "@/lib/events";
import { codeName } from "@/lib/catalogs";
import type { Tables } from "@/integrations/supabase/types";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RiskForm } from "@/components/risk/RiskForm";
import { RiskHistory } from "@/components/risk/RiskHistory";
import { Assignment, takenByOther } from "@/components/risk/Assignment";
import { RiskPlans } from "@/components/plans/RiskPlans";
import { hasCoveringPlan } from "@/lib/plans";
import { needsActionPlan } from "@/lib/scoring";
import { scoreOf } from "@/lib/method";
import { EvidenceButton } from "@/components/evidence/Evidence";
import { useI18n, type TKey } from "@/lib/i18n";
import { matrixUpdateReviewQuery, meQuery, refQuery, riskPlansQuery, riskQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/riesgos/$riskId")({
  head: () => ({ meta: [{ title: "Riesgo — PRISMA Risk CHN" }, { name: "description", content: "Detalle y valoración del riesgo." }, { property: "og:title", content: "Riesgo" }, { property: "og:description", content: "Detalle y valoración del riesgo." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  // `update`: the monthly report this risk is being reviewed from (set by the report's window).
  validateSearch: (s: Record<string, unknown>): { update?: string } => (typeof s["update"] === "string" && s["update"] ? { update: s["update"] } : {}),
  loader: async ({ context, params }) => {
    const [risk] = await Promise.all([context.queryClient.ensureQueryData(riskQuery(params.riskId)), context.queryClient.ensureQueryData(refQuery), context.queryClient.ensureQueryData(riskPlansQuery(params.riskId))]);
    if (!risk) throw notFound();
  },
  errorComponent: ({ error }: ErrorComponentProps) => <p className="text-destructive">{error instanceof Error ? error.message : "Error"}</p>,
  notFoundComponent: () => <p>404</p>,
  component: RiskPage,
});

const SOURCE_FIELDS = ["unit", "department", "procedure", "user", "registered", "status", "plan_id", "plan_name", "plan_progress", "inherent", "residual"];

function RiskPage() {
  const { riskId } = Route.useParams();
  const search = Route.useSearch();
  const { t, loc, money } = useI18n();
  const qc = useQueryClient();
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: ref } = useSuspenseQuery(refQuery);
  const { data: risk } = useSuspenseQuery(riskQuery(riskId));
  const { data: plans } = useSuspenseQuery(riskPlansQuery(riskId));
  const navigate = useNavigate();
  // The risk this one was merged into; its code is missing when the reader may not see that risk.
  const { data: merged } = useQuery({
    queryKey: ["risk-code", risk?.merged_into], enabled: !!risk?.merged_into,
    queryFn: async () => (await supabase.from("risks").select("id, code").eq("id", risk?.merged_into ?? "").maybeSingle()).data,
  });
  const [panel, setPanel] = useState<"plans" | "events" | "history" | null>(null);
  const [reporting, setReporting] = useState(false);
  const [draft, setDraft] = useState<Tables<"event_drafts"> | null>(null);
  const { data: reviewData } = useQuery({ ...matrixUpdateReviewQuery(search.update ?? ""), enabled: !!search.update && me.isStaff });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (!risk) return null;

  const covered = hasCoveringPlan(plans);
  const scored = scoreOf(ref, risk);
  const planWarning = needsActionPlan(scored.scale, scored.s.residualLevel) && !covered;
  const changes = [...risk.risk_changes].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const events = [...risk.events].sort((a, b) => b.created_at.localeCompare(a.created_at));
  // A draft whose latest recorded change moved it back to draft was returned by Risk.
  // Taking or reassigning the risk and edits to a shared control are logged too, so those entries are skipped.
  const SIDE = ["assigned", "control_edit", "control_migrated"];
  const onlyAssignment = (details: unknown) => Array.isArray(details) && details.length > 0
    && details.every((d) => !!d && typeof d === "object" && !Array.isArray(d) && SIDE.includes(String(d["field"])));
  const lastChange = changes.find((c) => !onlyAssignment(c.details));
  const returned = risk.status === "borrador" && lastChange?.summary.includes("→ borrador") ? lastChange : null;
  const locked = takenByOther(risk, me);
  // What the bank's matrix said about this risk and has no field in the app.
  const src = risk.import_source && typeof risk.import_source === "object" && !Array.isArray(risk.import_source) ? risk.import_source : {};
  const source = SOURCE_FIELDS.flatMap((k) => { const v = src[k]; return typeof v === "string" && v ? [[k, v] as const] : []; });

  /** Event triage: "keep" closes the alert with a note; "new" does the same and opens a new risk prefilled from the event. */
  async function triage(kind: "keep" | "new") {
    if (!risk) return;
    if (!note.trim()) { toast.error(t("triageNoteRequired")); return; }
    if (kind === "new") {
      // The flag is cleared only after the new risk is saved (see riesgos.nuevo), so abandoning the form keeps the alert.
      navigate({ to: "/riesgos/nuevo", search: { from: risk.id, ev: events[0]?.id, note: note.trim().slice(0, 500) } });
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("risks").update({
      needs_review: false, change_reason: (t("triageKeptPrefix") + note.trim()).slice(0, 1000),
    }).eq("id", risk.id);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    setNote("");
    toast.success(t("saved"));
    qc.invalidateQueries();
  }

  function reassess() {
    toast(t("triageReassessHint"));
    document.getElementById("risk-form")?.scrollIntoView({ behavior: "smooth" });
  }

  // Reviewing this risk as part of a monthly report: only while the report is open and the risk still waits for Risk.
  const updateTaken = !me.isAdmin && !!reviewData?.update.assigned_to && reviewData.update.assigned_to !== me.id;
  const reviewing = me.isStaff && !updateTaken && reviewData && !reviewData.update.reviewed_at && reviewData.update.risk_ids.includes(risk.id) && risk.status === "enviado" && !risk.archived_at ? reviewData : null;
  const backToReport = () => { if (search.update) void navigate({ to: "/reportes/$updateId", params: { updateId: search.update } }); };
  async function decide(decision: "validar" | "devolver", why: string) {
    if (!risk || !search.update) return;
    const { error } = await supabase.rpc("decide_matrix_update", { p_update: search.update, p_risk: risk.id, p_decision: decision, ...(why ? { p_note: why } : {}) });
    if (error) throw new Error(error.message);
    toast.success(t("decisionSaved"));
    await qc.invalidateQueries({ queryKey: ["matrix-update"] });
    backToReport();
  }
  const effectsOf = (e: (typeof events)[number]) => {
    const v = e.effects && typeof e.effects === "object" && !Array.isArray(e.effects) ? e.effects : {};
    return EFFECT_KEYS.flatMap((k) => (typeof v[k] === "string" && v[k] ? [`${t(`eff_${k}`)}: ${v[k]}`] : []));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl">{risk.code ? <span className="mr-2 text-muted-foreground">R{risk.code}</span> : null}{risk.risk || t("risk")}</h1>
        <span className="rounded border px-2 py-0.5 text-xs">{t(`status_${risk.status}`)}</span>
        {risk.archived_at && (
          <span data-testid="archived-badge" className="rounded border border-dashed px-2 py-0.5 text-xs text-muted-foreground">
            {risk.archive_reason === "unificado" ? <>{t("mergedInto")} {merged ? <Link to="/riesgos/$riskId" params={{ riskId: merged.id }} className="font-medium text-primary underline-offset-4 hover:underline">R{merged.code}</Link> : "—"}</>
              : risk.archive_reason === "eliminado" ? t("reason_eliminado") : t("archived")}
          </span>
        )}
        {risk.needs_review && <span className="rounded bg-destructive px-2 py-0.5 text-xs text-primary-foreground">{t("needsReview")}</span>}
        <Assignment kind="risk" id={risk.id} item={risk} me={me} canTake={!risk.archived_at} />
      </div>
      {returned && (
        <div className="rounded border border-warning bg-warning/15 p-3 text-sm">
          <p className="font-medium">{t("returnedBanner")}</p>
          <p>{returned.reason.replace(/^(Devuelto para corrección|Returned for correction): /, "")}</p>
          {!me.isStaff && <p className="mt-1 text-muted-foreground">{t("returnedAndSend")}</p>}
        </div>
      )}
      {me.isStaff && !locked && risk.needs_review && (
        <Card className="border-destructive">
          <CardHeader><CardTitle className="text-lg">{t("triageTitle")}</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {events[0] && <p className="rounded bg-muted p-2">{events[0].description} · {events[0].occurred_on} · {money(Number(events[0].loss_amount))}</p>}
            <p className="text-muted-foreground">{t("triageHint")}</p>
            <div className="space-y-1.5"><Label htmlFor="triage-note">{t("triageNote")}</Label><Textarea id="triage-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => triage("keep")}>{t("triageKeep")}</Button>
              <Button disabled={busy} variant="outline" onClick={reassess}>{t("triageReassess")}</Button>
              <Button disabled={busy} variant="outline" onClick={() => triage("new")}>{t("triageNew")}</Button>
            </div>
            <ul className="space-y-1 text-muted-foreground" data-testid="triage-help">
              <li><span className="font-medium text-foreground">{t("triageKeep")}:</span> {t("triageKeepHelp")}.</li>
              <li><span className="font-medium text-foreground">{t("triageReassess")}:</span> {t("triageReassessHelp")}.</li>
              <li><span className="font-medium text-foreground">{t("triageNew")}:</span> {t("triageNewHelp")}.</li>
            </ul>
          </CardContent>
        </Card>
      )}
      {search.update && me.isStaff && reviewData && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-warning bg-warning/15 p-3 text-sm" data-testid="review-banner">
          <p className="min-w-0"><span className="font-medium">{t("reviewBanner")}:</span> {[reviewData.update.unit_name, reviewData.update.area_name].filter(Boolean).join(" / ")} · {reviewData.update.period.slice(5, 7)}/{reviewData.update.period.slice(0, 4)}
            {!reviewing && <span className="block text-muted-foreground">{t("reviewNotWaiting")}</span>}</p>
          <Button size="sm" variant="outline" onClick={backToReport}>{t("backToReport")}</Button>
        </div>
      )}
      <FlowStatus risk={risk} returned={!!returned} department={ref.areas.find((a) => a.id === risk.area_id)?.name ?? ""} />
      <div className="flex flex-wrap items-center gap-2" data-testid="risk-panels">
        <Button variant="outline" className={planWarning ? "border-warning" : undefined} onClick={() => setPanel("plans")}><ClipboardList />{t("plansButton")}{plans.length > 0 && ` (${plans.length})`}</Button>
        <Button variant="outline" onClick={() => setPanel("events")}><CalendarClock />{t("eventsButton")}{events.length > 0 && ` (${events.length})`}</Button>
        <Button variant="outline" aria-label={`${t("historyShow")} (${changes.length})`} title={t("historyShow")} onClick={() => setPanel("history")}><History />{t("history")} ({changes.length})</Button>
        <EvidenceButton kind="risk" id={risk.id} name={`R${risk.code}`} canAttach={!risk.archived_at} />
        {planWarning && <span className="text-sm" data-testid="plan-warning-inline">{t("planRequired")}</span>}
      </div>
      <RiskForm key={`${risk.updated_at}-${risk.controls.length}`} risk={risk} me={me} ref={ref} hasPlan={covered} locked={locked}
        {...(reviewing ? { review: { note: reviewing.decisions.find((d) => d.risk_id === risk.id && !d.applied_at)?.note ?? "", onDecide: decide, onBack: backToReport } } : {})} />
      {source.length > 0 && (
        <details className="rounded-xl border bg-card p-4 text-sm" data-testid="import-source">
          <summary className="cursor-pointer font-medium">{t("origData")}</summary>
          <dl className="mt-3 grid gap-2 md:grid-cols-3">
            {source.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{t(`src_${k}` as TKey)}</dt><dd className="break-words">{v}</dd></div>)}
          </dl>
        </details>
      )}
      <Dialog open={panel === "plans"} onOpenChange={(o) => setPanel(o ? "plans" : null)}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader><DialogTitle>{t("plansButton")} · R{risk.code}</DialogTitle></DialogHeader>
          <RiskPlans risk={risk} me={me} plans={plans} warn={planWarning} />
        </DialogContent>
      </Dialog>
      <Dialog open={panel === "events"} onOpenChange={(o) => { setPanel(o ? "events" : null); if (!o) { setReporting(false); setDraft(null); } }}>
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto" data-testid="risk-events">
          <DialogHeader><DialogTitle>{t("eventsButton")} · R{risk.code}</DialogTitle></DialogHeader>
          {reporting
            ? <ReportForm key={draft?.id ?? "new"} riskId={risk.id} {...(draft ? { draft } : {})} onDone={() => { setReporting(false); setDraft(null); }} />
            : (
              <div className="space-y-4">
                <Button onClick={() => { setDraft(null); setReporting(true); }}>{t("reportEvent")}</Button>
                <EventDrafts riskId={risk.id} onOpen={(d) => { setDraft(d); setReporting(true); }} />
                <div>
                  <p className="text-sm font-medium">{t("reportedEvents")}</p>
                  {events.length === 0 && <p className="mt-1 text-sm text-muted-foreground">{t("none")}</p>}
                  <ul className="mt-1 divide-y text-sm">
                    {events.map((e) => (
                      <li key={e.id} data-testid="risk-event" className="py-3">
                        {e.occurrence && <span className="mb-1 inline-block rounded border px-1.5 text-xs">{t(`occ_${e.occurrence}` as TKey)}</span>}
                        <p>{e.description}</p>
                        {effectsOf(e).map((x) => <p key={x} className="text-xs text-muted-foreground">{x}</p>)}
                        <p className="text-xs text-muted-foreground">{e.date_known ? e.occurred_on : t("dateUnknown")} · {money(Number(e.loss_amount))}{e.category_id ? ` · ${loc(ref.riskCategories.find((c) => c.id === e.category_id)?.name)}` : ""}
                          {e.process_id ? ` · ${codeName(ref.processes.find((p) => p.id === e.process_id))}` : ""} · {e.reviewed_at ? t("evReviewed") : t("evPending")}</p>
                        <div className="mt-1"><EvidenceButton kind="event" id={e.id} name={t("eventWord")} size="sm" canAttach={me.isStaff || (e.reported_by === me.id && !e.reviewed_at)} /></div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
        </DialogContent>
      </Dialog>
      <Sheet open={panel === "history"} onOpenChange={(o) => setPanel(o ? "history" : null)}>
        <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-none lg:w-1/2" data-testid="history-panel">
          <SheetHeader><SheetTitle>{t("history")} · R{risk.code}</SheetTitle></SheetHeader>
          <div className="mt-4"><RiskHistory changes={changes} /></div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
