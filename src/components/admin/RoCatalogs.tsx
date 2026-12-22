import { useContext, useState } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Eye, EyeOff, Pencil } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n, type TKey } from "@/lib/i18n";
import { refQuery, roCatalogQuery, roLineMapQuery } from "@/lib/queries";
import { normName } from "@/lib/catalogs";
import { RO_FACTORS, RO_VIEWS, roEntries, type RoKind } from "@/lib/ro";
import { ReadOnly } from "./readOnly";

const sel = "h-9 rounded border bg-card px-2 text-sm";
const KIND_LABEL: Record<RoKind, TKey> = {
  process: "roProcess", associated_risk: "roAssociatedRisk", business_line_group: "roLineGroup", business_line: "roLine",
  municipality_group: "roMunicipalityGroup", municipality: "roMunicipality", currency: "roCurrency",
};

function useSave() {
  const qc = useQueryClient();
  const { t } = useI18n();
  return async (p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p;
    if (error) toast.error(error.message); else toast.success(t("saved"));
    await qc.invalidateQueries({ queryKey: ["ro"] });
    await qc.invalidateQueries({ queryKey: ["ref"] });
  };
}

/** The BDD RO codes supplied by GAR. Codes are fixed; administrators correct descriptions and deactivate entries. */
export function RoCatalogs() {
  const { t } = useI18n();
  const ro = useContext(ReadOnly);
  const save = useSave();
  const { data: catalog, error } = useQuery(roCatalogQuery);
  const [kind, setKind] = useState<RoKind>("process");
  const [q, setQ] = useState("");
  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (!catalog) return null;
  const parentKind = RO_VIEWS[kind];
  const parents = parentKind ? roEntries(catalog, parentKind) : [];
  const match = (...texts: string[]) => !q.trim() || texts.some((x) => normName(x).includes(normName(q)));
  const rows = roEntries(catalog, kind).filter((x) => {
    const p = parents.find((y) => y.code === x.parent_code);
    return match(x.code, x.label, p?.code ?? "", p?.label ?? "");
  });
  return (
    <div className="max-w-3xl space-y-3" data-testid="ro-catalogs">
      <p className="text-sm text-muted-foreground">{t("roCatalogsHint")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label={t("roCatalogs")} className={sel} value={kind} onChange={(e) => { setKind(e.target.value as RoKind); setQ(""); }}>
          {(Object.keys(RO_VIEWS) as RoKind[]).map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])} ({roEntries(catalog, k).length})</option>)}
        </select>
        <Input className="max-w-xs" type="search" aria-label={t("roSearch")} placeholder={t("roSearch")} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="rounded border bg-card">
        {rows.length === 0 && <p className="px-3 py-4 text-center text-sm text-muted-foreground">{t("none")}</p>}
        {rows.map((x, i) => {
          const p = parents.find((y) => y.code === x.parent_code);
          return (
            <div key={x.id} className="border-t first:border-0">
              {p && p.code !== rows[i - 1]?.parent_code && <p className="bg-muted px-3 py-1.5 text-sm font-medium"><span className="font-mono text-muted-foreground">{p.code}</span> {p.label}</p>}
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm" data-testid="ro-entry" data-code={x.code}>
                <span className="min-w-0"><span className="font-mono text-muted-foreground">{x.code}</span> {x.label}</span>
                <span className="flex shrink-0 items-center">
                  {!x.active && <span className="mr-1 rounded border border-dashed px-1.5 text-xs text-muted-foreground">{t("inactive")}</span>}
                  {!ro && <>
                    <Button size="icon" variant="ghost" aria-label={`${t("rename")} ${x.code} ${x.label}`} title={t("rename")}
                      onClick={() => { const v = prompt(`${x.code} · ${t("newName")}`, x.label)?.trim(); if (v && v !== x.label) void save(supabase.from("ro_catalog").update({ label: v.slice(0, 300) }).eq("id", x.id)); }}><Pencil /></Button>
                    <Button size="icon" variant="ghost" aria-label={`${x.active ? t("deactivate") : t("activate")} ${x.code} ${x.label}`} title={x.active ? t("deactivate") : t("activate")}
                      onClick={() => void save(supabase.from("ro_catalog").update({ active: !x.active }).eq("id", x.id))}>{x.active ? <EyeOff /> : <Eye />}</Button>
                  </>}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Equivalences from the organization's own business lines and risk factors to the BDD RO codes. */
export function RoEquivalences() {
  const { t } = useI18n();
  const ro = useContext(ReadOnly);
  const save = useSave();
  const { data: ref } = useSuspenseQuery(refQuery);
  const { data: catalog, error } = useQuery(roCatalogQuery);
  const { data: map, error: mapError } = useQuery(roLineMapQuery);
  const [pending, setPending] = useState(false);
  if (error || mapError) return <p className="text-sm text-destructive">{(error ?? mapError)?.message}</p>;
  if (!catalog || !map) return null;
  const lines = roEntries(catalog, "business_line");
  const groups = roEntries(catalog, "business_line_group");
  const mapped = new Map(map.map((m) => [m.business_line_id, m]));
  const shownLines = ref.businessLines.filter((b) => b.active || mapped.has(b.id));
  const shownFactors = ref.factors.filter((f) => f.active || f.ro_code);
  const missing = shownLines.filter((b) => !mapped.has(b.id)).length + shownFactors.filter((f) => !f.ro_code).length;
  const status = (code: string | null | undefined, auto?: boolean) => code
    ? <span className="text-xs text-muted-foreground">{auto ? t("roAuto") : ""}</span>
    : <span className="rounded border border-warning bg-warning/15 px-1.5 text-xs">{t("roPending")}</span>;
  const row = "grid items-center gap-2 border-t px-3 py-2 text-sm first:border-0 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)]";
  return (
    <div className="max-w-4xl space-y-4" data-testid="ro-equivalences">
      <p className="text-sm text-muted-foreground">{t("roMapHint")}</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} />{t("roOnlyPending")} ({missing})</label>
      <section className="space-y-2">
        <h3 className="text-base">{t("businessLines")}</h3>
        <div className="rounded border bg-card">
          {shownLines.length === 0 && <p className="px-3 py-4 text-center text-sm text-muted-foreground">{t("none")}</p>}
          {shownLines.filter((b) => !pending || !mapped.has(b.id)).map((b) => {
            const m = mapped.get(b.id);
            return (
              <div key={b.id} className={row} data-testid="ro-line" data-name={b.name}>
                <span>{b.name}</span>{status(m?.code, m?.auto)}
                <select aria-label={`${t("roCode")} ${b.name}`} className={`${sel} w-full`} disabled={ro} value={m?.code ?? ""}
                  onChange={(e) => void save(e.target.value
                    ? supabase.from("ro_business_line_map").upsert({ business_line_id: b.id, organization_id: b.organization_id, code: e.target.value })
                    : supabase.from("ro_business_line_map").delete().eq("business_line_id", b.id))}>
                  <option value="">{t("roNoCode")}</option>
                  {groups.map((g) => (
                    <optgroup key={g.code} label={`${g.code} · ${g.label}`}>
                      {lines.filter((l) => l.parent_code === g.code && (l.active || l.code === m?.code)).map((l) => <option key={l.code} value={l.code}>{l.code} · {l.label}</option>)}
                    </optgroup>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      </section>
      <section className="space-y-2">
        <h3 className="text-base">{t("factors")}</h3>
        <div className="rounded border bg-card">
          {shownFactors.filter((f) => !pending || !f.ro_code).map((f) => (
            <div key={f.id} className={row} data-testid="ro-factor" data-name={f.name}>
              <span>{f.name}</span>{status(f.ro_code)}
              <select aria-label={`${t("roCode")} ${f.name}`} className={`${sel} w-full`} disabled={ro} value={f.ro_code ?? ""}
                onChange={(e) => void save(supabase.from("risk_factors").update({ ro_code: e.target.value || null }).eq("id", f.id))}>
                <option value="">{t("roNoCode")}</option>
                {RO_FACTORS.map(([code, key]) => <option key={code} value={code}>{code} · {t(key)}</option>)}
              </select>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
