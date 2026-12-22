import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useI18n, type TKey } from "@/lib/i18n";
import { notificationsQuery, refQuery } from "@/lib/queries";
import { areaUnit } from "@/lib/catalogs";
import { ALERT_KINDS, alertKind, matchesAlert, matchesStatus, matchesType, matchesUnit, type AlertFilter, type AlertKind } from "@/lib/alerts";

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const sel = "h-9 max-w-64 rounded border bg-card px-2 text-sm";
const KIND_LABEL: Record<AlertKind, TKey> = { event: "alertEvent", submitted: "alertSubmitted", assigned: "alertAssigned", action_plan: "alertPlan", matrix_update: "alertMatrixUpdate", ro_report: "roNav", change: "alertChange" };
const PAGE = 100;

export const Route = createFileRoute("/_authenticated/alertas")({
  head: () => ({ meta: [{ title: "Alertas — PRISMA Risk CHN" }, { name: "description", content: "Eventos y cambios en tus riesgos." }, { property: "og:title", content: "Alertas" }, { property: "og:description", content: "Eventos y cambios en tus riesgos." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  validateSearch: (s: Record<string, unknown>): AlertFilter => ({ status: str(s["status"]), type: str(s["type"]), unit: str(s["unit"]) }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(notificationsQuery), context.queryClient.ensureQueryData(refQuery)]),
  component: Alerts,
});

function Alerts() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(notificationsQuery);
  const { data: ref } = useSuspenseQuery(refQuery);
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const setFilter = (patch: AlertFilter) => { setLimit(PAGE); void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true }); };

  // An alert belongs to the management unit of its risk, or of the department of its event.
  const all = data.map((n) => ({ ...n, unit: n.risks?.management_unit_id ?? n.matrix_updates?.management_unit_id ?? areaUnit(ref, n.events?.area_id) }));
  const shown = all.filter((a) => matchesAlert(a, search));
  // Each option shows how many alerts it would list with the other two filters as they are.
  const byStatus = (s: string | undefined) => all.filter((a) => matchesStatus(a, s) && matchesType(a, search.type) && matchesUnit(a, search.unit)).length;
  const byType = (k: string | undefined) => all.filter((a) => matchesStatus(a, search.status) && matchesType(a, k) && matchesUnit(a, search.unit)).length;
  const byUnit = (u: string | undefined) => all.filter((a) => matchesStatus(a, search.status) && matchesType(a, search.type) && matchesUnit(a, u)).length;
  const toRead = shown.filter((a) => !a.read && !a.archived_at);
  const toArchive = shown.filter((a) => !a.archived_at);

  /** Changes only the user's own alerts (the database allows nothing else); never the risk or the event. */
  async function update(ids: string[], patch: { read?: boolean; archived_at?: string | null }) {
    setBusy(true);
    try {
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await supabase.from("notifications").update(patch).in("id", ids.slice(i, i + 100));
        if (error) throw new Error(error.message);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      await qc.invalidateQueries({ queryKey: notificationsQuery.queryKey });
      setBusy(false);
    }
  }
  const ask = (key: TKey, n: number) => confirm(t(key).replace("{n}", String(n)));
  const count = (n: number) => ` (${n})`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl">{t("navAlerts")}</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy || toRead.length === 0} onClick={() => ask("confirmMarkRead", toRead.length) && update(toRead.map((a) => a.id), { read: true })}>{t("markAllRead")}{count(toRead.length)}</Button>
          <Button variant="outline" disabled={busy || toArchive.length === 0} onClick={() => ask("confirmArchive", toArchive.length) && update(toArchive.map((a) => a.id), { archived_at: new Date().toISOString() })}>{t("archive")}{count(toArchive.length)}</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={t("status")} className={sel} value={search.status ?? ""} onChange={(e) => setFilter({ status: e.target.value || undefined })}>
          <option value="">{t("filterActive")}{count(byStatus(undefined))}</option>
          <option value="unread">{t("filterUnread")}{count(byStatus("unread"))}</option>
          <option value="read">{t("filterRead")}{count(byStatus("read"))}</option>
          <option value="archived">{t("filterArchived")}{count(byStatus("archived"))}</option>
        </select>
        <select aria-label={t("alertType")} className={sel} value={search.type ?? ""} onChange={(e) => setFilter({ type: e.target.value || undefined })}>
          <option value="">{t("alertType")}: {t("allTypes")}{count(byType(undefined))}</option>
          {ALERT_KINDS.map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}{count(byType(k))}</option>)}
        </select>
        <select aria-label={t("unit")} className={sel} value={search.unit ?? ""} onChange={(e) => setFilter({ unit: e.target.value || undefined })}>
          <option value="">{t("unit")}: {t("all")}{count(byUnit(undefined))}</option>
          {ref.units.map((u) => <option key={u.id} value={u.id}>{u.name}{count(byUnit(u.id))}</option>)}
          <option value="none">{t("noUnit")}{count(byUnit("none"))}</option>
        </select>
        <span className="text-sm text-muted-foreground" data-testid="alerts-count">{t("showing")} {Math.min(limit, shown.length)} / {shown.length} {t("alertsWord")}</span>
      </div>
      {shown.length === 0 && <p className="text-muted-foreground">{t("none")}</p>}
      <ul className="divide-y rounded border bg-card" data-testid="alerts-list">
        {shown.slice(0, limit).map((n) => (
          <li key={n.id} data-testid="alert-row" className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 ${n.read || n.archived_at ? "opacity-60" : ""}`}>
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t(KIND_LABEL[alertKind(n.kind)])} · {new Date(n.created_at).toLocaleString()}{n.taken_by_name ? ` · ${t("takenBy")} ${n.taken_by_name}` : ""}{n.archived_at ? ` · ${t("archived")}` : ""}</p>
              <p className="truncate">{n.message}</p>
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-2">
              {/* A plan's responsible person may not see the risk, so plan alerts open the plans list. */}
              {n.risk_id && n.kind === "action_plan" && <Button asChild size="sm" variant="outline"><Link to="/planes" search={{ risk: n.risk_id }}>{t("open")}</Link></Button>}
              {n.risk_id && n.kind !== "action_plan" && <Button asChild size="sm" variant="outline"><Link to="/riesgos/$riskId" params={{ riskId: n.risk_id }}>{t("open")}</Link></Button>}
              {n.matrix_update_id && <Button asChild size="sm" variant="outline"><Link to="/reportes/$updateId" params={{ updateId: n.matrix_update_id }}>{t("open")}</Link></Button>}
              {n.ro_report_id && <Button asChild size="sm" variant="outline"><Link to="/reportes/mensual/$reportId" params={{ reportId: n.ro_report_id }}>{t("open")}</Link></Button>}
              {!n.risk_id && n.event_id && <Button asChild size="sm" variant="outline"><Link to="/eventos" search={{ focus: n.event_id }}>{t("open")}</Link></Button>}
              {!n.read && !n.archived_at && <Button size="sm" variant="ghost" disabled={busy} onClick={() => update([n.id], { read: true })}>{t("markRead")}</Button>}
              {n.archived_at
                ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => update([n.id], { archived_at: null })}>{t("restore")}</Button>
                : <Button size="sm" variant="ghost" disabled={busy} onClick={() => update([n.id], { archived_at: new Date().toISOString() })}>{t("archive")}</Button>}
            </div>
          </li>
        ))}
      </ul>
      {shown.length > limit && <Button variant="outline" onClick={() => setLimit(limit + PAGE)}>{t("showMore")} ({shown.length - limit})</Button>}
    </div>
  );
}
