import { useState } from "react";
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Link2, Pencil, Plus, Undo2, Unlink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LevelBadge } from "./LevelBadge";
import { ControlDialog, ControlStats, controlError, draftFields, emptyDraft, toDraft, type ControlDraft } from "@/components/controls/ControlEditor";
import { PendingEvidence, useUploading } from "@/components/evidence/Evidence";
import { useI18n } from "@/lib/i18n";
import { controlsQuery, risksQuery, type CatalogControl, type RefData } from "@/lib/queries";
import { areaUnit, catalogLabels, codeName, eventTypePath, normName, procUnit } from "@/lib/catalogs";
import { asImpacts, companyScale, defaultCompany, unitCompany, unitScale } from "@/lib/method";
import { controlCoverage, hasSavedCoverage, needsActionPlan, pct, scoreRisk } from "@/lib/scoring";
import { canKeepDraft, riskActions, type ActionKey } from "@/lib/flow";

type Ref = RefData;
type Me = { id: string; isStaff: boolean; profile: { area_id: string | null } | null };
type Risk = Tables<"risks"> & { process_ids: string[]; controls: Array<Tables<"controls"> & { cdc_f_saved?: number | null; cdc_i_saved?: number | null }> };
/** Starting values for a new risk, e.g. one created from a reported event. */
export type RiskPrefill = Partial<Pick<Tables<"risks">, "area_id" | "process_id" | "category_id" | "event_type_id" | "activity" | "risk" | "cause" | "consequence">> & { process_ids?: string[] };

const FIELDS = ["activity", "risk", "cause", "consequence"] as const;
const TREATMENTS = ["evitar", "mitigar", "compartir", "aceptar"] as const;
const sel = "h-9 w-full rounded border bg-card px-2 text-sm disabled:opacity-60";
/** One risk's change inside the owner's monthly report: nothing is saved until the report is sent. */
export type StagedChange = { fields: Record<string, unknown>; controls: Array<Record<string, unknown>>; reason: string };

export function RiskForm({ risk, me, ref, prefill, onCreated, hasPlan = false, locked = false, stage, review }: {
  risk: Risk | null; me: Me; ref: Ref; prefill?: RiskPrefill;
  /** Whether the risk has an action plan that is pending, in progress or completed. */
  hasPlan?: boolean;
  /** Another analyst has this risk: it is shown read-only (the database refuses the changes too). */
  locked?: boolean;
  /** Monthly report: the owner changes any risk of their department with a reason; the form hands the change over instead of saving it. */
  stage?: { onStage: (change: StagedChange) => void; onCancel: () => void; /** Reopening a change: its reason and the new controls it adds. */ reason?: string; drafts?: Array<Record<string, unknown>> };
  /** Review of a monthly report: the risk is shown as the owner sent it, and Risk only validates it or sends it back. */
  review?: { note: string; onDecide: (decision: "validar" | "devolver", note: string) => Promise<void>; onBack: () => void };
  /** Runs after a new risk is inserted, before navigating to it. */
  onCreated?: (created: { id: string; code: number | null }) => Promise<void>;
}) {
  const { t, loc } = useI18n();
  const navigate = useNavigate();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const qc = useQueryClient();
  const [areaId, setAreaId] = // A risk imported without a department stays without one until someone picks it.
    useState(risk ? (risk.area_id ?? "") : (prefill?.area_id ?? me.profile?.area_id ?? (me.isStaff ? ref.areas.find((a) => a.active)?.id : null) ?? ""));
  const [unitId, setUnitId] = useState(risk?.management_unit_id ?? areaUnit(ref, areaId) ?? "");
  const [processIds, setProcessIds] = useState<string[]>(risk?.process_ids ?? prefill?.process_ids ?? (prefill?.process_id ? [prefill.process_id] : []));
  const [otherProcedures, setOtherProcedures] = useState(false);
  const [procedureQ, setProcedureQ] = useState("");
  const [eventTypeId, setEventTypeId] = useState(risk?.event_type_id ?? prefill?.event_type_id ?? "");
  const [categoryId, setCategoryId] = useState(risk?.category_id ?? eventTypePath(ref, prefill?.event_type_id).categoryId ?? prefill?.category_id ?? "");
  // New risks start as Operacional (prefix RO) when the organization has that type.
  const [riskTypeId, setRiskTypeId] = useState(risk ? (risk.risk_type_id ?? "") : (ref.riskTypes.find((x) => x.active && x.code_prefix === "RO")?.id ?? ""));
  const [factorId, setFactorId] = useState(risk?.factor_id ?? "");
  const [lineId, setLineId] = useState(risk?.business_line_id ?? "");
  const [treatment, setTreatment] = useState(risk?.treatment ?? "");
  const [bankCode, setBankCode] = useState(risk?.external_code ?? "");
  const [archiving, setArchiving] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");
  const [mergeId, setMergeId] = useState("");
  const { data: allRisks } = useQuery({ ...risksQuery, enabled: archiving });
  const [text, setText] = useState<Record<(typeof FIELDS)[number], string>>({
    activity: risk?.activity ?? prefill?.activity ?? "", risk: risk?.risk ?? prefill?.risk ?? "",
    cause: risk?.cause ?? prefill?.cause ?? "", consequence: risk?.consequence ?? prefill?.consequence ?? "",
  });
  // The evaluation criteria: empty = the main methodology.
  const [methodId, setMethodId] = useState(risk?.method_id ?? "");
  const [probability, setProbability] = useState(risk?.probability ?? 1);
  const [impacts, setImpacts] = useState<Record<string, number>>(asImpacts(risk?.impacts));
  // Controls are a shared catalog: the risk keeps links to saved controls, plus new ones that are created when the risk is saved.
  const [linkIds, setLinkIds] = useState<string[]>((risk?.controls ?? []).map((c) => c.id));
  const [newControls, setNewControls] = useState<ControlDraft[]>(() => (stage?.drafts ?? []).map((d) => toDraft(d as unknown as Tables<"controls">)));
  const [editing, setEditing] = useState<{ saved: CatalogControl } | { draft: number | null } | null>(null);
  const [linkQ, setLinkQ] = useState("");
  const [linking, setLinking] = useState(false);
  const { data: catalog } = useQuery(controlsQuery);
  const [reason, setReason] = useState(review?.note ?? stage?.reason ?? "");
  const uploading = useUploading();
  const [busy, setBusy] = useState(false);

  const canEdit = !review && !locked && (me.isStaff || !risk || risk.status === "borrador" || !!stage);
  const needsReason = !!stage || (!!risk && me.isStaff && (risk.status !== "borrador" || risk.created_by !== me.id));
  // The risk is valued with the methodology chosen here, otherwise with the main one (its management unit's company where companies are on).
  const scale = methodId ? companyScale(ref, methodId) : unitScale(ref, unitId);
  const mainMethod = unitCompany(ref, unitId) ?? defaultCompany(ref);
  const methodOptions = ref.companies.filter((c) => c.id !== mainMethod?.id && (c.active || c.id === methodId));
  const company = ref.companiesEnabled ? unitCompany(ref, unitId) : null;
  // An owner works in their own department: unit and department are shown as text, and without a department nothing can be saved.
  const owner = !me.isStaff;
  const noDepartment = owner && !areaId;
  const labels = catalogLabels(ref, t("noUnit"));
  const hint = (n: number, total: number, what: "wDepartments" | "wProcedures" | "wEventL3", by: "byUnitWord" | "byDepartmentWord" | "byLevel1Word") =>
    t("filterHint").replace("{n}", String(n)).replace("{total}", String(total)).replace("{what}", t(what)).replace("{by}", t(by));
  // Saved controls are read from the catalog so an edit shows at once; until it loads, from the risk itself.
  // The coverage saved on this risk's link (from the bank's matrix) stays with the link and replaces the calculated one.
  const linked = linkIds.flatMap((id) => {
    const own = risk?.controls.find((x) => x.id === id);
    const c = catalog?.find((x) => x.id === id) ?? own;
    return c ? [{ usage: 1, ...c, cdc_f_saved: own?.cdc_f_saved ?? null, cdc_i_saved: own?.cdc_i_saved ?? null }] : [];
  });

  /** "Usar el cálculo": drops the saved coverage of one link, with a reason; the database writes the history row. */
  async function switchToCalculation(controlId: string) {
    if (!risk) return;
    const why = window.prompt(t("useCalcReason"))?.trim();
    if (!why) return;
    setBusy(true);
    const { error } = await supabase.rpc("use_calculated_coverage", { p_reason: why.slice(0, 1000), p_risk: risk.id, p_control: controlId });
    setBusy(false);
    if (error) { toast.error(controlError(error.message, t)); return; }
    toast.success(t("saved"));
    await qc.invalidateQueries();
  }
  const score = scoreRisk({ probability, impacts, controls: [...linked, ...newControls] }, scale);
  // Checked here, not in the database, because scores are computed in scoring.ts. Uses the values in the form.
  const planMissing = !!risk && needsActionPlan(scale, score.residualLevel) && !hasPlan;
  const linkOptions = (catalog ?? []).filter((c) => c.active && !linkIds.includes(c.id)
    && (!linkQ.trim() || normName(`${c.code ?? ""} ${c.name}`).includes(normName(linkQ)))).slice(0, 8);

  // Inactive catalog entries are offered only when this risk already uses them.
  const live = <T extends { id: string; active: boolean }>(list: T[], current: string) => list.filter((x) => x.active || x.id === current);
  const deptAll = live(ref.areas, areaId);
  const deptOptions = deptAll.filter((a) => !unitId || a.management_unit_id === unitId);
  // Procedures of the risk's own department (or unit). Procedures without a management unit appear only under "other procedures".
  const procAll = ref.processes.filter((p) => p.active || processIds.includes(p.id));
  const procOwn = procAll.filter((p) => (p.area_id ? p.area_id === areaId : !!unitId && procUnit(ref, p) === unitId));
  const procOptions = (otherProcedures ? procAll : procOwn).filter((p) => !procedureQ.trim() || normName(codeName(p)).includes(normName(procedureQ)));
  const procedureLabel = (p: Ref["processes"][number]) => {
    const unit = ref.units.find((u) => u.id === procUnit(ref, p));
    const area = ref.areas.find((a) => a.id === p.area_id);
    return [codeName(p), area ? labels.area(area) : null, unit ? labels.unit(unit) : `(${t("noUnitSource")}: ${p.source_unit ?? "—"})`].filter(Boolean).join(" · ");
  };
  const picked = eventTypePath(ref, eventTypeId);
  const l3All = live(ref.eventTypes, eventTypeId).filter((e) => e.level === 3);
  const l3Options = l3All.filter((e) => !categoryId || eventTypePath(ref, e.id).categoryId === categoryId);

  /** Keeps the department inside the chosen management unit. */
  function alignArea(unit: string, keep: string) {
    if (!unit || areaUnit(ref, keep) === unit) return keep;
    return ref.areas.find((a) => a.active && a.management_unit_id === unit)?.id ?? "";
  }
  function pickUnit(v: string) {
    setUnitId(v);
    setAreaId(alignArea(v, areaId));
  }
  function pickArea(v: string) {
    setAreaId(v);
    const u = areaUnit(ref, v);
    if (u) setUnitId(u);
  }
  function pickLevel1(v: string) {
    setCategoryId(v);
    if (eventTypeId && picked.categoryId !== v) setEventTypeId("");
  }
  function pickLevel3(v: string) {
    setEventTypeId(v);
    const cat = eventTypePath(ref, v).categoryId;
    if (cat) setCategoryId(cat);
  }

  async function save(action: "draft" | "submit" | "save" | "validate") {
    // A draft is kept with whatever is written so far; leaving draft needs the risk itself described.
    const keepsDraft = !stage && action !== "submit" && action !== "validate" && (risk?.status ?? "borrador") === "borrador";
    if (keepsDraft ? !canKeepDraft(text) : !text.risk.trim()) { toast.error(t(keepsDraft ? "draftNeedsText" : "riskTextRequired")); return; }
    if (noDepartment) { toast.error(t("ownerNoDepartment")); return; }
    if (!areaId) { toast.error(t("areaRequired")); return; }
    if (uploading) { toast.error(t("evWait")); return; }
    if (needsReason && !reason.trim()) { toast.error(t("reasonRequired")); return; }
    // 0 is "No aplica": a risk is submitted or validated only with at least one dimension rated.
    if ((action === "submit" || action === "validate") && !scale.dimensions.some((d) => d.active && (impacts[d.id] ?? 0) > 0)) { toast.error(t("rateOneImpact")); return; }
    setBusy(true);
    try {
      const fields = {
        area_id: areaId, process_ids: processIds, category_id: categoryId || null,
        activity: text.activity.trim().slice(0, 2000), risk: text.risk.trim().slice(0, 2000),
        cause: text.cause.trim().slice(0, 2000), consequence: text.consequence.trim().slice(0, 2000),
        probability, impacts,
        management_unit_id: unitId || null, risk_type_id: riskTypeId || null, event_type_id: eventTypeId || null, factor_id: factorId || null,
        business_line_id: lineId || null, treatment: treatment || null, external_code: bankCode.trim().slice(0, 60) || null,
        method_id: methodId || null,
      };
      const controls = [...linkIds.map((id) => ({ id })), ...newControls.filter((c) => c.name.trim()).map(draftFields)];
      if (stage) {
        if (!scale.dimensions.some((d) => d.active && (impacts[d.id] ?? 0) > 0)) { toast.error(t("rateOneImpact")); return; }
        stage.onStage({ fields, controls, reason: reason.trim().slice(0, 900) });
        return;
      }
      const status = action === "submit" ? "enviado" : action === "validate" ? "validado" : action === "draft" ? "borrador" : (risk?.status ?? "borrador");
      // One database call saves the risk and its controls together and writes the history; a refused save changes nothing.
      const { data, error } = await supabase.rpc("save_risk", {
        ...(risk ? { p_risk: risk.id } : {}),
        p_fields: fields,
        p_controls: controls,
        p_status: status,
        ...(needsReason ? { p_reason: reason.trim().slice(0, 1000) } : {}),
        p_clear_review: me.isStaff,
      });
      if (error) throw error;
      const saved = data?.[0];
      if (!saved) throw new Error("Error");
      const id = saved.id;
      const created = risk ? null : saved;
      if (created && onCreated) await onCreated(created);
      await qc.invalidateQueries();
      toast.success(t("saved"));
      setReason("");
      // Someone who came from an alert, an event, a report or a filtered list goes back there, with its filters.
      if (action === "draft" || action === "submit" || onCreated) {
        if (canGoBack) router.history.back();
        else if (onCreated || risk) void navigate({ to: "/panel" });
        else void navigate({ to: "/riesgos/$riskId", params: { riskId: id } });
      } else if (!risk) void navigate({ to: "/riesgos/$riskId", params: { riskId: id } });
    } catch (e) {
      toast.error(controlError(e instanceof Error ? e.message : "Error", t));
    } finally {
      setBusy(false);
    }
  }

  /** Sends only the status change: edits in the form are not saved, so the owner gets back what they submitted. */
  async function sendBack() {
    if (!risk) return;
    if (!reason.trim()) { toast.error(t("sendBackNeedsComment")); return; }
    setBusy(true);
    const { error } = await supabase.from("risks").update({
      status: "borrador", change_reason: (t("returnedPrefix") + reason.trim()).slice(0, 1000),
    }).eq("id", risk.id);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries();
    toast.success(t("saved"));
    setReason("");
  }

  /** Archiving records why: removed, or merged into another risk (which the risk page then links to). */
  async function toggleArchive() {
    if (!risk) return;
    const archive = !risk.archived_at;
    // The panel asks for everything the change needs, the change reason included.
    if (!archiving && (archive || (needsReason && !reason.trim()))) { setArchiving(true); return; }
    if (archive && archiveReason !== "eliminado" && archiveReason !== "unificado") { toast.error(t("archiveNeedsReason")); return; }
    if (archive && archiveReason === "unificado" && !mergeId) { toast.error(t("mergeNeedsTarget")); return; }
    if (needsReason && !reason.trim()) { toast.error(t("reasonRequired")); return; }
    setBusy(true);
    const { error } = await supabase.from("risks").update({
      archived_at: archive ? new Date().toISOString() : null,
      archive_reason: archive ? archiveReason : null, merged_into: archive && archiveReason === "unificado" ? mergeId : null,
      ...(needsReason ? { change_reason: reason.trim().slice(0, 1000) } : {}),
    }).eq("id", risk.id);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries();
    toast.success(t("saved"));
    setReason("");
    setArchiving(false);
  }

  async function decide(decision: "validar" | "devolver") {
    if (!review) return;
    if (decision === "devolver" && !reason.trim()) { toast.error(t("sendBackNeedsComment")); return; }
    setBusy(true);
    try {
      await review.onDecide(decision, reason.trim());
    } catch (e) {
      toast.error(controlError(e instanceof Error ? e.message : "Error", t));
    } finally {
      setBusy(false);
    }
  }

  // The buttons for this user at this stage: each one is shown, and switched off with its reason when it does not apply.
  const actions = riskActions({
    isStaff: me.isStaff, isNew: !risk, status: risk?.status ?? "borrador", mine: !risk || risk.created_by === me.id,
    locked, archived: !!risk?.archived_at, planMissing, noDepartment,
  });
  const actionLabel = (k: ActionKey) => (k === "saveDraft" ? t("saveDraft") : k === "submit" ? t("submit") : k === "save" ? (risk?.status === "enviado" ? t("saveNoValidate") : t("saveChanges"))
    : k === "validate" ? t("validateRisk") : k === "sendBack" ? t("sendBack") : risk?.archived_at ? t("restore") : t("archive"));
  const runAction = (k: ActionKey) => (k === "saveDraft" ? save(me.isStaff ? "save" : "draft") : k === "submit" ? save("submit") : k === "save" ? save("save")
    : k === "validate" ? save("validate") : k === "sendBack" ? sendBack() : toggleArchive());

  const cellNote = (p: number, pPct: number, sv: number, sPct: number) =>
    `${t("probability")} ${p} (${pct(pPct)}) × ${t("severity")} ${sv} (${pct(sPct)}) · ${t("cell")} ${p}-${sv}`;

  return (
    <div id="risk-form" className="space-y-6">
      {noDepartment && <p data-testid="no-department" className="rounded border border-destructive bg-destructive/10 p-3 text-sm">{t("ownerNoDepartment")}</p>}
      {!canEdit && <p data-testid="read-only-note" className="rounded border border-warning bg-warning/15 p-3 text-sm">{review ? t("reviewModeNote") : locked ? t("takenByOther") : t("readOnly")}</p>}
      <fieldset disabled={!canEdit || busy} className="space-y-6">
        <Card>
          <CardHeader><CardTitle className="text-lg">{t("identification")}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="unit">{t("unit")}</Label>
              {owner ? <p id="unit" data-testid="owner-unit" className="flex min-h-9 items-center text-sm">{ref.units.find((u) => u.id === unitId)?.name ?? "—"}</p> : (
                <select id="unit" className={sel} value={unitId} onChange={(e) => pickUnit(e.target.value)}>
                  <option value="">{t("choose")}</option>
                  {live(ref.units, unitId).map((u) => <option key={u.id} value={u.id}>{labels.unit(u)}</option>)}
                </select>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="area">{t("area")}</Label>
              {owner ? <p id="area" data-testid="owner-area" className="flex min-h-9 items-center text-sm">{ref.areas.find((a) => a.id === areaId)?.name ?? "—"}</p> : (
                <select id="area" className={sel} value={areaId} onChange={(e) => pickArea(e.target.value)}>
                  {!areaId && <option value="">{t("choose")}</option>}
                  {deptOptions.map((a) => <option key={a.id} value={a.id}>{labels.area(a)}</option>)}
                </select>
              )}
              {!owner && unitId && deptOptions.length < deptAll.length && <p className="text-xs text-muted-foreground" data-testid="hint-departments">{hint(deptOptions.length, deptAll.length, "wDepartments", "byUnitWord")}</p>}
            </div>
            <div className="space-y-2 md:col-span-3" data-testid="risk-procedures">
              <Label>{t("procedures")}</Label>
              <p className="text-xs text-muted-foreground">{t("proceduresEqual")}</p>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={otherProcedures} onChange={(e) => setOtherProcedures(e.target.checked)} />
                {t("otherDepartmentProcedures")}
              </label>
              <Input type="search" aria-label={t("searchProcedure")} placeholder={t("searchProcedure")} value={procedureQ} onChange={(e) => setProcedureQ(e.target.value)} />
              {!otherProcedures && procOwn.length < procAll.length && <p className="text-xs text-muted-foreground" data-testid="hint-procedures">{hint(procOwn.length, procAll.length, "wProcedures", "byDepartmentWord")}</p>}
              <div className="max-h-60 overflow-y-auto rounded border p-2">
                {procOptions.map((p) => <label key={p.id} className="flex items-start gap-2 p-1 text-sm">
                  <input type="checkbox" className="mt-1" checked={processIds.includes(p.id)} onChange={(e) => setProcessIds(e.target.checked ? [...processIds, p.id] : processIds.filter((id) => id !== p.id))} />
                  <span>{procedureLabel(p)}</span>
                </label>)}
                {procOptions.length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}
              </div>
              {processIds.map((id) => {
                const p = ref.processes.find((x) => x.id === id);
                return p ? <div key={id} className="flex items-center justify-between gap-2 rounded bg-muted p-2 text-sm" data-testid="selected-procedure">
                  <span>{procedureLabel(p)}</span>
                  <Button type="button" variant="ghost" size="sm" aria-label={`${t("unlink")} ${codeName(p)}`} onClick={() => setProcessIds(processIds.filter((x) => x !== id))}><Unlink /></Button>
                </div> : null;
              })}
            </div>
            {FIELDS.map((f) => (
              <div key={f} className="space-y-1.5 md:col-span-3">
                <Label htmlFor={f}>{t(f)}</Label>
                <Textarea id={f} rows={2} value={text[f]} onChange={(e) => setText({ ...text, [f]: e.target.value })} />
              </div>
            ))}
            <div className="space-y-1.5">
              <Label htmlFor="risk-type">{t("riskType")}</Label>
              <select id="risk-type" className={sel} value={riskTypeId} onChange={(e) => setRiskTypeId(e.target.value)}>
                <option value="">{t("choose")}</option>
                {live(ref.riskTypes, riskTypeId).map((x) => <option key={x.id} value={x.id}>{[x.code_prefix, loc(x.name)].filter(Boolean).join(" · ")}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="category">{t("category")}</Label>
              <select id="category" className={sel} value={categoryId} onChange={(e) => pickLevel1(e.target.value)}>
                <option value="">{t("choose")}</option>
                {ref.riskCategories.map((c) => <option key={c.id} value={c.id}>{loc(c.name)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="event-type">{t("eventL3")}</Label>
              <select id="event-type" className={sel} value={eventTypeId} onChange={(e) => pickLevel3(e.target.value)}>
                <option value="">{t("choose")}</option>
                {l3Options.map((e) => <option key={e.id} value={e.id}>{codeName(e)}</option>)}
              </select>
              {categoryId && l3Options.length < l3All.length && <p className="text-xs text-muted-foreground" data-testid="hint-event-types">{hint(l3Options.length, l3All.length, "wEventL3", "byLevel1Word")}</p>}
              {picked.l2 && <p className="text-xs text-muted-foreground" data-testid="event-l2">{t("eventL2")}: {codeName(picked.l2)}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="factor">{t("factor")}</Label>
              <select id="factor" className={sel} value={factorId} onChange={(e) => setFactorId(e.target.value)}>
                <option value="">{t("choose")}</option>
                {live(ref.factors, factorId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="line">{t("businessLine")}</Label>
              <select id="line" className={sel} value={lineId} onChange={(e) => setLineId(e.target.value)}>
                <option value="">{t("choose")}</option>
                {live(ref.businessLines, lineId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="treatment">{t("treatment")}</Label>
              <select id="treatment" className={sel} value={treatment} onChange={(e) => setTreatment(e.target.value)}>
                <option value="">{t("choose")}</option>
                {TREATMENTS.map((x) => <option key={x} value={x}>{t(`treatment_${x}`)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bank-code">{t("bankCode")}</Label>
              <Input id="bank-code" value={bankCode} maxLength={60} onChange={(e) => setBankCode(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-lg">{t("valuation")}</CardTitle>
            {company && <span className="text-sm text-muted-foreground" data-testid="risk-company">{t("company")}: {company.name}</span>}
            {(methodOptions.length > 0 || methodId) && (
              <label className="flex items-center gap-2 text-sm">{t("evalCriteria")}
                <select aria-label={t("evalCriteria")} data-testid="risk-method" className="h-9 max-w-64 rounded border bg-card px-2 text-sm disabled:opacity-60" value={methodId} onChange={(e) => setMethodId(e.target.value)}>
                  <option value="">{mainMethod?.name ?? "—"} ({t("mainMethod")})</option>
                  {methodOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="prob">{t("probability")}</Label>
              <select id="prob" className={sel} value={probability} onChange={(e) => setProbability(Number(e.target.value))}>
                {scale.probability.map((l, k) => <option key={k} value={k + 1}>{k + 1} · {loc(l.name)} · {pct(l.value)}</option>)}
              </select>
              <p className="text-xs text-muted-foreground" data-testid="prob-desc">{loc(scale.probability[probability - 1]?.description)}</p>
            </div>
            {scale.dimensions.filter((d) => d.active || (impacts[d.id] ?? 0) > 0).map((d) => {
              const v = impacts[d.id] ?? 0;
              return (
                <div key={d.id} className="space-y-1.5">
                  <Label htmlFor={`imp-${d.id}`}>{t("impact")} {loc(d.name).toLowerCase()} <span className="text-muted-foreground">({d.weight})</span></Label>
                  <select id={`imp-${d.id}`} className={sel} value={v} onChange={(e) => setImpacts({ ...impacts, [d.id]: Number(e.target.value) })}>
                    <option value={0}>0 · {t("notApplicable")}</option>
                    {/* A level that was turned off is offered only when this risk already has it. */}
                    {d.levels.map((l, k) => (l.active || v === k + 1 ? <option key={k} value={k + 1}>{k + 1} · {loc(scale.severityNames[k])}</option> : null))}
                  </select>
                  <p className="min-h-4 text-xs text-muted-foreground" data-testid={`imp-desc-${d.id}`}>{v > 0 ? loc(d.levels[v - 1]?.description) : ""}</p>
                </div>
              );
            })}
            <div className="grid gap-3 md:col-span-2 md:grid-cols-2">
              <div className="space-y-1 rounded border p-3 text-sm" data-testid="score-inherent">
                <p className="flex items-center justify-between gap-2"><span className="font-medium">{t("inherent")}</span><LevelBadge scale={scale} level={score.inherentLevel} /></p>
                <p className="text-xs text-muted-foreground">{cellNote(score.probabilityLevel, score.probabilityPct, score.severityLevel, score.severityPct)}</p>
              </div>
              <div className="space-y-1 rounded border p-3 text-sm" data-testid="score-residual">
                <p className="flex items-center justify-between gap-2"><span className="font-medium">{t("residual")}</span><LevelBadge scale={scale} level={score.residualLevel} /></p>
                <p className="text-xs text-muted-foreground">{cellNote(score.residualProbabilityLevel, score.residualProbabilityPct, score.residualSeverityLevel, score.residualSeverityPct)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-lg">{t("controls")}</CardTitle>
            <div className="flex items-center gap-2 text-sm"><span className="text-muted-foreground">{t("residual")}</span><LevelBadge scale={scale} level={score.residualLevel} /></div>
          </CardHeader>
          <CardContent className="space-y-3">
            {linked.length + newControls.length === 0 && <p className="text-sm text-muted-foreground">{t("noControls")}</p>}
            {linked.map((c) => (
              <div key={c.id} data-testid="control-row" className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded border p-3 text-sm">
                <div className="min-w-0 space-y-1">
                  <p className="break-words font-medium">{c.code && <span className="mr-2 rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{c.code}</span>}{c.name}
                    {!c.active && <span className="ml-2 rounded border border-dashed px-1.5 text-xs font-normal text-muted-foreground">{t("inactive")}</span>}</p>
                  <ControlStats rating={c} scale={scale} />
                  {hasSavedCoverage(c) && (() => {
                    const cov = controlCoverage(c, scale);
                    const part = (label: string, saved: number | null, calc: number) => (saved == null ? null : `${label} ${pct(saved * 100)} (${t("calculatedWord")}: ${pct(calc * 100)})`);
                    return (
                      <p className="flex flex-wrap items-center gap-2 rounded border border-warning bg-warning/15 px-2 py-1 text-xs" data-testid="saved-coverage">
                        <span>{t("savedCoverage")}: {[part(t("cdcF"), c.cdc_f_saved, cov.calcF), part(t("cdcI"), c.cdc_i_saved, cov.calcI)].filter(Boolean).join(" · ")}</span>
                        {me.isStaff && !locked && <Button type="button" size="sm" variant="outline" className="h-7" disabled={busy} onClick={() => switchToCalculation(c.id)}>{t("useCalc")}</Button>}
                      </p>
                    );
                  })()}
                  <p className="text-xs text-muted-foreground">{t("linkedRisks")}: {Math.max(c.usage, 1)}</p>
                </div>
                <span className="flex shrink-0">
                  <Button type="button" variant="ghost" size="icon" aria-label={`${t("editControl")} ${c.name}`} title={t("editControl")} onClick={() => setEditing({ saved: c })}><Pencil /></Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={`${t("unlink")} ${c.name}`} title={t("unlink")} onClick={() => setLinkIds(linkIds.filter((id) => id !== c.id))}><Unlink /></Button>
                </span>
              </div>
            ))}
            {newControls.map((c, k) => (
              <div key={k} data-testid="control-row" className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded border border-dashed p-3 text-sm">
                <div className="min-w-0 space-y-1">
                  <p className="break-words font-medium">{c.code && <span className="mr-2 rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{c.code}</span>}{c.name}</p>
                  <ControlStats rating={c} scale={scale} />
                  <p className="text-xs text-muted-foreground">{t("notSavedYet")}</p>
                </div>
                <span className="flex shrink-0">
                  <Button type="button" variant="ghost" size="icon" aria-label={`${t("editControl")} ${c.name}`} title={t("editControl")} onClick={() => setEditing({ draft: k })}><Pencil /></Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={`${t("unlink")} ${c.name}`} title={t("unlink")} onClick={() => setNewControls(newControls.filter((_, j) => j !== k))}><Unlink /></Button>
                </span>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing({ draft: null })}><Plus />{t("addControl")}</Button>
              <Button type="button" variant="outline" onClick={() => setLinking(!linking)}><Link2 />{t("linkControl")}</Button>
            </div>
            {linking && (
              <div className="space-y-2 rounded border p-3" data-testid="link-control">
                <Input type="search" aria-label={t("searchControl")} placeholder={t("searchControl")} value={linkQ} onChange={(e) => setLinkQ(e.target.value)} />
                {linkOptions.length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}
                {linkOptions.map((c) => (
                  <button key={c.id} type="button" data-testid="link-option" className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded border px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => { setLinkIds([...linkIds, c.id]); setLinkQ(""); setLinking(false); }}>
                    <span className="min-w-0 break-words">{c.code && <span className="mr-2 font-mono text-xs text-muted-foreground">{c.code}</span>}{c.name}</span>
                    <span className="text-xs text-muted-foreground">{t("linkedRisks")}: {c.usage}</span>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {needsReason && !locked && !review && (
          <div className="space-y-1.5">
            <Label htmlFor="reason">{stage ? t("changeReasonShort") : t("changeReason")}</Label>
            <Textarea id="reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        )}
        {risk && !stage && !review && !locked && !risk.archived_at && <PendingEvidence target={{ kind: "risk", id: risk.id, purpose: "change" }} movement="risk_change" />}
        {stage && <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => save("save")}>{t("applyChange")}</Button>
          <Button variant="ghost" onClick={stage.onCancel}>{t("cancel")}</Button>
          <span className="text-sm text-muted-foreground">{t("stagedNote")}</span>
        </div>}
        {!stage && !review && (
          <div className="space-y-3" data-testid="risk-actions">
            <div className="flex flex-wrap gap-2">
              {actions.map((a) => (
                <Button key={a.key} variant={a.key === "submit" || a.key === "validate" ? "default" : a.key === "archive" ? "ghost" : "outline"} disabled={!a.enabled}
                  title={a.why ? t(a.why) : t(`help_${a.key}`)} onClick={() => void runAction(a.key)}>
                  {a.key === "sendBack" ? <Undo2 /> : a.key === "archive" ? (risk?.archived_at ? <ArchiveRestore /> : <Archive />) : null}{actionLabel(a.key)}
                </Button>
              ))}
            </div>
          </div>
        )}
        {archiving && risk && risk.archived_at && (
          <div className="grid gap-3 rounded border p-3 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-end" data-testid="archive-panel">
            <div className="space-y-1.5">
              <Label htmlFor="archive-change-reason">{t("restoreReason")}</Label>
              <Textarea id="archive-change-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <Button onClick={toggleArchive}><ArchiveRestore />{t("restore")}</Button>
            <Button variant="ghost" onClick={() => setArchiving(false)}>{t("cancel")}</Button>
          </div>
        )}
        {archiving && risk && !risk.archived_at && (
          <div className="grid gap-3 rounded border p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto_auto] md:items-end" data-testid="archive-panel">
            <div className="space-y-1.5">
              <Label htmlFor="archive-reason">{t("archiveReason")}</Label>
              <select id="archive-reason" className={sel} value={archiveReason} onChange={(e) => setArchiveReason(e.target.value)}>
                <option value="">{t("choose")}</option>
                <option value="eliminado">{t("reason_eliminado")}</option>
                <option value="unificado">{t("reason_unificado")}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              {archiveReason === "unificado" && (
                <>
                  <Label htmlFor="merge-target">{t("mergeTarget")}</Label>
                  <select id="merge-target" className={sel} value={mergeId} onChange={(e) => setMergeId(e.target.value)}>
                    <option value="">{t("choose")}</option>
                    {(allRisks ?? []).filter((r) => r.id !== risk.id).map((r) => <option key={r.id} value={r.id}>R{r.code} · {r.risk}</option>)}
                  </select>
                </>
              )}
            </div>
            {needsReason && (
              <div className="space-y-1.5 md:order-last md:col-span-4">
                <Label htmlFor="archive-change-reason">{t("changeReason")}</Label>
                <Textarea id="archive-change-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
              </div>
            )}
            <Button onClick={toggleArchive}><Archive />{t("archive")}</Button>
            <Button variant="ghost" onClick={() => setArchiving(false)}>{t("cancel")}</Button>
          </div>
        )}
        {me.isStaff && planMissing && <p data-testid="plan-required" className="rounded border border-warning bg-warning/15 p-3 text-sm">{t("planRequired")}</p>}
      </fieldset>
      {!stage && !review && (
        <div className="rounded border bg-muted/40 p-3 text-sm" data-testid="buttons-help">
          <p className="font-medium">{t("buttonsHelp")}</p>
          <ul className="mt-1 space-y-1 text-muted-foreground">
            {actions.map((a) => (
              <li key={a.key}><span className="font-medium text-foreground">{actionLabel(a.key)}:</span> {t(`help_${a.key}`)}
                {!a.enabled && a.why && <span className="block text-foreground" data-testid="action-off">{t("notAvailable")}: {t(a.why)}</span>}</li>
            ))}
          </ul>
        </div>
      )}
      {review && (
        <div className="space-y-3 rounded border border-warning bg-warning/10 p-4" data-testid="review-actions">
          <div className="space-y-1.5">
            <Label htmlFor="review-decision-note">{t("reviewNote")}</Label>
            <Textarea id="review-decision-note" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || locked || planMissing} title={planMissing ? t("planRequired") : t("help_validate")} onClick={() => void decide("validar")}>{t("validateRisk")}</Button>
            <Button variant="outline" disabled={busy || locked} title={t("help_sendBack")} onClick={() => void decide("devolver")}><Undo2 />{t("sendBack")}</Button>
            <Button variant="ghost" onClick={review.onBack}>{t("backToReport")}</Button>
          </div>
          {planMissing && <p className="text-sm" data-testid="review-plan-required">{t("planRequired")}</p>}
        </div>
      )}
      {editing && "saved" in editing && !locked && (
        <ControlDialog control={editing.saved} initial={toDraft(editing.saved)} onClose={() => setEditing(null)} scale={scale} units={ref.units} me={me} />
      )}
      {editing && "draft" in editing && (() => {
        const k = editing.draft;
        return (
          <ControlDialog control={null} initial={k === null ? emptyDraft(unitId) : (newControls[k] ?? emptyDraft(unitId))} onClose={() => setEditing(null)} scale={scale} units={ref.units} me={me}
            onLocalSave={(d) => setNewControls(k === null ? [...newControls, d] : newControls.map((x, j) => (j === k ? d : x)))} />
        );
      })()}
    </div>
  );
}
