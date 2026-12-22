import { createFileRoute, Link, notFound, type ErrorComponentProps } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useChangeLines } from "@/components/risk/RiskHistory";
import { useI18n, type TKey } from "@/lib/i18n";
import { reviewProgress } from "@/lib/flow";
import { matrixUpdateReviewQuery, meQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/reportes/$updateId")({
  head: () => ({ meta: [{ title: "Actualización de matriz — Riesgo Operacional" }, { name: "description", content: "Reporte mensual de un departamento y su revisión por Riesgos." }, { property: "og:title", content: "Actualización de matriz" }, { property: "og:description", content: "Reporte mensual de un departamento y su revisión por Riesgos." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(matrixUpdateReviewQuery(params.updateId));
    if (!data) throw notFound();
  },
  errorComponent: ({ error }: ErrorComponentProps) => <p className="text-destructive">{error instanceof Error ? error.message : "Error"}</p>,
  notFoundComponent: () => <p>404</p>,
  component: UpdateReview,
});

const ERRORS: Record<string, TKey> = { "decide every risk first": "err_decide_first", "report already reviewed": "err_reviewed", "risk is not waiting for review": "err_not_waiting" };

/**
 * The window of a monthly report's alert. Risk staff decide each changed risk (validate or send back) on the risk's page;
 * decisions wait here, so the review can be left and continued, and are applied together with "Aprobar y aplicar".
 * The owner who sent the report sees the same list, read-only, with the applied result.
 */
function UpdateReview() {
  const { updateId } = Route.useParams();
  const { t } = useI18n();
  const qc = useQueryClient();
  const lines = useChangeLines();
  const { data: me } = useSuspenseQuery(meQuery);
  const { data } = useSuspenseQuery(matrixUpdateReviewQuery(updateId));
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const { update, risks, changes, decisions } = data;
  const progress = reviewProgress(risks, decisions);
  // Another analyst attends this report: an analyst only reads it; administrators always can act.
  const taken = me.isStaff && !me.isAdmin && !!update.assigned_to && update.assigned_to !== me.id;
  const canReview = me.isStaff && !update.reviewed_at && !taken;
  const pending = decisions.filter((d) => !d.applied_at && risks.some((r) => r.id === d.risk_id && r.status === "enviado" && !r.archived_at));
  const count = (k: string) => pending.filter((d) => d.decision === k).length;
  const fail = (message: string) => toast.error(message.startsWith("taken by ") ? `${t("takenBy")} ${message.slice(9)}` : ERRORS[message] ? t(ERRORS[message]) : message);

  async function apply() {
    if (!confirm(t("applyConfirm").replace("{v}", String(count("validar"))).replace("{d}", String(count("devolver"))))) return;
    setBusy(true);
    const { error } = await supabase.rpc("apply_matrix_update", { p_update: updateId });
    setBusy(false);
    if (error) { fail(error.message); return; }
    toast.success(t("applyDone").replace("{v}", String(count("validar"))).replace("{d}", String(count("devolver"))));
    await qc.invalidateQueries();
  }
  async function undo(riskId: string) {
    setBusy(true);
    const { error } = await supabase.rpc("decide_matrix_update", { p_update: updateId, p_risk: riskId, p_decision: null as unknown as string });
    setBusy(false);
    if (error) { fail(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["matrix-update"] });
  }

  return (
    <div className="space-y-4">
      <Link to="/alertas" className="text-sm text-primary underline-offset-4 hover:underline">← {t("backToAlerts")}</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl">{t("updateTitle")}</h1>
          <p className="mt-1 text-lg">{[update.unit_name, update.area_name].filter(Boolean).join(" / ")} · {update.period.slice(5, 7)}/{update.period.slice(0, 4)}</p>
          <p className="text-sm text-muted-foreground">{t("sentBy")} {update.submitted_by_name ?? "—"} · {new Date(update.created_at).toLocaleString()}{update.note ? ` · ${update.note}` : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border px-2 py-1 text-sm" data-testid="update-status">
            {update.reviewed_at ? `${t("updateReviewed")} ${update.reviewed_by_name ?? "—"} · ${new Date(update.reviewed_at).toLocaleString()}`
              : update.assigned_to ? `${t("updateInReview")} ${update.assigned_name ?? "—"}` : t("updatePending")}
          </span>
          <Button asChild size="sm" variant="outline"><Link to="/riesgos" search={{ update: update.id }}>{t("viewInMatrix")}</Link></Button>
        </div>
      </div>
      {taken && <p className="rounded border border-warning bg-warning/15 p-3 text-sm">{t("takenByOther")}</p>}
      {canReview && risks.length > 0 && <p className="text-sm text-muted-foreground">{t("reviewHint")}</p>}
      {update.risk_ids.length === 0 ? <p className="rounded border bg-card p-4 text-sm" data-testid="update-empty">{t("updateNone")}</p> : (
        <div className="overflow-x-auto rounded border bg-card">
          <table className="w-full text-sm" data-testid="update-risks">
            <thead className="bg-muted text-left text-muted-foreground">
              <tr>{[t("code"), t("risk"), t("ownerChange"), t("status"), t("decisionWord")].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}<th /></tr>
            </thead>
            <tbody>
              {risks.map((r) => {
                const change = changes.find((c) => c.risk_id === r.id);
                const d = decisions.find((x) => x.risk_id === r.id);
                const waiting = r.status === "enviado" && !r.archived_at;
                return (
                  <tr key={r.id} data-testid="update-risk" className="border-t align-top">
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">R{r.code}{r.external_code && <span className="block text-xs">{r.external_code}</span>}</td>
                    <td className="max-w-xs px-3 py-2"><Link to="/riesgos/$riskId" params={{ riskId: r.id }} search={{ update: update.id }} className="font-medium text-primary underline-offset-4 hover:underline">{r.risk || "—"}</Link></td>
                    <td className="max-w-md px-3 py-2">
                      {change ? <><p>{change.reason}</p><ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">{lines(change.details).map((l, k) => <li key={k} className="break-words">{l}</li>)}</ul></> : "—"}
                    </td>
                    <td className="px-3 py-2">{t(`status_${r.status}`)}{r.assigned_name && <span className="mt-1 block text-xs text-muted-foreground">{t("attendedBy")} {r.assigned_name}</span>}</td>
                    <td className="max-w-xs px-3 py-2" data-testid="update-decision">
                      {d ? <><span className="font-medium">{t(`decision_${d.decision}` as TKey)}</span> <span className="text-xs text-muted-foreground">({d.applied_at ? t("decisionApplied") : t("decisionPending")})</span>
                        {d.note && <span className="mt-1 block text-xs text-muted-foreground">{d.note}</span>}
                        {me.isStaff && <span className="mt-1 block text-xs text-muted-foreground">{d.decided_by_name ?? ""}</span>}</>
                        : waiting ? <span className="text-muted-foreground">{t("noDecision")}</span> : <span className="text-xs text-muted-foreground">{t("attendedElsewhere")}</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      {canReview && waiting && (
                        <span className="flex justify-end gap-2">
                          <Button asChild size="sm" variant={d ? "outline" : "default"}><Link to="/riesgos/$riskId" params={{ riskId: r.id }} search={{ update: update.id }}>{t("reviewRisk")}</Link></Button>
                          {d && !d.applied_at && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void undo(r.id)}>{t("removeDecision")}</Button>}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {canReview && (
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={busy || !progress.ready} onClick={() => void apply()}>{progress.total > 0 ? t("applyReview") : t("markReviewed")}</Button>
          {progress.total > 0 && <span className="text-sm text-muted-foreground" data-testid="review-progress">{t("reviewProgress").replace("{n}", String(progress.decided)).replace("{total}", String(progress.total))}</span>}
        </div>
      )}
    </div>
  );
}
