import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { normName } from "@/lib/catalogs";
import { useI18n } from "@/lib/i18n";
import { ASPECTS, CAPACITY_LABEL, capacityState, entries, evaluationSheet, requirement, texts, tpError, type TpEvaluation, type TpParams } from "@/lib/outsourcing";
import { todayLocal } from "@/lib/plans";
import { buildXlsx, downloadFile, XLSX_TYPE } from "@/lib/xlsx";
import { ClassBadge, EvaluationStatus, Field, forceIds, select } from "./parts";

export type View = "evaluaciones" | "capacidad" | "contingencia";
export type Filters = { q?: string | undefined; unit?: string | undefined; class?: string | undefined; status?: string | undefined };
type Props = { isStaff: boolean; view: View; list: TpEvaluation[]; paramsOf: (id: string) => TpParams; latest: TpParams; units: Array<{ id: string; name: string }>; providers: string[]; filters: Filters; setFilters: (f: Filters) => void };

export function List({ isStaff, view, list, paramsOf, latest, units, providers, filters: f, setFilters }: Props) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const force = forceIds(list);
  const state = (e: TpEvaluation) => (e.status === "completed" ? (force.has(e.id) ? "vigente" : "historica") : e.status);
  const q = normName(f.q ?? "");
  // The capacity and contingency lists leave out history: they show each service's live evaluations.
  const rows = list.filter((e) => (view === "evaluaciones" || state(e) === "vigente" || state(e) === "draft") && (!q || [e.service_name, e.provider_name ?? ""].some((x) => normName(x).includes(q))) && (!f.unit || e.unit_name === f.unit)
    && (!f.class || (f.class === "no_aplica" ? e.applicability === "no_aplica" : f.class === "pendiente" ? !e.class_key && e.applicability !== "no_aplica" : e.class_key === f.class)) && (!f.status || state(e) === f.status));
  const date = (v: string | null | undefined) => (v ? v.split("-").reverse().join("/") : "—");
  const need = (e: TpEvaluation, key: string) => { const p = paramsOf(e.params_id), m = p.measures.find((x) => x.key === key); return (m && requirement(p, m, e.class_key)) ?? "—"; };
  const heads = view === "evaluaciones" ? [t("tpDate"), t("tpScore"), t("tpClass"), t("status"), t("tpNext")] : view === "capacidad" ? [t("tpClass"), t("tpRequirement"), t("tpCapacityState"), t("tpGapsFound")] : [t("tpClass"), t("tpAreaPlan"), t("tpProviderPlan"), t("tpC_rto"), t("tpC_tested_on")];
  function excel() {
    const { columns, rows: body } = evaluationSheet(rows, paramsOf, t);
    downloadFile(buildXlsx("Gestión de Terceros", columns, body) as BlobPart, `Gestion_de_Terceros_${todayLocal().replaceAll("-", "_")}.xlsx`, XLSX_TYPE);
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Input aria-label={t("search")} placeholder={t("tpSearch")} className="h-9 w-64" value={f.q ?? ""} onChange={(e) => setFilters({ q: e.target.value || undefined })} />
        <select aria-label={t("tpUnit")} className={`${select} max-w-60`} value={f.unit ?? ""} onChange={(e) => setFilters({ unit: e.target.value || undefined })}><option value="">{t("unit")}: {t("all")}</option>{[...new Set(list.map((e) => e.unit_name))].sort().map((x) => <option key={x} value={x}>{x}</option>)}</select>
        <select aria-label={t("tpClass")} className={`${select} max-w-60`} value={f.class ?? ""} onChange={(e) => setFilters({ class: e.target.value || undefined })}><option value="">{t("tpClass")}: {t("all")}</option>{latest.ranges.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}<option value="no_aplica">{t("tpNotNeeded")}</option><option value="pendiente">{t("tpPending")}</option></select>
        <select aria-label={t("status")} className={`${select} max-w-48`} value={f.status ?? ""} onChange={(e) => setFilters({ status: e.target.value || undefined })}><option value="">{t("status")}: {t("allTypes")}</option>{isStaff && <option value="draft">{t("tpDraft")}</option>}<option value="vigente">{t("tpInForce")}</option>{view === "evaluaciones" && <><option value="historica">{t("tpHistoric")}</option>{isStaff && <option value="cancelled">{t("tpCancelled")}</option>}</>}</select>
        <span className="ml-auto flex gap-2">{view === "evaluaciones" && <Button variant="outline" disabled={rows.length === 0} onClick={excel}><FileSpreadsheet />Excel ({rows.length})</Button>}{isStaff && <Button onClick={() => setAdding(true)}><Plus />{t("tpNew")}</Button>}</span>
      </div>
      <div className="overflow-x-auto rounded border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-muted-foreground"><tr>{[t("tpService"), t("tpProvider"), t("unit"), ...heads].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={3 + heads.length} className="px-3 py-6 text-center text-muted-foreground">{t(list.length === 0 ? "tpEmpty" : "none")}</td></tr>}
            {rows.map((e) => {
              const c = texts(e.contingency), cap = entries(e.capacity), gaps = ASPECTS.filter(([k]) => cap[k]?.["result"] === "No cumple" || cap[k]?.["result"] === "Parcial").length;
              return (
                <tr key={e.id} className="border-t align-top hover:bg-muted/50" data-testid="tp-row">
                  <td className="max-w-xs px-3 py-2"><Link to="/tercerizados/$evaluationId" params={{ evaluationId: e.id }} search={view === "evaluaciones" ? {} : { tab: view }} className="font-medium text-primary underline-offset-4 hover:underline">{e.service_name}</Link><span className="block text-xs text-muted-foreground">{t("tpNumber")} {e.number}{e.service_type ? ` · ${e.service_type}` : ""}</span></td>
                  <td className="px-3 py-2">{e.provider_name ?? "—"}</td><td className="px-3 py-2">{e.unit_name}</td>
                  {view === "evaluaciones" && <><td className="whitespace-nowrap px-3 py-2">{date(e.evaluated_on)}</td><td className="px-3 py-2 font-semibold">{e.score === null ? "—" : e.score.toFixed(2)}</td><td className="px-3 py-2"><ClassBadge e={e} /></td><td className="px-3 py-2"><EvaluationStatus e={e} current={force.has(e.id)} /></td><td className="whitespace-nowrap px-3 py-2">{date(e.next_review)}</td></>}
                  {view === "capacidad" && <><td className="px-3 py-2"><ClassBadge e={e} /></td><td className="px-3 py-2">{need(e, "evaluacion_de_capacidad")}</td><td className="px-3 py-2">{t(CAPACITY_LABEL[capacityState(cap)])}</td><td className="px-3 py-2">{gaps}</td></>}
                  {view === "contingencia" && <><td className="px-3 py-2"><ClassBadge e={e} /></td><td className="px-3 py-2">{need(e, "plan_de_contingencia_del_area")}</td><td className="px-3 py-2">{need(e, "plan_de_continuidad_del_proveedor")}</td><td className="px-3 py-2">{c["rto"] || "—"}</td><td className="px-3 py-2">{date(c["tested_on"])}</td></>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {adding && <NewEvaluation units={units} providers={providers} latest={latest} onClose={() => setAdding(false)} />}
    </div>
  );
}

function NewEvaluation({ units, providers, latest, onClose }: { units: Props["units"]; providers: string[]; latest: TpParams; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [d, setD] = useState({ unit: units.length === 1 ? (units[0]?.id ?? "") : "", service: "", type: "", provider: "" });
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true);
    const { data, error } = await supabase.rpc("tp_start", { p_unit: d.unit, p_service: d.service, p_type: d.type, p_provider: d.provider });
    if (error) { setBusy(false); toast.error(tpError(error.message, t)); return; }
    await qc.invalidateQueries({ queryKey: ["tp"] });
    void navigate({ to: "/tercerizados/$evaluationId", params: { evaluationId: data } });
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent data-testid="tp-new"><DialogHeader><DialogTitle>{t("tpNew")}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">{t("tpNewHint")}</p>
        <Field id="tp-new-unit" label={t("tpUnit")}><select id="tp-new-unit" className={select} value={d.unit} onChange={(e) => setD({ ...d, unit: e.target.value })}><option value="">{t("tpChoose")}</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
        <Field id="tp-new-type" label={t("tpType")}><select id="tp-new-type" className={select} value={d.type} onChange={(e) => setD({ ...d, type: e.target.value })}><option value="">{t("tpChoose")}</option>{latest.services.filter((s) => s.active).map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}</select></Field>
        <Field id="tp-new-service" label={t("tpService")}><Input id="tp-new-service" maxLength={300} value={d.service} onChange={(e) => setD({ ...d, service: e.target.value })} /></Field>
        <Field id="tp-new-provider" label={t("tpProviderOptional")}><Input id="tp-new-provider" maxLength={200} list="tp-new-providers" value={d.provider} onChange={(e) => setD({ ...d, provider: e.target.value })} /><datalist id="tp-new-providers">{providers.map((x) => <option key={x} value={x} />)}</datalist></Field>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>{t("cancel")}</Button><Button disabled={busy || !d.unit || !d.type || !d.service.trim()} onClick={() => void start()}>{t("tpStart")}</Button></div>
      </DialogContent>
    </Dialog>
  );
}
