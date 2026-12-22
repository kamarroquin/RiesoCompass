import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EvidenceButton, MovementEvidence, PendingEvidence, useUploading } from "@/components/evidence/Evidence";
import { evidenceError } from "@/lib/evidence";
import { risksQuery } from "@/lib/queries";
import { useI18n, type TKey } from "@/lib/i18n";
import { PLAN_STATUSES, canFinishPlan, cleanStages, isClosed, isOverdue, stageState, type StageDraft } from "@/lib/plans";

export type Plan = Tables<"action_plans"> & { action_plan_updates: Tables<"action_plan_updates">[]; action_plan_steps: Tables<"action_plan_steps">[]; ro_plan_links?: Array<{ risk_id: string; risks: { id: string; code: number | null } | null }> };
type Me = { id: string; isStaff: boolean };
const sel = "h-9 w-full rounded border bg-card px-2 text-sm";

export const planStatusKey = (status: string) => `plan_${status}` as TKey;

/** Admins can always update a plan; the responsible person can until it is completed or cancelled. */
export const canUpdatePlan = (plan: Plan, me: Me) => me.isStaff || (plan.responsible_id === me.id && !isClosed(plan));

export function PlanBadges({ plan }: { plan: Plan }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <span className="rounded border px-2 py-0.5 text-xs">{t(planStatusKey(plan.status))}</span>
      {isOverdue(plan) && <span data-testid="overdue-badge" className="rounded bg-destructive px-2 py-0.5 text-xs text-primary-foreground">{t("overdue")}</span>}
    </span>
  );
}

const EMPTY_STAGE: StageDraft = { description: "", responsible: "", due: "" };

/** The rows where the stages of a plan are typed: activity, named responsible and due date. */
export function StageRows({ rows, onChange, idPrefix }: { rows: StageDraft[]; onChange: (rows: StageDraft[]) => void; idPrefix: string }) {
  const { t } = useI18n();
  const set = (i: number, patch: Partial<StageDraft>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2" data-testid="stage-rows">
      {rows.map((r, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto] sm:items-center">
          <Input aria-label={`${t("stageDesc")} ${i + 1}`} id={`${idPrefix}-desc-${i}`} placeholder={t("stageDesc")} value={r.description} onChange={(e) => set(i, { description: e.target.value })} />
          <Input aria-label={`${t("responsible")} ${i + 1}`} placeholder={t("responsible")} value={r.responsible} onChange={(e) => set(i, { responsible: e.target.value })} />
          <Input aria-label={`${t("dueDate")} ${i + 1}`} type="date" value={r.due} onChange={(e) => set(i, { due: e.target.value })} />
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(rows.filter((_, k) => k !== i))}>{t("removeWord")}</Button>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" onClick={() => onChange([...rows, EMPTY_STAGE])}>{t("addStage")}</Button>
    </div>
  );
}

/** A plan's stages: the responsible person (or Risk) marks one fulfilled; only Risk verifies it or sends it back. */
function Stages({ plan, me }: { plan: Plan; me: Me }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<StageDraft[]>([]);
  const uploading = useUploading();
  const steps = [...plan.action_plan_steps].sort((a, b) => a.position - b.position);
  const open = !isClosed(plan);
  const canWork = open && (me.isStaff || plan.responsible_id === me.id);

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    const { error } = await p;
    setBusy(false);
    if (error) { toast.error(evidenceError(error.message, t)); return false; }
    toast.success(t("planSaved"));
    await qc.invalidateQueries();
    return true;
  }
  async function reject(id: string) {
    const note = prompt(t("stageRejectNote"))?.trim();
    if (note) await run(supabase.rpc("set_plan_step", { p_step: id, p_action: "reject", p_note: note.slice(0, 1000) }));
  }
  async function add() {
    const rows = cleanStages(adding);
    if (!rows || rows.length === 0) { toast.error(t("stageFieldsRequired")); return; }
    if (await run(supabase.rpc("add_plan_steps", { p_plan: plan.id, p_steps: rows }))) setAdding([]);
  }

  return (
    <div data-testid="plan-stages">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("stages")}</p>
      {steps.length === 0 && <p className="mt-1 text-muted-foreground">{t("none")}</p>}
      <ul className="mt-1 divide-y">
        {steps.map((s) => {
          const state = stageState(s);
          return (
            <li key={s.id} data-testid="plan-stage" className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-2">
              <div className="min-w-0">
                <p>{s.position}. {s.description}</p>
                <p className="text-xs text-muted-foreground">{t("responsible")}: {s.responsible_name} · {t("dueDate")}: {s.due_date}
                  {s.done_by_name ? ` · ${t("stage_waiting").split(",")[0]}: ${s.done_by_name}` : ""}{s.verified_by_name ? ` · ${t("stage_verified")}: ${s.verified_by_name}` : ""}</p>
                {s.done_note && <p className="text-xs text-muted-foreground">{s.done_note}</p>}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <span data-testid="stage-state" className={`rounded border px-2 py-0.5 text-xs ${state === "waiting" ? "border-warning bg-warning/25" : ""}`}>{t(`stage_${state}`)}</span>
                {canWork && state === "pending" && <Button size="sm" variant="outline" disabled={busy || uploading} onClick={() => run(supabase.rpc("set_plan_step", { p_step: s.id, p_action: "done" }))}>{t("stageDone")}</Button>}
                {open && me.isStaff && state === "waiting" && <>
                  <Button size="sm" disabled={busy} onClick={() => run(supabase.rpc("set_plan_step", { p_step: s.id, p_action: "verify" }))}>{t("stageVerify")}</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => reject(s.id)}>{t("stageReject")}</Button>
                </>}
              </div>
              {canWork && state === "pending" && <div className="col-span-2"><PendingEvidence target={{ kind: "plan", id: plan.id, purpose: "step", step: s.id }} movement="plan_step" title={t("evForStage")} /></div>}
              <div className="col-span-2"><MovementEvidence kind="plan" id={plan.id} match={(x) => x.plan_step_id === s.id} /></div>
            </li>
          );
        })}
      </ul>
      {canWork && (
        <div className="mt-2 space-y-2">
          <StageRows rows={adding} onChange={setAdding} idPrefix={`add-${plan.id}`} />
          {adding.length > 0 && <Button size="sm" disabled={busy} onClick={add}>{t("saveWord")}</Button>}
        </div>
      )}
    </div>
  );
}

/** The other risks a plan serves: one plan, one history. Only Risk staff change them. */
function PlanRisks({ plan, me }: { plan: Plan; me: Me }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: risks } = useQuery({ ...risksQuery, enabled: me.isStaff });
  const ids = (plan.ro_plan_links ?? []).map((l) => l.risk_id);
  const canEdit = me.isStaff && !isClosed(plan);
  if (ids.length === 0 && !canEdit) return null;
  async function set(next: string[]) {
    const { error } = await supabase.rpc("set_plan_risks", { p_plan: plan.id, p_risks: next });
    if (error) toast.error(evidenceError(error.message, t));
    await qc.invalidateQueries();
  }
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="plan-risks">
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("planOtherRisks")}</span>
      {(plan.ro_plan_links ?? []).map((l) => (
        <span key={l.risk_id} className="inline-flex items-center rounded border px-2 py-0.5 text-xs">{l.risks ? `R${l.risks.code}` : "R—"}
          {canEdit && <button type="button" className="ml-1.5 px-1" aria-label={`${t("removeWord")} R${l.risks?.code ?? ""}`} onClick={() => void set(ids.filter((x) => x !== l.risk_id))}>×</button>}</span>
      ))}
      {canEdit && (
        <select className="h-8 max-w-64 rounded border bg-card px-2 text-xs" aria-label={t("planAddRisk")} value="" onChange={(e) => { if (e.target.value) void set([...ids, e.target.value]); }}>
          <option value="">{t("planAddRisk")}</option>
          {(risks ?? []).filter((r) => r.id !== plan.risk_id && !ids.includes(r.id)).map((r) => <option key={r.id} value={r.id}>R{r.code} · {r.risk.slice(0, 80)}</option>)}
        </select>
      )}
    </div>
  );
}

/** A plan's update form (for those who may change it) and its log. Changes go only through update_action_plan. */
export function PlanDetail({ plan, me }: { plan: Plan; me: Me }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [status, setStatus] = useState(plan.status);
  const [note, setNote] = useState("");
  const [due, setDue] = useState(plan.due_date);
  const uploading = useUploading();
  const [busy, setBusy] = useState(false);
  const log = [...plan.action_plan_updates].sort((a, b) => b.created_at.localeCompare(a.created_at));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) { toast.error(t("planNoteRequired")); return; }
    setBusy(true);
    const { error } = await supabase.rpc("update_action_plan", {
      p_plan: plan.id, p_status: status, p_note: note.trim().slice(0, 2000),
      ...(me.isStaff && due && due !== plan.due_date ? { p_due: due } : {}),
    });
    setBusy(false);
    if (error) { toast.error(evidenceError(error.message, t)); return; }
    setNote("");
    toast.success(t("planSaved"));
    await qc.invalidateQueries();
  }

  return (
    <div className="space-y-3 text-sm" data-testid="plan-detail">
      <EvidenceButton kind="plan" id={plan.id} name={t("planWord")} size="sm" canAttach={canUpdatePlan(plan, me)} />
      <PlanRisks plan={plan} me={me} />
      {canUpdatePlan(plan, me) && (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`plan-status-${plan.id}`}>{t("status")}</Label>
            <select id={`plan-status-${plan.id}`} className={sel} value={status} onChange={(e) => setStatus(e.target.value)}>
              {/* Only Risk finishes a plan, and only once every stage is verified (the database refuses it otherwise). */}
              {PLAN_STATUSES.filter((s) => s !== "completado" || plan.status === "completado" || canFinishPlan(me.isStaff, plan.action_plan_steps)).map((s) => <option key={s} value={s}>{t(planStatusKey(s))}</option>)}
            </select>
            {!canFinishPlan(me.isStaff, plan.action_plan_steps) && plan.status !== "completado" && <p className="text-xs text-muted-foreground" data-testid="finish-note">{t("onlyRiskFinishes")}</p>}
          </div>
          {me.isStaff && (
            <div className="space-y-1.5">
              <Label htmlFor={`plan-due-${plan.id}`}>{t("newDueDate")}</Label>
              <Input id={`plan-due-${plan.id}`} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </div>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={`plan-note-${plan.id}`}>{t("planNote")}</Label>
            <Textarea id={`plan-note-${plan.id}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="sm:col-span-2"><PendingEvidence target={{ kind: "plan", id: plan.id, purpose: "update" }} movement={status === "completado" ? "plan_close" : "plan_update"} title={t("evForUpdate")} /></div>
          <div className="sm:col-span-2"><Button type="submit" size="sm" disabled={busy || uploading}>{t("update")}</Button></div>
        </form>
      )}
      <Stages plan={plan} me={me} />
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("planLog")}</p>
        <ul className="mt-1 divide-y">
          {log.map((u, i) => (
            <li key={u.id} data-testid="plan-log-entry" className="py-2">
              <p className="text-xs text-muted-foreground">{new Date(u.created_at).toLocaleString()} · {u.changed_by_name ?? "—"}</p>
              <p><span className="font-medium">{t(planStatusKey(u.status))}</span> · {t("dueDate")}: {u.due_date}</p>
              <p>{[i === log.length - 1 ? t("planCreated") : "", u.note ?? ""].filter(Boolean).join(" · ")}</p>
              <MovementEvidence kind="plan" id={plan.id} match={(x) => x.plan_update_id === u.id} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
