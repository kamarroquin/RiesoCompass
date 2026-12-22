import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LevelBadge } from "./LevelBadge";
import { RiskForm, type StagedChange } from "./RiskForm";
import { useI18n } from "@/lib/i18n";
import { scoreOf } from "@/lib/method";
import { todayLocal } from "@/lib/plans";
import type { RefData } from "@/lib/queries";
import type { Json, Tables } from "@/integrations/supabase/types";

type Risk = Tables<"risks"> & { process_ids: string[]; controls: Array<Tables<"controls"> & { cdc_f_saved?: number | null; cdc_i_saved?: number | null }> };
type Me = { id: string; isStaff: boolean; profile: { area_id: string | null } | null };

/**
 * The owner's "reporte mensual de eventos o de ausencia de eventos": every risk of their department, each of which can be changed
 * with a reason. Nothing is saved until the report is sent; submit_matrix_update then saves every change, leaves the changed risks
 * waiting for Risk and writes one alert for Risk and one for the owner.
 */
export function MonthlyReport({ risks, me, ref, onClose }: { risks: Risk[]; me: Me; ref: RefData; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const mine = risks.filter((r) => !r.archived_at && r.area_id === me.profile?.area_id);
  const [period, setPeriod] = useState(todayLocal().slice(0, 7));
  const [staged, setStaged] = useState<Record<string, StagedChange>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const count = Object.keys(staged).length;
  const current = mine.find((r) => r.id === editing);
  const area = ref.areas.find((a) => a.id === me.profile?.area_id);
  const unit = ref.units.find((u) => u.id === area?.management_unit_id);

  async function send() {
    if (!/^\d{4}-\d{2}$/.test(period)) { toast.error(`${t("monthlyPeriod")}?`); return; }
    if (!confirm(count > 0 ? t("monthlyConfirmN").replace("{n}", String(count)) : t("monthlyConfirm0"))) return;
    setBusy(true);
    const { error } = await supabase.rpc("submit_matrix_update", {
      p_period: `${period}-01`,
      p_changes: Object.entries(staged).map(([risk, c]) => ({ risk, fields: c.fields, controls: c.controls, reason: c.reason })) as unknown as Json,
      ...(note.trim() ? { p_note: note.trim().slice(0, 2000) } : {}),
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(t("monthlySent"));
    await qc.invalidateQueries();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy && (count === 0 || confirm(t("cancel") + "?"))) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto" data-testid="monthly-report">
        <DialogHeader>
          <DialogTitle>{t("monthlyTitle")}</DialogTitle>
          <p className="text-sm text-muted-foreground">{[unit?.name, area?.name].filter(Boolean).join(" / ")}</p>
        </DialogHeader>
        {current ? (
          <div className="space-y-3">
            <p className="rounded border bg-muted p-3 text-sm font-medium">R{current.code} · {current.risk}</p>
            <RiskForm key={current.id} risk={current} me={me} ref={ref}
              stage={{ onStage: (c) => { setStaged({ ...staged, [current.id]: c }); setEditing(null); }, onCancel: () => setEditing(null) }} />
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t("monthlyIntro")}</p>
            <div className="max-w-48 space-y-1.5">
              <Label htmlFor="monthly-period">{t("monthlyPeriod")}</Label>
              <Input id="monthly-period" type="month" max={todayLocal().slice(0, 7)} value={period} onChange={(e) => setPeriod(e.target.value)} />
            </div>
            <div className="overflow-x-auto rounded border">
              <table className="w-full text-sm">
                <thead className="bg-muted text-left text-muted-foreground">
                  <tr>{[t("code"), t("risk"), t("inherent"), t("residual"), t("status")].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}<th /></tr>
                </thead>
                <tbody>
                  {mine.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">{t("none")}</td></tr>}
                  {mine.map((r) => {
                    const { s, scale } = scoreOf(ref, r);
                    const change = staged[r.id];
                    return (
                      <tr key={r.id} data-testid="monthly-row" className={`border-t align-top ${change ? "bg-warning/15" : ""}`}>
                        <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">R{r.code}{r.external_code && <span className="block text-xs">{r.external_code}</span>}</td>
                        <td className="max-w-md px-3 py-2">{r.risk || "—"}
                          {change && <span className="mt-1 block text-xs" data-testid="staged-reason"><span className="font-medium">{t("changeStaged")}:</span> {change.reason}</span>}
                        </td>
                        <td className="px-3 py-2"><LevelBadge scale={scale} level={s.inherentLevel} /></td>
                        <td className="px-3 py-2"><LevelBadge scale={scale} level={s.residualLevel} /></td>
                        <td className="px-3 py-2">{t(`status_${r.status}`)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {change
                            ? <Button size="sm" variant="ghost" onClick={() => setStaged(Object.fromEntries(Object.entries(staged).filter(([id]) => id !== r.id)))}>{t("removeChange")}</Button>
                            : <Button size="sm" variant="outline" onClick={() => setEditing(r.id)}>{t("makeChanges")}</Button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="monthly-note">{t("monthlyNote")}</Label>
              <Textarea id="monthly-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button disabled={busy} onClick={send}>{t("sendReport")}</Button>
              <Button variant="ghost" disabled={busy} onClick={onClose}>{t("cancel")}</Button>
              <span className="text-sm text-muted-foreground" data-testid="monthly-summary">{count > 0 ? `${count} ${t("monthlyChanges")}` : t("monthlyNoChanges")}</span>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
