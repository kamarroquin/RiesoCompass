import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { normName } from "@/lib/catalogs";
import { eventsQuery, roCatalogQuery } from "@/lib/queries";
import { roEntries } from "@/lib/ro";
import { netLoss, type RoEvent } from "@/lib/ro-report";

const sel = "h-9 w-full rounded border bg-card px-2 text-sm disabled:opacity-60";

/** The BDD RO data of one event. Fields that depend on another choice are off until it is made. */
export function EventFields({ value, onChange, onRemove, number, riskId, disabled }: { value: RoEvent; onChange: (e: RoEvent) => void; onRemove: () => void; number: number; riskId: string; disabled: boolean }) {
  const { t, money } = useI18n();
  const { data: catalog } = useQuery(roCatalogQuery);
  const { data: alerts } = useQuery(eventsQuery);
  const [cityQ, setCityQ] = useState("");
  if (!catalog) return null;
  const set = (patch: Partial<RoEvent>) => onChange({ ...value, ...patch });
  const id = (f: string) => `ev-${value.key}-${f}`;
  const options = (kind: Parameters<typeof roEntries>[1], current: string) => roEntries(catalog, kind).filter((x) => x.active || x.code === current);
  const groups = roEntries(catalog, "municipality_group");
  const lineGroups = roEntries(catalog, "business_line_group");
  const cities = options("municipality", value.municipality).filter((c) => !cityQ.trim() || c.code === value.municipality || normName(`${c.code} ${c.label} ${groups.find((g) => g.code === c.parent_code)?.label ?? ""}`).includes(normName(cityQ)));
  const loss = Number(value.gross) > 0;
  const num = (f: "gross" | "recovered_cover" | "recovered_other", label: string, off = false) => (
    <div className="space-y-1.5"><Label htmlFor={id(f)}>{label}</Label>
      <Input id={id(f)} inputMode="decimal" disabled={disabled || off} value={value[f]} onChange={(e) => set({ [f]: e.target.value.replace(/[^\d.]/g, "").replace(/(\.\d{0,2}).*$/, "$1") })} /></div>
  );
  const date = (f: "occurred_on" | "discovered_on" | "booked_on", label: string) => (
    <div className="space-y-1.5"><Label htmlFor={id(f)}>{label}</Label><Input id={id(f)} type="date" disabled={disabled} value={value[f]} onChange={(e) => set({ [f]: e.target.value })} /></div>
  );
  // Alerts not tied to another risk. Choosing one fills what is still empty; the rest is the reporter's.
  const candidates = (alerts ?? []).filter((e) => !e.risk_id || e.risk_id === riskId);
  function pickAlert(alertId: string) {
    const a = candidates.find((e) => e.id === alertId);
    set({ alert_id: alertId, ...(a ? { description: value.description || a.description.slice(0, 100), occurred_on: value.occurred_on || (a.date_known ? a.occurred_on : "") } : {}) });
  }
  return (
    <fieldset className="space-y-3 rounded border bg-card p-4" data-testid="ro-event">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium">{t("eventWord")} {number}</p>
        {!disabled && <Button type="button" size="sm" variant="ghost" onClick={() => { if (confirm(t("roEventRemove"))) onRemove(); }}>{t("removeWord")}</Button>}
      </div>
      {candidates.length > 0 && (
        <div className="space-y-1.5"><Label htmlFor={id("alert")}>{t("roAlert")}</Label>
          <select id={id("alert")} className={sel} disabled={disabled} value={value.alert_id} onChange={(e) => pickAlert(e.target.value)}>
            <option value="">{t("roNoAlert")}</option>
            {candidates.map((e) => <option key={e.id} value={e.id}>{e.date_known ? e.occurred_on : t("dateUnknown")} · {e.description.slice(0, 90)}</option>)}
          </select></div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor={id("desc")}>{t("roDescription")}</Label>
        <Input id={id("desc")} maxLength={100} disabled={disabled} value={value.description} onChange={(e) => set({ description: e.target.value })} />
        <p className="text-xs text-muted-foreground">{value.description.length}/100</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">{date("occurred_on", t("roOccurred"))}{date("discovered_on", t("roDiscovered"))}{date("booked_on", `${t("roBooked")} ${loss ? "" : t("optional")}`)}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor={id("proc")}>{t("roProcessCode")}</Label>
          <select id={id("proc")} className={sel} disabled={disabled} value={value.process_code} onChange={(e) => set({ process_code: e.target.value, process_other: e.target.value === "15" ? value.process_other : "" })}>
            <option value="">{t("choose")}</option>{options("process", value.process_code).map((x) => <option key={x.code} value={x.code}>{x.code} · {x.label}</option>)}</select></div>
        <div className="space-y-1.5"><Label htmlFor={id("proc-other")}>{t("roProcessOther")}</Label><Input id={id("proc-other")} maxLength={200} disabled={disabled || value.process_code !== "15"} value={value.process_other} onChange={(e) => set({ process_other: e.target.value })} /></div>
        <div className="space-y-1.5"><Label htmlFor={id("city")}>{t("roCity")}</Label>
          <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
            <Input type="search" aria-label={`${t("search")} ${t("roCity")}`} placeholder={t("search")} disabled={disabled} value={cityQ} onChange={(e) => setCityQ(e.target.value)} />
            <select id={id("city")} className={sel} disabled={disabled} value={value.municipality} onChange={(e) => set({ municipality: e.target.value })}>
              <option value="">{t("choose")}</option>
              {groups.map((g) => { const list = cities.filter((c) => c.parent_code === g.code); return list.length ? <optgroup key={g.code} label={`${g.code} · ${g.label}`}>{list.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}</optgroup> : null; })}
            </select></div></div>
        <div className="space-y-1.5"><Label htmlFor={id("line")}>{t("roLineCode")}</Label>
          <select id={id("line")} className={sel} disabled={disabled} value={value.line_code} onChange={(e) => set({ line_code: e.target.value })}>
            <option value="">{t("choose")}</option>
            {lineGroups.map((g) => <optgroup key={g.code} label={`${g.code} · ${g.label}`}>{options("business_line", value.line_code).filter((x) => x.parent_code === g.code).map((x) => <option key={x.code} value={x.code}>{x.code} · {x.label}</option>)}</optgroup>)}
          </select></div>
        <div className="space-y-1.5"><Label htmlFor={id("assoc")}>{t("roAssociated")}</Label>
          <select id={id("assoc")} className={sel} disabled={disabled} value={value.associated_risk} onChange={(e) => set({ associated_risk: e.target.value, associated_other: e.target.value === "8" ? value.associated_other : "" })}>
            <option value="">{t("choose")}</option>{options("associated_risk", value.associated_risk).map((x) => <option key={x.code} value={x.code}>{x.code} · {x.label}</option>)}</select></div>
        <div className="space-y-1.5"><Label htmlFor={id("assoc-other")}>{t("roAssociatedOther")}</Label><Input id={id("assoc-other")} maxLength={200} disabled={disabled || value.associated_risk !== "8"} value={value.associated_other} onChange={(e) => set({ associated_other: e.target.value })} /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="space-y-1.5"><Label htmlFor={id("cur")}>{t("roCurrencyWord")}</Label>
          <select id={id("cur")} className={sel} disabled={disabled} value={value.currency} onChange={(e) => set({ currency: e.target.value })}>{options("currency", value.currency).map((x) => <option key={x.code} value={x.code}>{x.code} · {x.label}</option>)}</select></div>
        {num("gross", t("roGross"))}{num("recovered_cover", t("roCover"), !loss)}{num("recovered_other", t("roOther"), !loss)}
      </div>
      <p className="text-sm">{t("roNet")}: <b data-testid="ro-net">{money(netLoss(value))}</b></p>
      <div className="grid items-end gap-3 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={disabled || !loss} checked={value.has_account && loss} onChange={(e) => set({ has_account: e.target.checked, account: e.target.checked ? value.account : "" })} />{t("roHasAccount")}</label>
        <div className="space-y-1.5"><Label htmlFor={id("acc")}>{t("roAccount")}</Label><Input id={id("acc")} maxLength={60} disabled={disabled || !loss || !value.has_account} value={value.account} onChange={(e) => set({ account: e.target.value })} /></div>
      </div>
    </fieldset>
  );
}
