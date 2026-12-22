import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PendingEvidence, useUploading } from "@/components/evidence/Evidence";
import { LevelBadge } from "@/components/risk/LevelBadge";
import { RiskForm } from "@/components/risk/RiskForm";
import { useI18n, type TKey } from "@/lib/i18n";
import { newId } from "@/lib/evidence";
import { asImpacts } from "@/lib/method";
import { controlsQuery, roLineMapQuery, type RefData } from "@/lib/queries";
import { emptyEvent, itemLevels, problemText, readItem, roError, type Disposition, type ItemData } from "@/lib/ro-report";
import { EventFields } from "./EventFields";
import { useAutosave, type SaveState } from "./useAutosave";

type Me = { id: string; isStaff: boolean; profile: { area_id: string | null } | null };
type Item = Tables<"ro_items">;

export function SaveLabel({ state, error }: { state: SaveState; error: string }) {
  const { t } = useI18n();
  const text = state === "error" ? `${t("roSaveError")} ${roError(error, t)}` : state === "saving" || state === "dirty" ? t("roSaving") : state === "saved" ? t("roSaved") : "";
  return <span role="status" data-testid="save-state" data-state={state} className={`text-sm ${state === "error" ? "text-destructive" : "text-muted-foreground"}`}>{text}</span>;
}

/** The levels a risk has officially and would have with the proposal, with today's methodology. */
export function useLevels(ref: RefData, item: Item, data: ItemData) {
  const { data: catalog } = useQuery(controlsQuery);
  return itemLevels(ref, item.base, data.proposal, catalog ?? []);
}

const FIELDS: Array<[string, TKey]> = [["activity", "activity"], ["risk", "risk"], ["cause", "cause"], ["consequence", "consequence"], ["probability", "probability"], ["treatment", "treatment"], ["external_code", "bankCode"]];
const NAMES: Array<[string, TKey, keyof Pick<RefData, "riskTypes" | "eventTypes" | "factors" | "businessLines" | "riskCategories" | "companies">]> = [["risk_type_id", "riskType", "riskTypes"], ["category_id", "category", "riskCategories"], ["event_type_id", "eventL3", "eventTypes"], ["factor_id", "factor", "factors"], ["business_line_id", "businessLine", "businessLines"], ["method_id", "evalCriteria", "companies"]];

/** What the proposal changes, line by line, against the official risk. */
function Differences({ refData, levels }: { refData: RefData; levels: ReturnType<typeof useLevels> }) {
  const { t, loc } = useI18n();
  const a = levels.base as unknown as Record<string, unknown>, b = levels.next as unknown as Record<string, unknown>;
  const show = (v: unknown) => (v == null || v === "" ? "—" : String(v));
  const rows: Array<[string, string, string]> = [];
  for (const [k, label] of FIELDS) if (show(a[k]) !== show(b[k])) rows.push([t(label), show(a[k]), show(b[k])]);
  for (const [k, label, list] of NAMES) if ((a[k] ?? null) !== (b[k] ?? null)) {
    const name = (id: unknown) => { const x = (refData[list] as Array<{ id: string; name: unknown }>).find((y) => y.id === id); return x ? loc(x.name) : "—"; };
    rows.push([t(label), name(a[k]), name(b[k])]);
  }
  const ia = asImpacts(a["impacts"]), ib = asImpacts(b["impacts"]);
  for (const d of levels.official.scale.dimensions) if ((ia[d.id] ?? 0) !== (ib[d.id] ?? 0)) rows.push([`${t("impact")} ${loc(d.name).toLowerCase()}`, String(ia[d.id] ?? 0), String(ib[d.id] ?? 0)]);
  const procs = (ids: string[]) => ids.map((id) => refData.processes.find((p) => p.id === id)?.name ?? "?").sort().join(", ") || "—";
  if (procs(levels.base.process_ids) !== procs(levels.next.process_ids)) rows.push([t("procedures"), procs(levels.base.process_ids), procs(levels.next.process_ids)]);
  const ctl = (r: typeof levels.base, extra: string[] = []) => [...r.controls.map((c) => c.code || c.name), ...extra].sort().join(", ") || "—";
  const ca = ctl(levels.base), cb = ctl(levels.next, levels.next.drafts.map((d) => `${String(d["name"] ?? "")} (${t("newControl").toLowerCase()})`));
  if (ca !== cb) rows.push([t("controls"), ca, cb]);
  return (
    <div className="overflow-x-auto rounded border" data-testid="ro-diff">
      <table className="w-full text-sm">
        <thead className="bg-muted text-left text-muted-foreground"><tr><th className="px-3 py-1.5 font-medium" /><th className="px-3 py-1.5 font-medium">{t("roOfficial")}</th><th className="px-3 py-1.5 font-medium">{t("roProposed")}</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={3} className="px-3 py-2 text-muted-foreground">{t("roNoDiff")}</td></tr>}
          {rows.map(([l, x, y]) => <tr key={l} className="border-t align-top"><td className="px-3 py-1.5 font-medium">{l}</td><td className="px-3 py-1.5 text-muted-foreground">{x}</td><td className="px-3 py-1.5">{y}</td></tr>)}
          {(["inherentLevel", "residualLevel"] as const).map((k) => <tr key={k} className="border-t"><td className="px-3 py-1.5 font-medium">{t(k === "inherentLevel" ? "inherent" : "residual")}</td><td className="px-3 py-1.5"><LevelBadge scale={levels.official.scale} level={levels.official.s[k]} /></td><td className="px-3 py-1.5">{levels.proposed && <LevelBadge scale={levels.proposed.scale} level={levels.proposed.s[k]} />}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One risk of the report: the declaration, its events and what happens with the risk. Everything is saved as it is written.
 * `mode`: the owner writes; Risk reviews and may complete data; "read" only shows.
 */
export function ItemEditor({ item, refData, me, mode, problems, onClose }: { item: Item; refData: RefData; me: Me; mode: "write" | "review" | "read"; problems: string[]; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const uploading = useUploading();
  const { data: lineMap } = useQuery(roLineMapQuery);
  const { data: d, change, flush, state, error } = useAutosave<ItemData>(readItem(item), item.rev, async (data, rev) => {
    const { data: next, error: e } = await supabase.rpc("ro_save_item", { p_item: item.id, p_rev: rev, p_data: data as unknown as Json });
    if (e) throw new Error(e.message);
    return next;
  });
  const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState(false);
  const levels = useLevels(refData, item, d);
  const accepted = item.review === "accepted";
  const canEdit = mode === "write" || (mode === "review" && !accepted);
  const line = (lineMap ?? []).find((m) => m.business_line_id === levels.next.business_line_id)?.code ?? "";
  const code = `R${levels.base.code}`;

  async function close() {
    if (uploading) { toast.error(t("evWait")); return; }
    setClosing(true);
    const ok = await flush();
    setClosing(false);
    if (!ok && !confirm(t("roCloseUnsaved"))) return;
    await qc.invalidateQueries({ queryKey: ["ro"] });
    onClose();
  }
  function declare(v: "PT" | "OC") {
    if (v === "PT" && (d.events.length > 0 || d.proposal) && !confirm(t("roToPT"))) return;
    change(v === "PT" ? { ...d, declaration: "PT", events: [], disposition: null, no_changes_confirmed: false, proposal: null, justification: "" } : { ...d, declaration: "OC", events: d.events.length ? d.events : [emptyEvent(newId(), line)] });
  }
  function dispose(v: Disposition) {
    if (v === "keep" && d.proposal && !confirm(t("roDropProposal"))) return;
    change({ ...d, disposition: v, no_changes_confirmed: v === "keep" && d.no_changes_confirmed, proposal: v === "keep" ? null : d.proposal });
    if (v !== "keep" && !d.proposal) setEditing(true);
  }
  // The analyst completes data but does not declare for the owner.
  const ownerOnly = mode !== "write";
  return (
    <Dialog open onOpenChange={(o) => { if (!o) void close(); }}>
      <DialogContent aria-describedby={undefined} className="max-h-[94vh] max-w-5xl overflow-y-auto" data-testid="ro-item-editor">
        <DialogHeader><DialogTitle>{code} · {levels.base.risk || levels.base.activity}</DialogTitle></DialogHeader>
        {editing ? (
          <div className="space-y-3">
            <p className="rounded border bg-muted p-3 text-sm">{t(d.disposition === "new" ? "roEditNew" : "roEditUpdate")}</p>
            <RiskForm risk={levels.next} me={me} ref={refData} stage={{ reason: d.justification, drafts: levels.next.drafts, onCancel: () => setEditing(false), onStage: ({ reason, ...proposal }) => { change({ ...d, proposal, justification: reason }); setEditing(false); } }} />
          </div>
        ) : (
          <div className="space-y-5">
            {item.review_note && item.review !== "accepted" && <p className="rounded border border-warning bg-warning/15 p-3 text-sm" data-testid="ro-review-note"><b>{t("roReviewNote")}</b> ({item.reviewed_by_name}): {item.review_note}</p>}
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span>{t("inherent")}</span><LevelBadge scale={levels.official.scale} level={levels.official.s.inherentLevel} />
              <span>{t("residual")}</span><LevelBadge scale={levels.official.scale} level={levels.official.s.residualLevel} />
            </div>
            <fieldset className="space-y-2" disabled={!canEdit || ownerOnly}>
              <legend className="font-medium">{t("roQuestion")}</legend>
              {(["PT", "OC"] as const).map((v) => <label key={v} className="flex items-center gap-2 text-sm"><input type="radio" name="ro-declaration" checked={d.declaration === v} onChange={() => declare(v)} />{t(v === "PT" ? "roPT" : "roOC")}</label>)}
            </fieldset>
            {d.declaration === "OC" && <>
              <section className="space-y-3">
                {d.events.map((e, k) => <EventFields key={e.key} number={k + 1} riskId={item.risk_id} value={e} disabled={!canEdit} onChange={(x) => change({ ...d, events: d.events.map((y) => (y.key === e.key ? x : y)) })} onRemove={() => change({ ...d, events: d.events.filter((y) => y.key !== e.key) })} />)}
                {canEdit && <Button type="button" variant="outline" size="sm" onClick={() => change({ ...d, events: [...d.events, emptyEvent(newId(), line)] })}>{t("roAddEvent")}</Button>}
              </section>
              <section className="space-y-3" data-testid="ro-disposition">
                <fieldset className="space-y-2" disabled={!canEdit}>
                  <legend className="font-medium">{t("roRiskQuestion")}</legend>
                  {(["keep", "update", "new"] as const).map((v) => <label key={v} className="flex items-start gap-2 text-sm"><input type="radio" name="ro-disposition" className="mt-1" disabled={ownerOnly && v === "keep" && d.disposition !== "keep"} checked={d.disposition === v} onChange={() => dispose(v)} />{t(`roDisp_${v}`)}</label>)}
                </fieldset>
                {d.disposition === "keep" && <label className="flex items-start gap-2 rounded border border-warning bg-warning/10 p-3 text-sm" data-testid="ro-confirm-keep"><input type="checkbox" className="mt-1" disabled={!canEdit || ownerOnly} checked={d.no_changes_confirmed} onChange={(e) => change({ ...d, no_changes_confirmed: e.target.checked })} />{t("roConfirmKeep")}</label>}
                {(d.disposition === "update" || d.disposition === "new") && <>
                  {d.proposal ? <Differences refData={refData} levels={levels} /> : <p className="text-sm text-muted-foreground">{t("roP_proposal")}</p>}
                  {canEdit && <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>{t(d.proposal ? "roEditProposal" : "roMakeProposal")}</Button>}
                  <div className="space-y-1.5"><Label htmlFor="ro-just">{t("roJustification")}</Label><Textarea id="ro-just" rows={2} maxLength={900} disabled={!canEdit} value={d.justification} onChange={(e) => change({ ...d, justification: e.target.value })} /></div>
                </>}
              </section>
              {/* Files hang from the declaration, so it must be saved as OC first. */}
              {(item.declaration === "OC" || state === "saved") && <PendingEvidence target={{ kind: "ro_item", id: item.id, purpose: "report" }} title={t("roEvidence")} required={d.disposition === "update" || d.disposition === "new"} canAttach={canEdit} />}
            </>}
            {canEdit && problems.length > 0 && state === "idle" && <ul className="list-disc space-y-0.5 rounded border border-warning bg-warning/10 py-2 pl-8 pr-3 text-sm" data-testid="ro-item-problems">{problems.map((p) => <li key={p}>{problemText(p, t)}</li>)}</ul>}
            {mode === "review" && <ReviewActions item={item} data={d} flush={flush} changed={state !== "idle"} onDone={async () => { await qc.invalidateQueries({ queryKey: ["ro"] }); onClose(); }} />}
          </div>
        )}
        {!editing && <div className="sticky -bottom-6 -mx-6 -mb-6 flex items-center justify-between gap-3 border-t bg-background px-6 py-3">
          <SaveLabel state={state} error={error} />
          <span className="flex gap-2">
            {state === "error" && <Button type="button" variant="outline" onClick={() => void flush()}>{t("evRetry")}</Button>}
            <Button type="button" variant={mode === "write" ? "default" : "outline"} disabled={closing} onClick={() => void close()}>{t(mode === "read" ? "close" : "roSaveClose")}</Button>
          </span>
        </div>}
      </DialogContent>
    </Dialog>
  );
}

/** Risk's decision on one entry. Accepting an OC states that the analyst checked whether the risk needs changes. */
function ReviewActions({ item, data, flush, changed, onDone }: { item: Item; data: ItemData; flush: () => Promise<boolean>; changed: boolean; onDone: () => Promise<void> }) {
  const { t } = useI18n();
  const [note, setNote] = useState(item.review === "correction" ? (item.review_note ?? "") : "");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  async function run(review: "accepted" | "correction" | "pending") {
    if (review === "correction" && !note.trim()) { toast.error(t("roX_note")); return; }
    setBusy(true);
    const ok = await flush();
    // What the analyst adjusted gave the row a new version.
    const row = ok ? await supabase.from("ro_items").select("rev").eq("id", item.id).maybeSingle() : null;
    const rev = changed ? row?.data?.rev : item.rev;
    const { error } = rev ? await supabase.rpc("ro_review_item", { p_item: item.id, p_rev: rev, p_review: review, ...(note.trim() ? { p_note: note.trim() } : {}), p_change_checked: checked }) : { error: { message: "ro: conflict" } };
    setBusy(false);
    if (error) { toast.error(roError(error.message, t)); return; }
    await onDone();
  }
  if (item.review === "accepted") return <div className="flex flex-wrap items-center gap-3 rounded border border-brand-emerald p-3 text-sm"><span>{t("roAcceptedBy")} {item.reviewed_by_name}</span><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run("pending")}>{t("roReopen")}</Button></div>;
  return (
    <div className="space-y-3 rounded border border-warning bg-warning/10 p-4" data-testid="ro-review">
      {data.declaration === "OC" && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" data-testid="ro-change-checked" checked={checked} onChange={(e) => setChecked(e.target.checked)} />{t("roCheckChanges")}</label>}
      <div className="space-y-1.5"><Label htmlFor="ro-rev-note">{t("roReviewNoteLabel")}</Label><Textarea id="ro-rev-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy || (data.declaration === "OC" && !checked)} onClick={() => void run("accepted")}>{t("roAccept")}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void run("correction")}>{t("roCorrect")}</Button>
      </div>
    </div>
  );
}
