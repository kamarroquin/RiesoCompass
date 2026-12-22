import { useContext, useState, type ReactNode } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Eye, EyeOff, Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useI18n, type TKey } from "@/lib/i18n";
import { refQuery, risksQuery, type RefData } from "@/lib/queries";
import { codeName, IMPORTS, normName, procUnit, repeatedNames } from "@/lib/catalogs";
import { CsvImport } from "./CsvImport";
import { ReadOnly } from "./readOnly";
import { RoCatalogs, RoEquivalences } from "./RoCatalogs";

const sel = "h-9 rounded border bg-card px-2 text-sm";
type Res = PromiseLike<{ error: { message: string; code?: string } | null }>;

/** Runs a catalog write; an entry that risks still use cannot be deleted, so the user is told to deactivate it. */
export const CatalogsReadOnly = ReadOnly.Provider;
function Import({ spec }: { spec: Parameters<typeof CsvImport>[0]["spec"] }) {
  return useContext(ReadOnly) ? null : <CsvImport spec={spec} />;
}

function useRun() {
  const qc = useQueryClient();
  const { t } = useI18n();
  return async (p: Res) => {
    const { error } = await p;
    if (error) toast.error(error.code === "23503" ? t("inUse") : error.message);
    await qc.invalidateQueries();
  };
}

function Actions({ label, active, onRename, onEdit, onToggle, onDelete }: { label: string; active: boolean; onRename: (v: string) => void; /** Opens an edit window instead of asking only for the name. */ onEdit?: () => void; onToggle: () => void; onDelete: () => void }) {
  const { t } = useI18n();
  const ro = useContext(ReadOnly);
  if (ro) return active ? null : <span className="text-xs text-muted-foreground">{t("inactive")}</span>;
  return (
    <span className="flex shrink-0 items-center">
      {!active && <span className="mr-1 rounded border border-dashed px-1.5 text-xs text-muted-foreground">{t("inactive")}</span>}
      {onEdit
        ? <Button size="icon" variant="ghost" aria-label={`${t("editWord")} ${label}`} title={t("editWord")} onClick={onEdit}><Pencil /></Button>
        : <Button size="icon" variant="ghost" aria-label={`${t("rename")} ${label}`} title={t("rename")} onClick={() => { const v = prompt(t("newName"), label)?.trim(); if (v && v !== label) onRename(v.slice(0, 300)); }}><Pencil /></Button>}
      <Button size="icon" variant="ghost" aria-label={`${active ? t("deactivate") : t("activate")} ${label}`} title={active ? t("deactivate") : t("activate")} onClick={onToggle}>{active ? <EyeOff /> : <Eye />}</Button>
      <Button size="icon" variant="ghost" aria-label={`${t("delete")} ${label}`} title={t("delete")} onClick={() => confirm(t("delete_confirm")) && onDelete()}><Trash2 /></Button>
    </span>
  );
}

function AddForm({ fields, onAdd, children }: { fields: Array<{ key: string; label: string; className?: string }>; onAdd: (v: Record<string, string>) => void; children?: ReactNode }) {
  const { t } = useI18n();
  const ro = useContext(ReadOnly);
  const [v, setV] = useState<Record<string, string>>({});
  if (ro) return null;
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if ((v["name"] ?? "").trim()) { onAdd(Object.fromEntries(fields.map((f) => [f.key, (v[f.key] ?? "").trim()]))); setV({}); } }}>
      {fields.map((f) => <Input key={f.key} className={f.className ?? "max-w-xs"} aria-label={f.label} placeholder={f.label} value={v[f.key] ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />)}
      {children}
      <Button type="submit" variant="outline">{t("add")}</Button>
    </form>
  );
}

function Search({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  return <Input className="max-w-xs" type="search" aria-label={t("search")} placeholder={t("search")} value={value} onChange={(e) => onChange(e.target.value)} />;
}
/** "Nombres repetidos": shows only the entries whose name another entry of the same catalog also has. */
function DupToggle({ on, onChange, count }: { on: boolean; onChange: (v: boolean) => void; count: number }) {
  const { t } = useI18n();
  return <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />{t("repeatedNames")} ({count})</label>;
}
const hit = (q: string, ...texts: Array<string | null | undefined>) => !q.trim() || texts.some((x) => x && normName(x).includes(normName(q)));

/** Management units with their departments. Departments without a unit are listed under "Sin gerencia". */
function UnitsDepartments() {
  const { t } = useI18n();
  const ro = useContext(ReadOnly);
  const run = useRun();
  const { data: ref } = useSuspenseQuery(refQuery);
  const [q, setQ] = useState("");
  const [dups, setDups] = useState(false);
  const unitDup = repeatedNames(ref.units, (u) => u.name);
  const areaDup = repeatedNames(ref.areas, (a) => a.name);
  const isDupUnit = (name: string) => unitDup.has(normName(name));
  const isDupArea = (name: string) => areaDup.has(normName(name));
  const groups = [...ref.units.map((u) => ({ unit: u as (typeof ref.units)[number] | null, id: u.id, name: u.name })), { unit: null, id: "", name: t("noUnit") }];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <AddForm fields={[{ key: "name", label: t("newUnit") }]} onAdd={(v) => run(supabase.from("management_units").insert({ name: (v["name"] ?? "").slice(0, 200) }))} />
        <Search value={q} onChange={setQ} />
        <DupToggle on={dups} onChange={setDups} count={ref.units.filter((u) => isDupUnit(u.name)).length + ref.areas.filter((a) => isDupArea(a.name)).length} />
      </div>
      <Import spec={IMPORTS.units} />
      <div className="grid gap-4 md:grid-cols-2">
        {groups.map((g) => {
          const depts = ref.areas.filter((a) => (a.management_unit_id ?? "") === g.id);
          const dupUnit = !!g.unit && isDupUnit(g.name);
          const shown = depts.filter((a) => hit(q, a.name, g.name) && (!dups || dupUnit || isDupArea(a.name)));
          if (q.trim() && shown.length === 0 && !hit(q, g.name)) return null;
          if (dups && !dupUnit && shown.length === 0) return null;
          return (
            <Card key={g.id || "none"} data-testid="unit-card" data-unit={g.name}>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle className="min-w-0 text-lg">{g.name}</CardTitle>
                {g.unit && <span className="flex shrink-0 items-center gap-1">
                {ref.companiesEnabled && <select aria-label={`${t("company")} ${g.name}`} className={`${sel} max-w-40`} disabled={ro} value={g.unit.company_id ?? ""}
                  onChange={(e) => run(supabase.from("management_units").update({ company_id: e.target.value || null }).eq("id", g.id))}>
                  <option value="">{t("company")}: {ref.companies.find((c) => c.is_default)?.name ?? "—"}</option>
                  {ref.companies.filter((c) => !c.is_default && (c.active || c.id === g.unit?.company_id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>}
                <Actions label={g.unit.name} active={g.unit.active}
                  onRename={(v) => run(supabase.from("management_units").update({ name: v }).eq("id", g.id))}
                  onToggle={() => run(supabase.from("management_units").update({ active: !g.unit?.active }).eq("id", g.id))}
                  onDelete={() => run(supabase.from("management_units").delete().eq("id", g.id))} /></span>}
              </CardHeader>
              <CardContent className="space-y-2">
                {shown.map((a) => (
                  <div key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t pt-2 text-sm">
                    <span className="min-w-0 break-words">{a.name}</span>
                    <span className="flex items-center gap-1">
                      <select aria-label={`${t("unit")} ${a.name}`} className={`${sel} max-w-40`} disabled={ro} value={a.management_unit_id ?? ""}
                        onChange={(e) => { if (e.target.value) run(supabase.from("areas").update({ management_unit_id: e.target.value }).eq("id", a.id)); }}>
                        <option value="">{t("noUnit")}</option>
                        {ref.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                      <Actions label={a.name} active={a.active}
                        onRename={(v) => run(supabase.from("areas").update({ name: v.slice(0, 200) }).eq("id", a.id))}
                        onToggle={() => run(supabase.from("areas").update({ active: !a.active }).eq("id", a.id))}
                        onDelete={() => run(supabase.from("areas").delete().eq("id", a.id))} />
                    </span>
                  </div>
                ))}
                <div className="pt-2">
                  <AddForm fields={[{ key: "name", label: `${t("newArea")} · ${g.name}` }]}
                    onAdd={(v) => run(supabase.from("areas").insert({ name: (v["name"] ?? "").slice(0, 200), management_unit_id: g.id || null }))} />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The window that edits a procedure: name, code, management unit and department (update_procedure). Its internal id never changes.
 * When the unit or department changes and risks use the procedure, the administrator chooses to copy those risks into the
 * destination department's matrix (as drafts) or to remove the procedure from them.
 */
function ProcedureDialog({ proc, ref, onClose }: { proc: RefData["processes"][number]; ref: RefData; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: risks } = useQuery(risksQuery);
  const [name, setName] = useState(proc.name);
  const [code, setCode] = useState(proc.code ?? "");
  const [unit, setUnit] = useState(procUnit(ref, proc) ?? "");
  const [area, setArea] = useState(proc.area_id ?? "");
  const [action, setAction] = useState("");
  const [mustChoose, setMustChoose] = useState(false);
  const [busy, setBusy] = useState(false);
  const linked = (risks ?? []).filter((r) => r.process_ids.includes(proc.id)).length;
  const moved = area !== (proc.area_id ?? "") || unit !== (procUnit(ref, proc) ?? "");
  const ask = moved && (linked > 0 || mustChoose);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { toast.error(`${t("name")}?`); return; }
    if (ask && !action) { toast.error(t("moveChoose")); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("update_procedure", {
      p_process: proc.id, p_fields: { name: name.trim().slice(0, 300), code: code.trim(), area_id: area || null, management_unit_id: unit || null },
      ...(ask ? { p_action: action } : {}),
    });
    setBusy(false);
    if (error) {
      // Risks the list does not show (archived ones) also count: the database asks for the choice.
      if (error.message.includes("choose what to do")) { setMustChoose(true); toast.error(t("moveChoose")); } else toast.error(error.message);
      return;
    }
    const r = data && typeof data === "object" && !Array.isArray(data) ? data : {};
    toast.success(t("moveDone").replace("{c}", String(r["copied"] ?? 0)).replace("{u}", String(r["unlinked"] ?? 0)));
    await qc.invalidateQueries();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent data-testid="procedure-dialog">
        <DialogHeader><DialogTitle>{t("editProcedure")}</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="proc-code">{t("code")}</Label><Input id="proc-code" value={code} maxLength={60} onChange={(e) => setCode(e.target.value)} /><p className="text-xs text-muted-foreground">{t("codeHint")}</p></div>
          <div className="space-y-1.5"><Label htmlFor="proc-name">{t("name")}</Label><Input id="proc-name" value={name} maxLength={300} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-1.5">
            <Label htmlFor="proc-unit">{t("unit")}</Label>
            <select id="proc-unit" className={`${sel} w-full`} value={unit} onChange={(e) => { setUnit(e.target.value); if (ref.areas.find((a) => a.id === area)?.management_unit_id !== e.target.value) setArea(""); }}>
              <option value="">{t("noUnit")}</option>
              {ref.units.filter((u) => u.active || u.id === unit).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="proc-area">{t("area")}</Label>
            <select id="proc-area" className={`${sel} w-full`} value={area} onChange={(e) => { setArea(e.target.value); const u = ref.areas.find((a) => a.id === e.target.value)?.management_unit_id; if (u) setUnit(u); }}>
              <option value="">—</option>
              {ref.areas.filter((a) => (a.active || a.id === area) && (!unit || a.management_unit_id === unit)).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          {ask && (
            <fieldset className="space-y-2 rounded border border-warning bg-warning/15 p-3 text-sm" data-testid="move-choice">
              <legend className="sr-only">{t("moveChoose")}</legend>
              <p>{t("moveQuestion").replace("{n}", String(linked))}</p>
              <label className="flex items-start gap-2"><input type="radio" className="mt-1" name="move-action" checked={action === "copy"} onChange={() => setAction("copy")} />{t("moveCopy")}</label>
              <label className="flex items-start gap-2"><input type="radio" className="mt-1" name="move-action" checked={action === "unlink"} onChange={() => setAction("unlink")} />{t("moveUnlink")}</label>
            </fieldset>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" disabled={busy}>{t("saveWord")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The window that edits a risk type: its name (in the language on screen) and its code prefix. */
function RiskTypeDialog({ type, onClose }: { type: RefData["riskTypes"][number]; onClose: () => void }) {
  const { t, loc, lang } = useI18n();
  const run = useRun();
  const [name, setName] = useState(loc(type.name));
  const [prefix, setPrefix] = useState(type.code_prefix ?? "");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { toast.error(`${t("name")}?`); return; }
    const names = type.name && typeof type.name === "object" && !Array.isArray(type.name) ? type.name : {};
    await run(supabase.from("risk_types").update({ name: { ...names, [lang]: name.trim().slice(0, 200) }, code_prefix: prefix.trim().slice(0, 10) || null }).eq("id", type.id));
    onClose();
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent data-testid="risk-type-dialog">
        <DialogHeader><DialogTitle>{t("editRiskType")}</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="rt-prefix">{t("prefix")}</Label><Input id="rt-prefix" className="max-w-32" value={prefix} maxLength={10} onChange={(e) => setPrefix(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="rt-name">{t("name")}</Label><Input id="rt-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} /></div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit">{t("saveWord")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Procedures() {
  const { t } = useI18n();
  const [editing, setEditing] = useState<string | null>(null);
  const run = useRun();
  const { data: ref } = useSuspenseQuery(refQuery);
  const [q, setQ] = useState("");
  const [unit, setUnit] = useState("");
  const [area, setArea] = useState("");
  const unitName = (id: string | null) => ref.units.find((u) => u.id === id)?.name ?? "—";
  const areaName = (id: string | null) => ref.areas.find((a) => a.id === id)?.name ?? "—";
  const [noUnit, setNoUnit] = useState(false);
  const [dups, setDups] = useState(false);
  const dupNames = repeatedNames(ref.processes, (p) => p.name);
  const unitless = (p: (typeof ref.processes)[number]) => !procUnit(ref, p);
  const rows = ref.processes.filter((p) => hit(q, p.code, p.name, p.old_code, unitName(procUnit(ref, p)), areaName(p.area_id), p.source_unit)
    && (!noUnit || unitless(p)) && (!dups || dupNames.has(normName(p.name))));
  return (
    <div className="space-y-4">
      <AddForm fields={[{ key: "code", label: t("code"), className: "max-w-40" }, { key: "name", label: t("newProcess") }]}
        onAdd={(v) => {
          if (!unit && !area) { toast.error(`${t("unit")}?`); return; }
          run(supabase.from("processes").insert({ name: (v["name"] ?? "").slice(0, 300), code: v["code"] || null, management_unit_id: unit || null, area_id: area || null }));
        }}>
        <select aria-label={t("unit")} className={sel} value={unit} onChange={(e) => { setUnit(e.target.value); setArea(""); }}>
          <option value="">{t("unit")}…</option>
          {ref.units.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select aria-label={t("area")} className={sel} value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">{t("area")}…</option>
          {ref.areas.filter((a) => a.active && (!unit || a.management_unit_id === unit)).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </AddForm>
      <Import spec={IMPORTS.procedures} />
      <div className="flex flex-wrap items-center gap-3">
        <Search value={q} onChange={setQ} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={noUnit} onChange={(e) => setNoUnit(e.target.checked)} />{t("noUnit")} ({ref.processes.filter(unitless).length})</label>
        <DupToggle on={dups} onChange={setDups} count={ref.processes.filter((p) => dupNames.has(normName(p.name))).length} />
        <span className="text-sm text-muted-foreground">{t("showing")} {Math.min(rows.length, 200)} / {ref.processes.length}</span>
      </div>
      <div className="overflow-x-auto rounded border bg-card">
        <table className="w-full text-sm" data-testid="procedures-table">
          <thead className="bg-muted text-left text-muted-foreground"><tr>{[t("code"), t("name"), t("unit"), t("area")].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}<th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">{t("none")}</td></tr>}
            {rows.slice(0, 200).map((p) => (
              <tr key={p.id} className="border-t">
                <td className="whitespace-nowrap px-3 py-1.5">{p.code ?? "—"}</td>
                <td className="px-3 py-1.5">{p.name}</td>
                <td className="px-3 py-1.5">{unitless(p) ? <span data-testid="no-unit">{t("noUnit")}{p.source_unit && <span className="block text-xs text-muted-foreground">{t("sourceUnit")}: {p.source_unit}</span>}</span> : unitName(procUnit(ref, p))}</td>
                <td className="px-3 py-1.5">{areaName(p.area_id)}</td>
                <td className="px-3 py-1.5"><span className="flex justify-end"><Actions label={p.name} active={p.active} onEdit={() => setEditing(p.id)}
                  onRename={(v) => run(supabase.from("processes").update({ name: v }).eq("id", p.id))}
                  onToggle={() => run(supabase.from("processes").update({ active: !p.active }).eq("id", p.id))}
                  onDelete={() => run(supabase.from("processes").delete().eq("id", p.id))} /></span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(() => { const p = ref.processes.find((x) => x.id === editing); return p ? <ProcedureDialog key={p.id} proc={p} ref={ref} onClose={() => setEditing(null)} /> : null; })()}
    </div>
  );
}

function RiskTypes() {
  const { t, loc } = useI18n();
  const [editing, setEditing] = useState<string | null>(null);
  const ro = useContext(ReadOnly);
  const run = useRun();
  const { data: ref } = useSuspenseQuery(refQuery);
  const [dups, setDups] = useState(false);
  const dupNames = repeatedNames(ref.riskTypes, (x) => loc(x.name));
  const isDup = (x: (typeof ref.riskTypes)[number]) => dupNames.has(normName(loc(x.name)));
  return (
    <div className="max-w-2xl space-y-3">
      <DupToggle on={dups} onChange={setDups} count={ref.riskTypes.filter(isDup).length} />
      <AddForm fields={[{ key: "prefix", label: t("prefix"), className: "max-w-24" }, { key: "name", label: t("riskType") }]}
        onAdd={(v) => run(supabase.from("risk_types").insert({ name: { es: v["name"] ?? "", en: v["name"] ?? "" }, code_prefix: v["prefix"] || null, sort_order: ref.riskTypes.length + 1 }))} />
      <div className="rounded border bg-card">
        {ref.riskTypes.filter((x) => !dups || isDup(x)).map((x) => (
          <div key={x.id} className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-2 border-t px-3 py-1.5 text-sm first:border-0">
            <span className="font-mono text-muted-foreground">{x.code_prefix ?? "—"}</span>
            <span>{loc(x.name)}</span>
            <Actions label={loc(x.name)} active={x.active} onEdit={() => setEditing(x.id)} onRename={() => undefined}
              onToggle={() => run(supabase.from("risk_types").update({ active: !x.active }).eq("id", x.id))}
              onDelete={() => run(supabase.from("risk_types").delete().eq("id", x.id))} />
          </div>
        ))}
      </div>
      {(() => { const x = ref.riskTypes.find((y) => y.id === editing); return x && !ro ? <RiskTypeDialog key={x.id} type={x} onClose={() => setEditing(null)} /> : null; })()}
    </div>
  );
}

function EventTypes() {
  const { t, loc } = useI18n();
  const run = useRun();
  const { data: ref } = useSuspenseQuery(refQuery);
  const [q, setQ] = useState("");
  const l2s = ref.eventTypes.filter((e) => e.level === 2);
  const l3s = ref.eventTypes.filter((e) => e.level === 3);
  const [dups, setDups] = useState(false);
  // A name counts as repeated when another event type of the same level has it.
  const dup2 = repeatedNames(l2s, (e) => e.name);
  const dup3 = repeatedNames(l3s, (e) => e.name);
  const isDup = (e: (typeof ref.eventTypes)[number]) => (e.level === 2 ? dup2 : dup3).has(normName(e.name));
  const keep2 = (e2: (typeof ref.eventTypes)[number]) => !dups || isDup(e2) || l3s.some((e3) => e3.parent_id === e2.id && isDup(e3));
  const actions = (e: (typeof ref.eventTypes)[number]) => (
    <Actions label={e.name} active={e.active}
      onRename={(v) => run(supabase.from("event_types").update({ name: v }).eq("id", e.id))}
      onToggle={() => run(supabase.from("event_types").update({ active: !e.active }).eq("id", e.id))}
      onDelete={() => run(supabase.from("event_types").delete().eq("id", e.id))} />
  );
  const fields = (label: string) => [{ key: "code", label: `${t("code")} · ${label}`, className: "max-w-40" }, { key: "name", label: `${t("name")} · ${label}` }];
  return (
    <div className="space-y-4">
      <Import spec={IMPORTS.eventTypes} />
      <div className="flex flex-wrap items-center gap-3">
        <Search value={q} onChange={setQ} />
        <DupToggle on={dups} onChange={setDups} count={ref.eventTypes.filter(isDup).length} />
      </div>
      <div className="space-y-2" data-testid="event-tree">
        {ref.riskCategories.map((c) => {
          const mine = l2s.filter((e) => e.parent_category_id === c.id);
          const visible = mine.filter((e2) => keep2(e2) && (hit(q, loc(c.name), codeName(e2)) || l3s.some((e3) => e3.parent_id === e2.id && hit(q, codeName(e3)))));
          if (q.trim() && visible.length === 0 && !hit(q, loc(c.name))) return null;
          if (dups && visible.length === 0) return null;
          return (
            <details key={c.id} open className="rounded border bg-card p-3 text-sm">
              <summary className="cursor-pointer font-medium">{loc(c.name)} <span className="font-normal text-muted-foreground">({mine.length})</span></summary>
              <div className="mt-2 space-y-2 pl-4">
                {visible.map((e2) => (
                  <div key={e2.id} className="border-t pt-2">
                    <div className="flex items-center justify-between gap-2"><span className="min-w-0"><span className="font-mono text-muted-foreground">{e2.code}</span> {e2.name}</span>{actions(e2)}</div>
                    <div className="space-y-1 pl-6">
                      {l3s.filter((e3) => e3.parent_id === e2.id && (!dups || isDup(e3)) && (hit(q, codeName(e3)) || hit(q, loc(c.name), codeName(e2)))).map((e3) => (
                        <div key={e3.id} className="flex items-center justify-between gap-2"><span className="min-w-0"><span className="font-mono text-muted-foreground">{e3.code}</span> {e3.name}</span>{actions(e3)}</div>
                      ))}
                      <AddForm fields={fields(`${t("eventL3")} (${e2.code})`)} onAdd={(v) => run(supabase.from("event_types").insert({ level: 3, code: (v["code"] ?? "").slice(0, 30), name: (v["name"] ?? "").slice(0, 300), parent_id: e2.id }))} />
                    </div>
                  </div>
                ))}
                <div className="border-t pt-2">
                  <AddForm fields={fields(`${t("eventL2")} (${loc(c.name)})`)} onAdd={(v) => run(supabase.from("event_types").insert({ level: 2, code: (v["code"] ?? "").slice(0, 30), name: (v["name"] ?? "").slice(0, 300), parent_category_id: c.id }))} />
                </div>
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}

function Factors() {
  const { t } = useI18n();
  const run = useRun();
  const { data: ref } = useSuspenseQuery(refQuery);
  const [dups, setDups] = useState(false);
  const dupNames = repeatedNames(ref.factors, (x) => x.name);
  const isDup = (x: { name: string }) => dupNames.has(normName(x.name));
  return (
    <div className="max-w-2xl space-y-3">
      <DupToggle on={dups} onChange={setDups} count={ref.factors.filter(isDup).length} />
      <AddForm fields={[{ key: "name", label: t("factor") }]} onAdd={(v) => run(supabase.from("risk_factors").insert({ name: (v["name"] ?? "").slice(0, 200), sort_order: ref.factors.length + 1 }))} />
      <div className="rounded border bg-card">
        {ref.factors.filter((x) => !dups || isDup(x)).map((x) => (
          <div key={x.id} className="flex items-center justify-between gap-2 border-t px-3 py-1.5 text-sm first:border-0">
            <span>{x.name}</span>
            <Actions label={x.name} active={x.active}
              onRename={(v) => run(supabase.from("risk_factors").update({ name: v }).eq("id", x.id))}
              onToggle={() => run(supabase.from("risk_factors").update({ active: !x.active }).eq("id", x.id))}
              onDelete={() => run(supabase.from("risk_factors").delete().eq("id", x.id))} />
          </div>
        ))}
      </div>
    </div>
  );
}

function BusinessLines() {
  const { t } = useI18n();
  const run = useRun();
  const { data: ref } = useSuspenseQuery(refQuery);
  const [q, setQ] = useState("");
  const [dups, setDups] = useState(false);
  const dupNames = repeatedNames(ref.businessLines, (x) => x.name);
  const isDup = (x: { name: string }) => dupNames.has(normName(x.name));
  return (
    <div className="max-w-3xl space-y-3">
      <AddForm fields={[{ key: "name", label: t("businessLine") }, { key: "description", label: t("description") }]}
        onAdd={(v) => run(supabase.from("business_lines").insert({ name: (v["name"] ?? "").slice(0, 200), description: v["description"] || null }))} />
      <Import spec={IMPORTS.businessLines} />
      <div className="flex flex-wrap items-center gap-3">
        <Search value={q} onChange={setQ} />
        <DupToggle on={dups} onChange={setDups} count={ref.businessLines.filter(isDup).length} />
      </div>
      <div className="rounded border bg-card">
        {ref.businessLines.length === 0 && <p className="px-3 py-4 text-center text-sm text-muted-foreground">{t("none")}</p>}
        {ref.businessLines.filter((x) => hit(q, x.name, x.description) && (!dups || isDup(x))).map((x) => (
          <div key={x.id} className="flex items-center justify-between gap-2 border-t px-3 py-1.5 text-sm first:border-0">
            <span className="min-w-0">{x.name}{x.description && <span className="block text-xs text-muted-foreground">{x.description}</span>}</span>
            <Actions label={x.name} active={x.active}
              onRename={(v) => run(supabase.from("business_lines").update({ name: v }).eq("id", x.id))}
              onToggle={() => run(supabase.from("business_lines").update({ active: !x.active }).eq("id", x.id))}
              onDelete={() => run(supabase.from("business_lines").delete().eq("id", x.id))} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Companies of the group. A new one starts with a copy of another company's scale set (create_company). */
function Companies() {
  const { t } = useI18n();
  const ro = useContext(ReadOnly);
  const run = useRun();
  const { data: ref } = useSuspenseQuery(refQuery);
  const [name, setName] = useState("");
  const [copy, setCopy] = useState("");
  return (
    <div className="max-w-2xl space-y-3">
      {!ro && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; void run(supabase.rpc("create_company", { p_name: name.trim().slice(0, 200), ...(copy ? { p_copy_from: copy } : {}) })); setName(""); }}>
          <Input className="max-w-xs" aria-label={t("newCompany")} placeholder={t("newCompany")} value={name} onChange={(e) => setName(e.target.value)} />
          <select aria-label={t("copyScaleFrom")} className={sel} value={copy} onChange={(e) => setCopy(e.target.value)}>
            {ref.companies.map((c) => <option key={c.id} value={c.is_default ? "" : c.id}>{t("copyScaleFrom")}: {c.name}</option>)}
          </select>
          <Button type="submit" variant="outline">{t("add")}</Button>
        </form>
      )}
      <p className="text-sm text-muted-foreground">{t("companiesHint")}</p>
      <div className="rounded border bg-card" data-testid="companies">
        {ref.companies.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-2 border-t px-3 py-1.5 text-sm first:border-0">
            <span>{c.name}{c.is_default && <span className="ml-2 rounded border px-1.5 text-xs text-muted-foreground">{t("defaultCompany")}</span>}{!c.active && <span className="ml-2 rounded border border-dashed px-1.5 text-xs text-muted-foreground">{t("inactive")}</span>}</span>
            {!ro && (
              <span className="flex shrink-0 items-center">
                <Button size="icon" variant="ghost" aria-label={`${t("rename")} ${c.name}`} title={t("rename")} onClick={() => { const v = prompt(t("newName"), c.name)?.trim(); if (v && v !== c.name) void run(supabase.from("companies").update({ name: v.slice(0, 200) }).eq("id", c.id)); }}><Pencil /></Button>
                {!c.is_default && <Button size="icon" variant="ghost" aria-label={`${c.active ? t("deactivate") : t("activate")} ${c.name}`} title={c.active ? t("deactivate") : t("activate")} onClick={() => run(supabase.from("companies").update({ active: !c.active }).eq("id", c.id))}>{c.active ? <EyeOff /> : <Eye />}</Button>}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

const SECTIONS: Array<{ key: string; label: TKey }> = [
  { key: "companies", label: "companies" }, { key: "units", label: "areasProcesses" }, { key: "procedures", label: "procedures" }, { key: "riskTypes", label: "riskTypes" },
  { key: "eventTypes", label: "eventTypes" }, { key: "factors", label: "factors" }, { key: "businessLines", label: "businessLines" },
  { key: "roCatalogs", label: "roCatalogs" }, { key: "roMap", label: "roMap" },
];

/** The "Catálogos" admin tab: one catalog at a time, each with search, add, rename, deactivate and (where it has one) CSV import. */
export function Catalogs() {
  const { t } = useI18n();
  const [section, setSection] = useState("units");
  const { data: ref } = useSuspenseQuery(refQuery);
  // Companies are shown only where the organization rates each company with its own scales.
  const sections = SECTIONS.filter((s) => s.key !== "companies" || ref.companiesEnabled);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1">
        {sections.map((s) => <Button key={s.key} size="sm" variant={section === s.key ? "default" : "outline"} onClick={() => setSection(s.key)}>{t(s.label)}</Button>)}
      </div>
      {section === "companies" && ref.companiesEnabled && <Companies />}
      {section === "units" && <UnitsDepartments />}
      {section === "procedures" && <Procedures />}
      {section === "riskTypes" && <RiskTypes />}
      {section === "eventTypes" && <EventTypes />}
      {section === "factors" && <Factors />}
      {section === "businessLines" && <BusinessLines />}
      {section === "roCatalogs" && <RoCatalogs />}
      {section === "roMap" && <RoEquivalences />}
    </div>
  );
}
