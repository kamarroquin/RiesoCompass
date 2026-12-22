import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ReportStatus } from "@/components/ro/ReportStatus";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n, type TKey } from "@/lib/i18n";
import { meQuery, roPeriodsQuery, roReportsQuery } from "@/lib/queries";
import { lastPeriod, periodLabel, REPORT_STATUSES, roError } from "@/lib/ro-report";

type Search = { period?: string | undefined; status?: string | undefined };
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

export const Route = createFileRoute("/_authenticated/reportes/")({
  head: () => ({ meta: [{ title: "Reporte mensual — PRISMA Risk CHN" }, { name: "description", content: "Reporte mensual de eventos de riesgo operativo." }] }),
  validateSearch: (s: Record<string, unknown>): Search => ({ period: str(s["period"]), status: str(s["status"]) }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(roReportsQuery), context.queryClient.ensureQueryData(roPeriodsQuery)]),
  component: Reports,
});

function Reports() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: reports } = useSuspenseQuery(roReportsQuery);
  const { data: periods } = useSuspenseQuery(roPeriodsQuery);
  const last = lastPeriod();
  const [period, setPeriod] = useState(last);
  const [busy, setBusy] = useState(false);
  const state = periods.find((p) => p.period === period);
  const mine = reports.find((r) => r.user_id === me.id && r.period === period);
  const rows = reports.filter((r) => (!search.period || r.period === search.period) && (!search.status || r.status === search.status));
  const setFilter = (patch: Search) => navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });

  async function start() {
    setBusy(true);
    const { data, error } = await supabase.rpc("ro_start", { p_period: period });
    setBusy(false);
    if (error) { toast.error(roError(error.message, t)); return; }
    await qc.invalidateQueries({ queryKey: ["ro"] });
    void navigate({ to: "/reportes/mensual/$reportId", params: { reportId: data } });
  }
  async function toggle() {
    const { error } = await supabase.rpc("ro_set_period", { p_period: period, p_open: !state?.open });
    if (error) toast.error(roError(error.message, t));
    await qc.invalidateQueries({ queryKey: ["ro", "periods"] });
  }
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl">{t("roNav")}</h1><p className="mt-1 max-w-3xl text-sm text-muted-foreground">{t("roIntro")}</p></div>
      <section className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded border bg-card p-4" data-testid="ro-start">
        <div className="space-y-1.5"><Label htmlFor="ro-period">{t("roPeriod")}</Label><Input id="ro-period" type="month" className="w-44" max={last.slice(0, 7)} value={period.slice(0, 7)} onChange={(e) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) setPeriod(`${e.target.value}-01`); }} /></div>
        <div className="min-w-56 flex-1 text-sm">
          <p><b>{t("roReception")}:</b> <span data-testid="ro-reception">{t(state?.open ? "roOpen" : "roClosed")}</span></p>
          <p className="text-xs text-muted-foreground">{state ? `${state.changed_by_name ?? "—"} · ${new Date(state.changed_at).toLocaleString()}` : t("roNeverOpened")}</p>
        </div>
        {me.isStaff && <Button variant="outline" onClick={() => void toggle()}>{t(state?.open ? "roCloseReception" : "roOpenReception")}</Button>}
        {period > last ? <p className="text-sm">{t("roX_period")}</p> : mine
          ? <div className="flex flex-wrap items-center gap-3"><ReportStatus status={mine.status} late={mine.late} /><Button asChild><Link to="/reportes/mensual/$reportId" params={{ reportId: mine.id }}>{t(mine.status === "draft" || mine.status === "returned" ? "roContinue" : "roSee")}</Link></Button></div>
          : <Button disabled={busy} variant={me.isStaff ? "outline" : "default"} onClick={() => void start()}>{t("roStart")}</Button>}
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="mr-auto text-xl">{t(me.isStaff ? "roAll" : "roMine")}</h2>
          <select aria-label={t("roPeriod")} className="h-9 rounded border bg-card px-2 text-sm" value={search.period ?? ""} onChange={(e) => void setFilter({ period: e.target.value || undefined })}><option value="">{t("roPeriod")}: {t("allTypes")}</option>{[...new Set(reports.map((r) => r.period))].map((p) => <option key={p} value={p}>{periodLabel(p, lang)}</option>)}</select>
          <select aria-label={t("status")} className="h-9 rounded border bg-card px-2 text-sm" value={search.status ?? ""} onChange={(e) => void setFilter({ status: e.target.value || undefined })}><option value="">{t("status")}: {t("allTypes")}</option>{REPORT_STATUSES.map((s) => <option key={s} value={s}>{t(`roS_${s}` as TKey)}</option>)}</select>
        </div>
        <div className="overflow-x-auto rounded border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-muted-foreground"><tr>{[t("roPeriod"), t("responsible"), `${t("unit")} / ${t("area")}`, t("status"), "OC", "PT", t("roSentOn"), t("roReviewer")].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}<th /></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">{t("none")}</td></tr>}
              {rows.map((r) => {
                const open = r.user_id === me.id || r.status !== "draft";
                const n = (d: string) => (open ? r.ro_items.filter((i) => i.declaration === d).length : "—");
                return (
                  <tr key={r.id} className="border-t" data-testid="ro-row">
                    <td className="whitespace-nowrap px-3 py-2">{periodLabel(r.period, lang)}</td><td className="px-3 py-2">{r.user_name}</td><td className="px-3 py-2">{[r.unit_name, r.whole_unit ? t("roWholeUnit") : r.area_name].filter(Boolean).join(" / ")}</td>
                    <td className="px-3 py-2"><ReportStatus status={r.status} late={r.late} /></td><td className="px-3 py-2">{n("OC")}</td><td className="px-3 py-2">{n("PT")}</td>
                    <td className="whitespace-nowrap px-3 py-2">{r.submitted_at ? new Date(r.submitted_at).toLocaleString() : "—"}</td><td className="px-3 py-2">{r.reviewer_name ?? "—"}</td>
                    <td className="px-3 py-2 text-right">{open && <Button asChild size="sm" variant="outline"><Link to="/reportes/mensual/$reportId" params={{ reportId: r.id }}>{t("open")}</Link></Button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
