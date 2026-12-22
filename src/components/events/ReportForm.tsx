import { useState } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PendingEvidence, useUploading } from "@/components/evidence/Evidence";
import { newId } from "@/lib/evidence";
import { useI18n } from "@/lib/i18n";
import { eventDraftsQuery, meQuery, refQuery, risksQuery, type RefData } from "@/lib/queries";
import type { Json, Tables } from "@/integrations/supabase/types";
import { catalogLabels, codeName, eventTypePath, normName, procUnit } from "@/lib/catalogs";
import { EFFECT_KEYS, OCCURRENCES, eventReportError, filledEffects, type EffectKey, type ProcedureChoice } from "@/lib/events";

const sel = "h-9 w-full rounded border bg-card px-2 text-sm";

/** Level-3 event types, limited to the chosen level 1 when there is one. */
export function Level3Select({ id, ref, categoryId, value, onChange }: { id: string; ref: RefData; categoryId: string | null; value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  return (
    <select id={id} className={sel} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t("choose")}</option>
      {ref.eventTypes.filter((x) => x.level === 3 && x.active && (!categoryId || eventTypePath(ref, x.id).categoryId === categoryId)).map((x) => <option key={x.id} value={x.id}>{codeName(x)}</option>)}
    </select>
  );
}

/**
 * The report of an event: whether it already happened, its detail, its affectations (at least one) and the procedure it relates to
 * (the reporter's own, another unit's, or unknown). No risk is needed; only Risk staff may name one.
 */
type Draft = Tables<"event_drafts">;
type FormState = { occurrence: string; description: string; amount: string; date: string; category: string; etype: string; area: string; risk: string };
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown) => (typeof v === "string" ? v : "");
/** What a saved draft holds, read defensively: it is free-form data the reporter typed. */
function readDraft(d: Draft | undefined) {
  const data = obj(d?.data);
  const f = obj(data["f"]);
  const eff = obj(data["effects"]);
  const choice = text(data["choice"]);
  return {
    f: Object.fromEntries(["occurrence", "description", "amount", "date", "category", "etype", "area", "risk"].flatMap((k) => (typeof f[k] === "string" ? [[k, f[k]]] : []))) as Partial<FormState>,
    effects: Object.fromEntries(EFFECT_KEYS.flatMap((k) => (typeof eff[k] === "string" ? [[k, eff[k]]] : []))) as Partial<Record<EffectKey, string>>,
    choice: (choice === "own" || choice === "other" || choice === "unknown" ? choice : "") as ProcedureChoice,
    processId: text(data["processId"]),
    batch: text(data["batch"]),
  };
}

/** The user's reports saved without sending: continue one or delete it. With `riskId`, only those started from that risk. */
export function EventDrafts({ riskId, onOpen }: { riskId?: string; onOpen: (d: Draft) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery(eventDraftsQuery);
  const drafts = (data ?? []).filter((d) => !riskId || d.risk_id === riskId);
  if (drafts.length === 0) return null;
  async function remove(id: string) {
    if (!confirm(t("draftDeleteConfirm"))) return;
    const { error } = await supabase.from("event_drafts").delete().eq("id", id);
    if (error) toast.error(error.message);
    await qc.invalidateQueries({ queryKey: eventDraftsQuery.queryKey });
  }
  return (
    <div className="rounded border bg-card p-3 text-sm" data-testid="event-drafts">
      <p className="font-medium">{t("eventDrafts")}</p>
      <ul className="mt-1 divide-y">
        {drafts.map((d) => (
          <li key={d.id} data-testid="event-draft" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2">
            <div className="min-w-0">
              <p className="truncate">{readDraft(d).f.description?.trim() || t("untitledDraft")}</p>
              <p className="text-xs text-muted-foreground">{new Date(d.updated_at).toLocaleString()}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button size="sm" variant="outline" onClick={() => onOpen(d)}>{t("continueWord")}</Button>
              <Button size="sm" variant="ghost" onClick={() => void remove(d.id)}>{t("delete")}</Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** `riskId`: the report was opened from a risk; Risk staff's report is linked to it. `draft`: a report saved without sending, to continue. */
export function ReportForm({ onDone, riskId, draft }: { onDone: () => void; riskId?: string; draft?: Draft }) {
  const { t, loc } = useI18n();
  const qc = useQueryClient();
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: ref } = useSuspenseQuery(refQuery);
  const { data: risks } = useSuspenseQuery(risksQuery);
  const myArea = me.profile?.area_id ?? "";
  const myUnit = ref.areas.find((a) => a.id === myArea)?.management_unit_id ?? null;
  const saved = readDraft(draft);
  const [f, setF] = useState<FormState>({ occurrence: "", description: "", amount: "", date: "", category: "", etype: "", area: myArea, ...saved.f, risk: riskId ?? saved.f.risk ?? "" });
  const [effects, setEffects] = useState<Partial<Record<EffectKey, string>>>(saved.effects);
  const [choice, setChoice] = useState<ProcedureChoice>(saved.choice);
  const [processId, setProcessId] = useState(saved.processId);
  const [procQ, setProcQ] = useState("");
  const [busy, setBusy] = useState(false);
  // The files wait under this id until the report is sent; a saved draft keeps it.
  const [batch] = useState(() => saved.batch || newId());
  const uploading = useUploading();
  const labels = catalogLabels(ref, t("noUnit"));

  // The reporter's own procedures: those of their department, and those of their management unit that have no department.
  const isOwn = (p: RefData["processes"][number]) => !!myArea && (p.area_id ? p.area_id === myArea : !!myUnit && procUnit(ref, p) === myUnit);
  const procLabel = (p: RefData["processes"][number]) => {
    const unit = ref.units.find((u) => u.id === procUnit(ref, p));
    const area = ref.areas.find((a) => a.id === p.area_id);
    return [codeName(p), area ? labels.area(area) : null, unit ? labels.unit(unit) : null].filter(Boolean).join(" · ");
  };
  const procPool = ref.processes.filter((p) => p.active && (choice === "own" ? isOwn(p) : choice === "other" ? !isOwn(p) : false));
  const procOptions = procPool.filter((p) => !procQ.trim() || normName(procLabel(p)).includes(normName(procQ)));
  const picked = ref.processes.find((p) => p.id === processId);
  const pickChoice = (c: ProcedureChoice) => { setChoice(c); setProcessId(""); setProcQ(""); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = eventReportError({ occurrence: f.occurrence, description: f.description, effects, amount: f.amount, procedureChoice: choice, processId });
    if (problem) { toast.error(t(problem)); return; }
    setBusy(true);
    const { error } = await supabase.from("events").insert({
      reported_by: me.id, occurrence: f.occurrence, description: f.description.trim().slice(0, 2000),
      effects: filledEffects(effects), loss_amount: Number(f.amount) || 0,
      // Without a date the event keeps the day of the report, marked as "no date".
      ...(f.date ? { occurred_on: f.date } : { date_known: false }),
      category_id: f.category || null, event_type_id: f.etype || null, area_id: f.area || null,
      process_id: choice === "unknown" ? null : processId, process_unknown: choice === "unknown",
      risk_id: me.isStaff ? (f.risk || null) : null, evidence_batch: batch,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    // The report was sent: its draft is no longer needed.
    if (draft) await supabase.from("event_drafts").delete().eq("id", draft.id);
    toast.success(t("eventReported"));
    await qc.invalidateQueries();
    onDone();
  }

  /** "Guardar sin enviar": keeps what is written as the user's own draft; nobody is alerted until it is sent. */
  async function keep() {
    if (!f.description.trim() && !f.occurrence && Object.keys(filledEffects(effects)).length === 0) { toast.error(t("draftEmpty")); return; }
    setBusy(true);
    const data = { f: { ...f, description: f.description.slice(0, 2000) }, effects: filledEffects(effects), choice, processId, batch } as unknown as NonNullable<Json>;
    const { error } = draft
      ? await supabase.from("event_drafts").update({ data, updated_at: new Date().toISOString() }).eq("id", draft.id)
      : await supabase.from("event_drafts").insert({ data, risk_id: riskId ?? null });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(t("draftSaved"));
    await qc.invalidateQueries({ queryKey: eventDraftsQuery.queryKey });
    onDone();
  }

  const hint = OCCURRENCES.find((o) => o === f.occurrence);
  return (
    <Card data-testid="report-form">
      <CardContent className="pt-6">
        <form onSubmit={submit} className="grid gap-4 md:grid-cols-3">
          <fieldset className="space-y-1.5 md:col-span-3">
            <legend className="text-sm font-medium">{t("occurrenceLabel")}</legend>
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
              {OCCURRENCES.map((o, i) => (
                <label key={o} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="occurrence" value={o} checked={f.occurrence === o} onChange={() => setF({ ...f, occurrence: o })} />
                  {i + 1}. {t(`occ_${o}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-1.5 md:col-span-3">
            <Label htmlFor="rep-desc">{t("eventDetail")}</Label>
            <Textarea id="rep-desc" rows={3} value={f.description} placeholder={hint ? t(`occHint_${hint}`) : ""} onChange={(e) => setF({ ...f, description: e.target.value })} />
            {hint && <p className="text-xs text-muted-foreground" data-testid="occurrence-hint">{t(`occHint_${hint}`)}</p>}
          </div>
          <fieldset className="space-y-2 md:col-span-3" data-testid="effects">
            <legend className="text-sm font-medium">{t("effects")} <span className="font-normal text-muted-foreground">· {t("effectsHint")}</span></legend>
            <div className="grid gap-3 md:grid-cols-2">
              {EFFECT_KEYS.map((k) => (
                <div key={k} className="space-y-1.5">
                  <Label htmlFor={`eff-${k}`}>{t(`eff_${k}`)}</Label>
                  <Textarea id={`eff-${k}`} rows={2} value={effects[k] ?? ""} onChange={(e) => setEffects({ ...effects, [k]: e.target.value })} />
                  {k === "recursos" && (
                    <div className="flex items-center gap-2">
                      <Label htmlFor="rep-amount" className="shrink-0 font-normal text-muted-foreground">{t("lossAmount")}</Label>
                      <Input id="rep-amount" className="max-w-40" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.]/g, "") })} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-2 md:col-span-3" data-testid="event-procedure">
            <legend className="text-sm font-medium">{t("relatedProcedure")}</legend>
            <div className="flex flex-col gap-2 pt-1 text-sm">
              {myArea && <label className="flex items-center gap-2"><input type="radio" name="proc-choice" checked={choice === "own"} onChange={() => pickChoice("own")} />{t("procOwn")}</label>}
              <label className="flex items-center gap-2"><input type="radio" name="proc-choice" checked={choice === "other"} onChange={() => pickChoice("other")} />{t("procOther")}</label>
              <label className="flex items-center gap-2"><input type="radio" name="proc-choice" checked={choice === "unknown"} onChange={() => pickChoice("unknown")} />{t("procUnknown")}</label>
            </div>
            {(choice === "own" || choice === "other") && (picked ? (
              <div className="flex items-center justify-between gap-2 rounded bg-muted p-2 text-sm" data-testid="picked-procedure">
                <span>{procLabel(picked)}</span>
                <Button type="button" size="sm" variant="ghost" onClick={() => setProcessId("")}>{t("removeWord")}</Button>
              </div>
            ) : (
              <div className="space-y-2">
                <Input type="search" aria-label={t("searchProcedure")} placeholder={t("searchProcedure")} value={procQ} onChange={(e) => setProcQ(e.target.value)} />
                <div className="max-h-52 overflow-y-auto rounded border p-1">
                  {procOptions.slice(0, 60).map((p) => (
                    <button key={p.id} type="button" data-testid="procedure-option" className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => setProcessId(p.id)}>{procLabel(p)}</button>
                  ))}
                  {procOptions.length === 0 && <p className="p-2 text-sm text-muted-foreground">{t("none")}</p>}
                </div>
                {procOptions.length > 60 && <p className="text-xs text-muted-foreground">{t("showing")} 60 / {procOptions.length}</p>}
              </div>
            ))}
          </fieldset>
          <div className="space-y-1.5"><Label htmlFor="rep-date">{t("occurredOn")} {t("optional")}</Label><Input id="rep-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          <div className="space-y-1.5">
            <Label htmlFor="rep-type">{t("eventType")} {t("optional")}</Label>
            <select id="rep-type" className={sel} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value, etype: eventTypePath(ref, f.etype).categoryId === e.target.value ? f.etype : "" })}>
              <option value="">{t("choose")}</option>
              {ref.riskCategories.map((c) => <option key={c.id} value={c.id}>{loc(c.name)}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rep-etype">{t("eventL3")} {t("optional")}</Label>
            <Level3Select id="rep-etype" ref={ref} categoryId={f.category} value={f.etype} onChange={(v) => setF({ ...f, etype: v, category: eventTypePath(ref, v).categoryId ?? f.category })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rep-area">{t("area")}</Label>
            <select id="rep-area" className={sel} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}>
              <option value="">—</option>
              {ref.areas.map((a) => <option key={a.id} value={a.id}>{labels.area(a)}</option>)}
            </select>
          </div>
          {/* Only Risk analysts say which risk an event belongs to; everyone else reports and Risk decides later. */}
          {riskId && !me.isStaff && <p className="text-sm text-muted-foreground md:col-span-2" data-testid="risk-later">{t("eventRiskLater")}</p>}
          {me.isStaff && !riskId && (
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="rep-risk">{t("relatedRisk")} {t("staffOnly")}</Label>
              <select id="rep-risk" className={sel} value={f.risk} onChange={(e) => setF({ ...f, risk: e.target.value })}>
                <option value="">{t("noRiskOption")}</option>
                {risks.map((r) => <option key={r.id} value={r.id}>R{r.code} · {r.risk}</option>)}
              </select>
            </div>
          )}
          <div className="md:col-span-3"><PendingEvidence target={{ kind: "batch", id: batch, purpose: "general" }} title={`${t("evidences")} ${t("optional")}`} /></div>
          <div className="flex gap-2 md:col-span-3">
            <Button type="submit" disabled={busy || uploading}>{t("reportEvent")}</Button>
            <Button type="button" variant="outline" disabled={busy || uploading} onClick={() => void keep()}>{t("saveNoSend")}</Button>
            <Button type="button" variant="ghost" onClick={onDone}>{t("cancel")}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
