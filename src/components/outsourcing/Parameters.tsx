import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import { tpError, weightsAddUp, type TpParams } from "@/lib/outsourcing";
import { Section, select } from "./parts";

type Version = Omit<Tables<"tp_params">, "data"> & { data: TpParams };
const num = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));
const show = (n: number) => (Number.isFinite(n) ? String(n) : "");
const at = <T,>(list: T[], i: number, patch: Partial<T>) => list.map((x, k) => (k === i ? { ...x, ...patch } : x));

/** The methodology's parameters. Administrators edit a copy that is saved as a new version; earlier evaluations keep theirs. */
export function Parameters({ versions, isAdmin }: { versions: Version[]; isAdmin: boolean }) {
  const { t, money } = useI18n();
  const qc = useQueryClient();
  const latest = versions[0];
  const [shown, setShown] = useState(latest?.id ?? "");
  const [draft, setDraft] = useState<TpParams | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const version = versions.find((v) => v.id === shown) ?? latest;
  if (!version || !latest) return null;
  const p = draft ?? version.data, edit = !!draft;
  const total = p.variables.reduce((s, v) => s + (Number.isFinite(v.weight) ? v.weight : 0), 0);
  const set = (patch: Partial<TpParams>) => setDraft({ ...p, ...patch });
  async function save() {
    if (!draft || !latest || !confirm(t("tpParamsConfirm"))) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("tp_save_params", { p_base: latest.id, p_data: draft, p_note: note });
    setBusy(false);
    if (error) { toast.error(tpError(error.message, t)); return; }
    await qc.invalidateQueries({ queryKey: ["tp"] });
    setDraft(null); setNote(""); setShown(data); toast.success(t("tpParamsSaved"));
  }
  const area = (value: string, label: string, on: (v: string) => void) => (edit ? <Textarea aria-label={label} rows={3} className="min-w-40 text-xs" maxLength={1000} value={value} onChange={(e) => on(e.target.value)} /> : value);
  const th = "px-2 py-2 text-left font-medium", td = "px-2 py-2 align-top";
  return (
    <div className="space-y-6" data-testid="tp-params">
      <p className="text-sm text-muted-foreground">{t("tpParamsNote")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label={t("tpVersion")} className={`${select} max-w-md`} disabled={edit} value={version.id} onChange={(e) => setShown(e.target.value)}>{versions.map((v, i) => <option key={v.id} value={v.id}>{t("tpVersion")} {v.version}{i === 0 ? ` (${t("tpInUse")})` : ""} · {new Date(v.created_at).toLocaleDateString()}</option>)}</select>
        <span className="text-sm text-muted-foreground">{version.created_by_name ? `${version.created_by_name}: ` : ""}{version.note}</span>
        {isAdmin && !edit && <Button className="ml-auto" onClick={() => { setShown(latest.id); setDraft(latest.data); }}>{t("tpParamsEdit")}</Button>}
      </div>
      {!isAdmin && <p className="text-sm text-muted-foreground">{t("tpParamsRead")}</p>}
      <Section title={t("tpP_variables")}>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted text-muted-foreground"><tr><th className={th}>{t("tpVariable")}</th><th className={th}>{t("tpWeight")}</th>{[1, 2, 3, 4, 5].map((n) => <th key={n} className={th}>{n} · {t(`tpLevel${n as 1 | 2 | 3 | 4 | 5}`)}</th>)}</tr></thead>
          <tbody>{p.variables.map((v, i) => <tr key={v.key} className="border-t"><td className={`${td} min-w-40 font-medium`}>{edit ? <Input aria-label={`${t("tpVariable")} ${i + 1}`} value={v.name} onChange={(e) => set({ variables: at(p.variables, i, { name: e.target.value }) })} /> : v.name}</td>
            <td className={`${td} whitespace-nowrap`}>{edit ? <Input aria-label={`${t("tpWeight")}: ${v.name}`} type="number" min={0} max={100} step="0.01" className="w-24" value={show(Number((v.weight * 100).toFixed(6)))} onChange={(e) => set({ variables: at(p.variables, i, { weight: Number((num(e.target.value) / 100).toFixed(8)) }) })} /> : `${Number((v.weight * 100).toFixed(6))}%`}</td>
            {v.criteria.map((c, k) => <td key={k} className={td}>{area(c, `${v.name} ${k + 1}`, (x) => set({ variables: at(p.variables, i, { criteria: v.criteria.map((y, j) => (j === k ? x : y)) }) }))}</td>)}</tr>)}</tbody>
          <tfoot><tr className="border-t font-semibold"><td className={td}>{t("tpTotal")}</td><td className={`${td} ${weightsAddUp(p) ? "" : "text-destructive"}`} data-testid="tp-weight-total">{Number((total * 100).toFixed(6))}%</td><td colSpan={5} className={`${td} text-destructive`}>{!weightsAddUp(p) && t("tpX_weights")}</td></tr></tfoot></table></div>
      </Section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title={t("tpP_ranges")}>
          <table className="w-full text-sm"><thead className="text-muted-foreground"><tr><th className={th}>{t("tpFrom")}</th><th className={th}>{t("tpTo")}</th><th className={th}>{t("tpClass")}</th></tr></thead>
            <tbody>{p.ranges.map((r, i) => <tr key={r.key} className="border-t">{(["from", "to"] as const).map((k) => <td key={k} className={td}>{edit ? <Input aria-label={`${t(k === "from" ? "tpFrom" : "tpTo")}: ${r.name}`} type="number" min={1} max={5} step="0.01" className="w-24" value={show(r[k])} onChange={(e) => set({ ranges: at(p.ranges, i, { [k]: num(e.target.value) }) })} /> : r[k].toFixed(2)}</td>)}<td className={td}>{edit ? <Input aria-label={`${t("tpClass")} ${i + 1}`} value={r.name} onChange={(e) => set({ ranges: at(p.ranges, i, { name: e.target.value }) })} /> : r.name}</td></tr>)}</tbody></table>
          <div><p className="text-sm text-muted-foreground">{t("tpP_threshold")}</p>{edit ? <Input aria-label={t("tpP_threshold")} type="number" min={0} step="0.01" className="mt-1 w-48" value={show(p.threshold)} onChange={(e) => set({ threshold: num(e.target.value) })} /> : <p className="font-display text-2xl">Q {money(p.threshold)}</p>}</div>
        </Section>
        <Section title={t("tpP_services")} {...(edit ? { note: t("tpServicesNote") } : {})}>
          <ul className="space-y-1 text-sm">{p.services.map((s, i) => <li key={i} className="flex items-center gap-2">{edit ? <><Input aria-label={`${t("tpType")} ${i + 1}`} className="h-8" value={s.name} onChange={(e) => set({ services: at(p.services, i, { name: e.target.value }) })} /><label className="flex shrink-0 items-center gap-1 text-xs"><input type="checkbox" checked={s.active} onChange={(e) => set({ services: at(p.services, i, { active: e.target.checked }) })} />{t("tpActive")}</label></> : <span className={s.active ? "" : "text-muted-foreground line-through"}>{s.name}</span>}</li>)}</ul>
          {edit && <Button size="sm" variant="outline" onClick={() => set({ services: [...p.services, { name: "", active: true }] })}>{t("tpAddType")}</Button>}
        </Section>
      </div>
      <Section title={t("tpP_measures")}>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted text-muted-foreground"><tr><th className={th}>{t("tpMeasure")}</th>{p.ranges.map((r) => <th key={r.key} className={th}>{r.name}</th>)}</tr></thead>
          <tbody>{p.measures.map((m, i) => <tr key={m.key} className="border-t"><td className={`${td} min-w-40 font-medium`}>{edit ? <Input aria-label={`${t("tpMeasure")} ${i + 1}`} value={m.name} onChange={(e) => set({ measures: at(p.measures, i, { name: e.target.value }) })} /> : m.name}</td>{m.requirements.map((x, k) => <td key={k} className={td}>{edit ? <Input aria-label={`${m.name} ${k + 1}`} className="min-w-28" value={x} onChange={(e) => set({ measures: at(p.measures, i, { requirements: m.requirements.map((y, j) => (j === k ? e.target.value : y)) }) })} /> : x}</td>)}</tr>)}</tbody></table></div>
      </Section>
      {edit && <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t bg-background py-3"><Input aria-label={t("tpParamsWhy")} placeholder={t("tpParamsWhy")} className="max-w-md" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /><Button disabled={busy || !note.trim() || !weightsAddUp(p)} onClick={() => void save()}>{t("tpParamsSave")}</Button><Button variant="outline" disabled={busy} onClick={() => { setDraft(null); setNote(""); }}>{t("cancel")}</Button></div>}
    </div>
  );
}
