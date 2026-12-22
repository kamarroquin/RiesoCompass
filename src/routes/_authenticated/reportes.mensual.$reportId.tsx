import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ItemEditor, useLevels } from "@/components/ro/ItemEditor";
import { PlanFollowUp } from "@/components/ro/PlanFollowUp";
import { ReportStatus } from "@/components/ro/ReportStatus";
import { LevelBadge } from "@/components/risk/LevelBadge";
import { Button } from "@/components/ui/button";
import { PdfButton } from "@/components/brand/PdfButton";
import type { PdfTools } from "@/lib/pdf";
import { useUploading } from "@/components/evidence/Evidence";
import type { Tables } from "@/integrations/supabase/types";
import { useI18n, type TKey } from "@/lib/i18n";
import { cancelMonthlyReport } from "@/lib/evidence.functions";
import { allRows, controlsQuery, eventsQuery, meQuery, refQuery, roPeriodsQuery, roProblemsQuery, roReportQuery, type RefData } from "@/lib/queries";
import { baseNames, periodLabel, problemText, readItem, roError } from "@/lib/ro-report";

export const Route = createFileRoute("/_authenticated/reportes/mensual/$reportId")({
  head: () => ({ meta: [{ title: "Reporte mensual — PRISMA Risk CHN" }, { name: "description", content: "Reporte mensual de eventos de riesgo operativo." }] }),
  loader: ({ context, params }) => Promise.all([context.queryClient.fetchQuery(roReportQuery(params.reportId)), context.queryClient.ensureQueryData(refQuery)]),
  component: ReportPage,
});

type Item = Tables<"ro_items">;

function Row({ item, refData, wide, problems, review, known, action, onOpen }: { item: Item; refData: RefData; wide: boolean; problems: string[]; review: boolean; known: number; action: string; onOpen: () => void }) {
  const { t } = useI18n();
  const d = readItem(item);
  const { base, official, proposed } = useLevels(refData, item, d);
  const shown = proposed ?? official;
  return (
    <tr className="border-t align-top hover:bg-muted/50" data-testid="ro-item" data-review={item.review} data-declaration={item.declaration ?? ""}>
      <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">R{base.code}{base.external_code && <span className="block text-xs">{base.external_code}</span>}</td>
      <td className="max-w-md px-3 py-2">{base.risk || base.activity}
        {wide && <span className="block text-xs text-muted-foreground">{baseNames(item.base).area}</span>}
        {review && item.declaration === "PT" && known > 0 && <span className="mt-1 block text-xs text-destructive" data-testid="ro-known-alert">{t("roKnownAlert").replace("{n}", String(known))}</span>}
        {problems.length > 0 && item.declaration && <span className="mt-1 block text-xs">{t("roMissing")}: {problems.map((p) => problemText(p, t)).join("; ")}</span>}
        {item.review === "correction" && <span className="mt-1 block text-xs"><b>{t("roReviewNote")}:</b> {item.review_note}</span>}</td>
      <td className="px-3 py-2"><LevelBadge scale={shown.scale} level={shown.s.inherentLevel} />{proposed && <span className="block text-xs text-muted-foreground">{t("roProposed")}</span>}</td>
      <td className="px-3 py-2"><LevelBadge scale={shown.scale} level={shown.s.residualLevel} /></td>
      <td className="px-3 py-2">{item.declaration ? <><b>{item.declaration}</b> <span className="text-xs text-muted-foreground">{item.declaration === "PT" ? t("roPTShort") : `${d.events.length} ${t("roEventsWord")}${d.disposition ? ` · ${t(`roDispShort_${d.disposition}`)}` : ""}`}</span></> : <span className="rounded border border-dashed px-1.5 text-xs">{t("roUndeclared")}</span>}</td>
      <td className="px-3 py-2 text-xs">{t(`roR_${item.review}` as TKey)}</td>
      <td className="px-3 py-2 text-right"><Button size="sm" variant="outline" aria-label={`${action} R${base.code}`} onClick={onOpen}>{action}</Button></td>
    </tr>
  );
}

function ReportPage() {
  const { reportId } = Route.useParams();
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const navigate = Route.useNavigate();
  const uploading = useUploading();
  const cancel = useServerFn(cancelMonthlyReport);
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: ref } = useSuspenseQuery(refQuery);
  const { data } = useSuspenseQuery(roReportQuery(reportId));
  const { data: periods } = useQuery(roPeriodsQuery);
  const mine = data?.report.user_id === me.id;
  const status = data?.report.status ?? "";
  const writing = mine && (status === "draft" || status === "returned");
  const canReview = !!data && me.isStaff && !mine && (status === "submitted" || status === "review") && (!data.report.reviewer_id || data.report.reviewer_id === me.id || me.isAdmin);
  const { data: problems } = useQuery({ ...roProblemsQuery(reportId, canReview ? "approve" : "submit"), enabled: writing || canReview });
  const { data: alerts } = useQuery({ ...eventsQuery, enabled: canReview });
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  if (!data) return <p className="rounded border bg-card p-6">{t("roGone")}</p>;
  const { report, items, plans, log } = data;
  const refresh = () => qc.invalidateQueries();
  const of = (id: string) => (problems ?? []).filter((p) => p.item_id === id && !(canReview && p.problem === "not_accepted")).map((p) => p.problem);
  const ofPlan = (id: string) => (problems ?? []).filter((p) => p.plan_row_id === id).map((p) => p.problem);
  const count = (d: string | null) => items.filter((i) => i.declaration === d).length;
  const corrections = items.filter((i) => i.review === "correction").length;
  const stale = items.filter((i) => of(i.id).includes("base"));
  const next = report.period.slice(0, 7);
  const knownAlerts = (i: Item) => (alerts ?? []).filter((e) => e.risk_id === i.risk_id && e.date_known && e.occurred_on.startsWith(next)).length;
  const order = (i: Item) => Number((i.base as { risk?: { code?: number } }).risk?.code ?? 0);
  const rows = items.filter((i) => !filter || (filter === "undeclared" ? !i.declaration : filter === "problems" ? of(i.id).length > 0 : filter === "PT" || filter === "OC" ? i.declaration === filter : i.review === filter)).sort((a, b) => order(a) - order(b));
  const current = items.find((i) => i.id === open);
  const mode = (i: Item) => (writing && (status === "draft" || i.review === "correction") ? "write" as const : canReview ? "review" as const : "read" as const);

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, done?: TKey) {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) toast.error(roError(error.message, t)); else if (done) toast.success(t(done));
    await refresh();
    return !error;
  }
  async function submit() {
    if (uploading) { toast.error(t("evWait")); return; }
    const late = !report.late && !periods?.find((p) => p.period === report.period)?.open;
    if (!confirm(late ? t("roLateConfirm") : t("roSubmitConfirm"))) return;
    await run(() => supabase.rpc("ro_submit", { p_report: report.id, p_accept_late: late }), "roSubmitted");
  }
  async function drop() {
    if (!confirm(t("roCancelConfirm"))) return;
    const r = await cancel({ data: { id: report.id } });
    if (!r.ok) { toast.error(roError(r.error ?? "", t)); return; }
    await qc.invalidateQueries({ queryKey: ["ro", "reports"] });
    void navigate({ to: "/reportes" });
  }
  /** The report as it is saved right now, not as this screen last read it. */
  async function pdf(tools: PdfTools) {
    const [now, catalog, records] = await Promise.all([
      qc.fetchQuery(roReportQuery(reportId)), qc.ensureQueryData(controlsQuery),
      allRows((from) => supabase.from("ro_records").select("*").eq("report_id", reportId).order("code").range(from, from + 999)),
    ]);
    if (!now) throw new Error(t("roGone"));
    return (await import("@/lib/pdf-report")).reportPdf(tools, { ...now, ref, catalog, records });
  }
  const ask = (key: TKey) => prompt(t(key))?.trim();
  const filters: Array<[string, string]> = [["", t("allTypes")], ["undeclared", t("roUndeclared")], ["OC", "OC"], ["PT", "PT"], ["pending", t("roPendingReview")], ["correction", t("roR_correction")], ...((writing || canReview) ? [["problems", t("roMissing")] as [string, string]] : [])];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <Link to="/reportes" className="text-sm text-primary underline-offset-4 hover:underline">← {t("roNav")}</Link>
          <h1 className="text-3xl">{periodLabel(report.period, lang)}</h1>
          <p className="text-sm text-muted-foreground">{report.user_name} · {[report.unit_name, report.whole_unit ? t("roWholeUnit") : report.area_name].filter(Boolean).join(" / ")}</p>
          <ReportStatus status={report.status} late={report.late} />{report.reviewer_name && <span className="ml-2 text-xs text-muted-foreground">{t("roReviewer")}: {report.reviewer_name}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <PdfButton make={pdf} disabled={uploading} />
          {writing && status === "draft" && !report.first_submitted_at && <Button variant="ghost" disabled={busy} onClick={() => void drop()}>{t("roCancel")}</Button>}
          {writing && status === "draft" && count(null) > 0 && <Button variant="outline" disabled={busy} onClick={() => { if (confirm(t("roMarkPTConfirm").replace("{n}", String(count(null))))) void run(() => supabase.rpc("ro_mark_pt", { p_report: report.id })); }}>{t("roMarkPT")} ({count(null)})</Button>}
          {writing && <Button disabled={busy || uploading || !problems || problems.length > 0} onClick={() => void submit()}>{t(status === "draft" ? "roSend" : "roResend")}</Button>}
          {canReview && <Button variant="outline" disabled={busy || !items.some((i) => i.declaration === "PT" && i.review === "pending")} onClick={() => { if (confirm(t("roAcceptPTConfirm"))) void run(() => supabase.rpc("ro_accept_pt", { p_report: report.id })); }}>{t("roAcceptPT")}</Button>}
          {canReview && <Button variant="outline" disabled={busy || corrections === 0} onClick={() => { const note = ask("roReturnNote"); if (note) void run(() => supabase.rpc("ro_return", { p_report: report.id, p_note: note }), "roReturned"); }}>{t("roReturn")}{corrections > 0 && ` (${corrections})`}</Button>}
          {canReview && <Button disabled={busy || !problems || problems.length > 0} onClick={() => { if (confirm(t("roApproveConfirm"))) void run(() => supabase.rpc("ro_approve", { p_report: report.id }), "roApproved"); }}>{t("roApprove")}</Button>}
        </div>
      </div>
      {status === "returned" && report.review_note && <p className="rounded border border-warning bg-warning/15 p-3 text-sm" data-testid="ro-returned"><b>{t("roReturnedBy")} {report.reviewer_name}:</b> {report.review_note}</p>}
      {writing && problems && problems.length > 0 && <p className="text-sm" data-testid="ro-missing">{t("roMissingBefore")} <button type="button" className="text-primary underline underline-offset-4" onClick={() => setFilter("problems")}>{t("roMissingN").replace("{n}", String(new Set(problems.map((p) => p.item_id ?? p.plan_row_id)).size))}</button></p>}
      {canReview && stale.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-warning bg-warning/15 p-3 text-sm" data-testid="ro-stale"><span>{t("roStale").replace("{n}", String(stale.length))}</span><Button size="sm" variant="outline" disabled={busy} onClick={() => void (async () => { for (const i of stale) if (!(await run(() => supabase.rpc("ro_rebase_item", { p_item: i.id })))) break; })()}>{t("roRebase")}</Button></div>}
      <dl className="grid gap-3 sm:grid-cols-4">
        {([[t("totalRisks"), items.length], ["OC", count("OC")], ["PT", count("PT")], [t("roUndeclared"), count(null)]] as const).map(([k, v]) => <div key={k} className="rounded border bg-card p-4"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="font-display text-3xl">{v}</dd></div>)}
      </dl>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2"><h2 className="mr-auto text-xl">{t("navRisks")}</h2>{filters.map(([k, label]) => <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)}>{label}</Button>)}</div>
        <div className="overflow-x-auto rounded border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-muted-foreground"><tr>{[t("code"), t("risk"), t("inherent"), t("residual"), t("roDeclaration"), t("roReviewWord")].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}<th /></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">{t("none")}</td></tr>}
              {rows.map((i) => <Row key={i.id} item={i} refData={ref} wide={report.whole_unit} problems={writing || canReview ? of(i.id) : []} review={canReview} known={knownAlerts(i)} action={t(mode(i) === "write" ? (i.declaration ? "edit" : "roDeclare") : mode(i) === "review" ? "review" : "roSee")} onOpen={() => setOpen(i.id)} />)}
            </tbody>
          </table>
        </div>
      </section>
      {plans.length > 0 && <section className="space-y-3"><h2 className="text-xl">{t("roPlans")}</h2><p className="text-sm text-muted-foreground">{t("roPlansHint")}</p>
        <ul className="divide-y rounded border bg-card">{plans.map((p) => <PlanFollowUp key={p.id} row={p} canEdit={writing || canReview} problems={ofPlan(p.id)} />)}</ul></section>}
      <details className="rounded border bg-card p-4 text-sm"><summary className="cursor-pointer font-medium">{t("roLog")} ({log.length})</summary>
        <ul className="mt-2 divide-y">{log.map((l) => { const it = items.find((i) => i.id === l.item_id); return <li key={l.id} className="py-1.5"><span className="text-muted-foreground">{new Date(l.created_at).toLocaleString()} · {l.actor_name}</span> · {t(`roL_${l.action}` as TKey) ?? l.action}{it ? ` · R${order(it)}` : ""}{l.note ? ` — ${l.note.slice(0, 300)}` : ""}</li>; })}</ul></details>
      {current && <ItemEditor key={current.id} item={current} refData={ref} me={me} mode={mode(current)} problems={of(current.id)} onClose={() => setOpen(null)} />}
    </div>
  );
}
