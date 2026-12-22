import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PendingEvidence } from "@/components/evidence/Evidence";
import { planStatusKey } from "@/components/plans/PlanParts";
import { useI18n } from "@/lib/i18n";
import { problemText } from "@/lib/ro-report";
import { SaveLabel } from "./ItemEditor";
import { useAutosave } from "./useAutosave";

const base = (v: Json) => { const o = v && typeof v === "object" && !Array.isArray(v) ? v : {}; const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : ""); return { description: s("description"), due: s("due_date"), status: s("status"), responsible: s("responsible") }; };

/** The month's progress of one open plan, whichever and however many of the report's risks it serves. Official only at closing. */
export function PlanFollowUp({ row, canEdit, problems }: { row: Tables<"ro_report_plans">; canEdit: boolean; problems: string[] }) {
  const { t } = useI18n();
  const b = base(row.base);
  const { data: d, change, flush, state, error } = useAutosave({ status: row.status, note: row.note ?? "" }, row.rev, async (x, rev) => {
    const { data: next, error: e } = await supabase.rpc("ro_save_plan", { p_id: row.id, p_rev: rev, p_status: x.status, p_note: x.note });
    if (e) throw new Error(e.message);
    return next;
  });
  return (
    <li className="space-y-3 p-4" data-testid="ro-plan">
      <div><p className="font-medium">{b.description}</p><p className="text-xs text-muted-foreground">{t("responsible")}: {b.responsible || "—"} · {t("dueDate")}: {b.due} · {t("roPreviously")}: {b.status ? t(planStatusKey(b.status)) : "—"}</p></div>
      <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <div className="space-y-1.5"><Label htmlFor={`rp-s-${row.id}`}>{t("status")}</Label>
          <select id={`rp-s-${row.id}`} className="h-9 w-full rounded border bg-card px-2 text-sm" disabled={!canEdit} value={d.status} onChange={(e) => change({ ...d, status: e.target.value })}>{["pendiente", "en_curso", "completado"].map((s) => <option key={s} value={s}>{t(planStatusKey(s))}</option>)}</select></div>
        <div className="space-y-1.5"><Label htmlFor={`rp-n-${row.id}`}>{t("roPlanNote")}</Label><Textarea id={`rp-n-${row.id}`} rows={2} maxLength={1500} disabled={!canEdit} value={d.note} onChange={(e) => change({ ...d, note: e.target.value })} onBlur={() => void flush()} /></div>
      </div>
      {canEdit && problems.filter((p) => !(p === "plan_note" && d.note.trim())).map((p) => <p key={p} className="text-sm">{problemText(p, t)}</p>)}
      <PendingEvidence target={{ kind: "ro_plan", id: row.id, purpose: "report" }} title={t("evForUpdate")} canAttach={canEdit} />
      <SaveLabel state={state} error={error} />
    </li>
  );
}
