import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useI18n, type TKey } from "@/lib/i18n";
import { evidenceError } from "@/lib/evidence";
import { controlMovementsQuery, meQuery } from "@/lib/queries";
import { EvidencePanel, MovementEvidence, PendingEvidence, useUploading } from "./Evidence";

const RESULTS = ["cumplido", "parcial", "no_cumplido"] as const;

/**
 * A control's documents and what has happened to it: changes, executions and effectiveness reviews, each with its own files.
 * Recording an execution never changes the control's rating.
 */
export function ControlMovements({ controlId }: { controlId: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const uploading = useUploading();
  const { data: me } = useQuery(meQuery);
  const { data } = useQuery(controlMovementsQuery(controlId));
  const [form, setForm] = useState<"execution" | "review" | null>(null);
  const [f, setF] = useState({ date: "", note: "", result: "" });
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!form) return;
    if (!f.date || !f.note.trim()) { toast.error(t("mvFieldsRequired")); return; }
    setBusy(true);
    const { error } = await supabase.rpc("add_control_movement", { p_control: controlId, p_kind: form, p_date: f.date, p_note: f.note.trim().slice(0, 1000), ...(f.result ? { p_result: f.result } : {}) });
    setBusy(false);
    if (error) { toast.error(error.message === "invalid date" ? t("mvFutureDate") : evidenceError(error.message, t)); return; }
    toast.success(t("saved"));
    setForm(null);
    setF({ date: "", note: "", result: "" });
    await qc.invalidateQueries({ queryKey: ["evidence"] });
  }
  return (
    <div className="space-y-4 border-t pt-4" data-testid="control-movements">
      <section className="space-y-2">
        <h3 className="text-base">{t("evidences")}</h3>
        <p className="text-xs text-muted-foreground">{t("evControlHint")}</p>
        <EvidencePanel kind="control" id={controlId} />
      </section>
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base">{t("mvTitle")}</h3>
          <span className="flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setForm(form === "execution" ? null : "execution")}>{t("mvAddExecution")}</Button>
            {me?.isStaff && <Button type="button" size="sm" variant="outline" onClick={() => setForm(form === "review" ? null : "review")}>{t("mvAddReview")}</Button>}
          </span>
        </div>
        {form && (
          <div className="space-y-3 rounded border bg-muted/40 p-3" data-testid="movement-form">
            <p className="text-sm font-medium">{t(form === "execution" ? "mvAddExecution" : "mvAddReview")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="mv-date">{t("mvDate")}</Label><Input id="mv-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="mv-result">{t("mvResult")}</Label>
                <select id="mv-result" className="h-9 w-full rounded border bg-card px-2 text-sm" value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })}>
                  <option value="">{t("choose")}</option>{RESULTS.map((r) => <option key={r} value={r}>{t(`mv_${r}`)}</option>)}
                </select></div>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="mv-note">{t("mvNote")}</Label><Textarea id="mv-note" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
            </div>
            <PendingEvidence key={form} target={{ kind: "control", id: controlId, purpose: form }} movement="control_execution" title={t("evForMovement")} />
            <Button type="button" size="sm" disabled={busy || uploading} onClick={() => void save()}>{t("saveWord")}</Button>
          </div>
        )}
        {(data ?? []).length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}
        <ul className="divide-y text-sm">
          {(data ?? []).map((m) => (
            <li key={m.id} className="py-2" data-testid="control-movement" data-kind={m.kind}>
              <p><span className="font-medium">{t(`mv_${m.kind}` as TKey)}</span> · {m.occurred_on}{m.result ? ` · ${t(`mv_${m.result}` as TKey)}` : ""}</p>
              <p className="text-xs text-muted-foreground">{new Date(m.created_at).toLocaleString()} · {m.actor_name ?? "—"}</p>
              {m.note && <p>{m.note}</p>}
              <MovementEvidence kind="control" id={controlId} match={(x) => x.control_movement_id === m.id} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
