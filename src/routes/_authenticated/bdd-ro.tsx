import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { MovementEvidence } from "@/components/evidence/Evidence";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { meQuery, risksQuery, roRecordsQuery } from "@/lib/queries";
import { exportName, exportRows, matchesRecord, procedures, R1_COLUMNS, R2_COLUMNS, recordTotals, snap, type RoFilter, type RoRecord } from "@/lib/ro-records";
import { buildXlsx, downloadFile, XLSX_TYPE } from "@/lib/xlsx";

/** In the address, no year means the latest one with records and "all" means the whole history. */
type Search = { [K in keyof RoFilter]: RoFilter[K] };
const KEYS = ["year", "month", "class", "unit", "proc", "q"] as const;
const PAGE = 50;

export const Route = createFileRoute("/_authenticated/bdd-ro")({
  head: () => ({ meta: [{ title: "BDD RO — PRISMA Risk CHN" }, { name: "description", content: "Base de datos de eventos de riesgo operativo." }] }),
  // The router reads "2026" in an address as a number.
  validateSearch: (s: Record<string, unknown>): Search => Object.fromEntries(KEYS.flatMap((k) => { const v = s[k]; return (typeof v === "string" && v) || typeof v === "number" ? [[k, k === "month" ? String(v).padStart(2, "0") : String(v)]] : []; })),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(roRecordsQuery), context.queryClient.ensureQueryData(risksQuery)]),
  component: Records,
});

function Records() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: records } = useSuspenseQuery(roRecordsQuery);
  const { data: risks } = useSuspenseQuery(risksQuery);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<RoRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const years = [...new Set(records.map((r) => r.period.slice(0, 4)))].sort().reverse();
  const year = search.year === "all" ? undefined : (search.year ?? years[0]);
  const filter: RoFilter = { ...search, year, month: year ? search.month : undefined };
  const rows = records.filter((r) => matchesRecord(r, filter));
  const totals = recordTotals(rows);
  const last = Math.max(0, Math.ceil(rows.length / PAGE) - 1), at = Math.min(page, last);
  const set = (patch: Search) => { setPage(0); void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true }); };
  const names = (of: (r: RoRecord) => string[]) => [...new Set(records.flatMap(of))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const months = Array.from({ length: 12 }, (_, i) => { const n = String(i + 1).padStart(2, "0"), s = new Intl.DateTimeFormat(lang === "es" ? "es-GT" : "en-US", { month: "long", timeZone: "UTC" }).format(Date.UTC(2026, i, 1)); return [n, `${n}. ${s.charAt(0).toUpperCase()}${s.slice(1)}`] as const; });
  const money = (n: number | null) => (n === null ? "—" : new Intl.NumberFormat(lang === "es" ? "es-GT" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n));
  const day = (v: string) => v.split("-").reverse().join("/");

  // Each file takes its own class whatever the class filter says, from the records as they are now.
  const exportFilter = { ...filter, class: undefined };
  const inFile = recordTotals(records.filter((r) => matchesRecord(r, exportFilter)));
  async function download(kind: "R1" | "R2") {
    setBusy(true);
    try {
      const fresh = (await qc.fetchQuery(roRecordsQuery)).filter((r) => matchesRecord(r, exportFilter));
      const { columns, rows: body } = exportRows(fresh, kind);
      if (body.length === 0) { toast.error(t("bdExportNone").replace("{c}", kind === "R1" ? "OC" : "PT").replace("{k}", kind)); return; }
      const file = exportName(kind, exportFilter);
      downloadFile(buildXlsx(kind, columns, body) as BlobPart, file, XLSX_TYPE);
      toast.success(t("bdExported").replace("{f}", file).replace("{n}", String(body.length)));
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  const sel = "h-9 max-w-64 rounded border bg-card px-2 text-sm";
  const pick = (key: "unit" | "proc", label: string, options: string[]) => <select aria-label={label} className={sel} value={search[key] ?? ""} onChange={(e) => set({ [key]: e.target.value || undefined })}><option value="">{label}: {t(key === "proc" ? "allTypes" : "all")}</option>{options.map((x) => <option key={x} value={x}>{x}</option>)}</select>;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-3xl"><h1 className="text-3xl">{t("bdTitle")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("bdIntro")}{!me.isStaff && ` ${t("bdIntroOwn")}`}</p></div>
        <div className="flex flex-wrap gap-2">{(["R1", "R2"] as const).map((k) => <Button key={k} variant="outline" disabled={busy} onClick={() => void download(k)}><FileSpreadsheet />{t("bdExport").replace("{k}", k)} ({k === "R1" ? `${inFile.oc} OC` : `${inFile.pt} PT`})</Button>)}</div>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Input aria-label={t("search")} placeholder={t("bdSearch")} className="h-9 w-64" value={search.q ?? ""} onChange={(e) => set({ q: e.target.value || undefined })} />
          <select aria-label={t("bdYear")} className={sel} value={year ?? "all"} onChange={(e) => set({ year: e.target.value, ...(e.target.value === "all" ? { month: undefined } : {}) })}><option value="all">{t("bdAllYears")}</option>{[...new Set([...years, ...(year ? [year] : [])])].map((y) => <option key={y} value={y}>{y}</option>)}</select>
          <select aria-label={t("bdMonth")} className={sel} disabled={!year} value={filter.month ?? ""} onChange={(e) => set({ month: e.target.value || undefined })}><option value="">{t("bdAllMonths")}</option>{months.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
          <select aria-label={t("bdClass")} className={sel} value={search.class ?? ""} onChange={(e) => set({ class: e.target.value || undefined })}><option value="">{t("bdClass")}: {t("all")}</option><option value="OC">{t("bdEvents")}</option><option value="PT">{t("bdNoEvents")}</option></select>
          {pick("unit", t("unit"), names((r) => [snap(r, "gerencia")]))}
          {pick("proc", t("bdProc"), names((r) => procedures(r).map((p) => p.name)))}
          {Object.keys(search).length > 0 && <Button variant="ghost" onClick={() => { setPage(0); void navigate({ to: ".", search: {}, replace: true }); }}>{t("bdClear")}</Button>}
        </div>
        <p className="text-xs text-muted-foreground">{t("bdExportHint")}</p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="bd-totals">
        {([[t("bdEvents"), totals.oc], [t("bdNoEvents"), totals.pt]] as const).map(([k, v]) => <div key={k} className="rounded border bg-card p-4"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="font-display text-3xl">{v}</dd></div>)}
        {([[t("bdNational"), totals.national], [t("bdForeign"), totals.foreign]] as const).map(([k, v]) => <div key={k} className="rounded border bg-card p-4"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-sm">{t("bdGross")}: <b className="text-base">{money(v.gross)}</b><br />{t("bdNet")}: <b className="text-base">{money(v.net)}</b></dd></div>)}
      </dl>
      <p className="text-xs text-muted-foreground">{t("bdMoneyNote")}</p>
      <div className="overflow-x-auto rounded border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-muted-foreground"><tr>{[t("code"), t("bdPeriod"), t("unit"), t("risk"), t("bdDescription"), t("roOccurred"), t("roCurrencyWord")].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}{[t("bdGross"), t("bdNet")].map((h) => <th key={h} className="px-3 py-2 text-right font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">{t(records.length === 0 ? "bdEmpty" : "none")}</td></tr>}
            {rows.slice(at * PAGE, (at + 1) * PAGE).map((r) => (
              <tr key={r.id} className="border-t align-top hover:bg-muted/50" data-testid="bd-row">
                <td className="whitespace-nowrap px-3 py-2"><button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => setOpen(r)}>{r.code}</button></td>
                <td className="whitespace-nowrap px-3 py-2">{snap(r, "mes")} {snap(r, "anio")}</td>
                <td className="px-3 py-2">{snap(r, "gerencia") || "—"}<span className="block text-xs text-muted-foreground">{snap(r, "departamento")}</span></td>
                <td className="max-w-xs px-3 py-2"><span className="text-muted-foreground">{snap(r, "riesgo_codigo")}</span> {snap(r, "riesgo")}</td>
                <td className="max-w-xs px-3 py-2">{snap(r, "descripcion") || "—"}</td>
                <td className="whitespace-nowrap px-3 py-2">{day(snap(r, "fecha_ocurrencia")) || "—"}</td>
                <td className="px-3 py-2">{r.currency ? t(r.currency === "2" ? "pdfCurForeign" : "pdfCurNational") : "—"}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">{money(r.gross)}</td><td className="whitespace-nowrap px-3 py-2 text-right">{money(r.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > PAGE && <div className="flex items-center justify-end gap-3 text-sm"><span data-testid="bd-range">{t("bdRows").replace("{a}", String(at * PAGE + 1)).replace("{b}", String(Math.min(rows.length, (at + 1) * PAGE))).replace("{n}", String(rows.length))}</span><Button size="sm" variant="outline" disabled={at === 0} onClick={() => setPage(at - 1)}>{t("bdPrev")}</Button><Button size="sm" variant="outline" disabled={at === last} onClick={() => setPage(at + 1)}>{t("bdNext")}</Button></div>}
      {open && <Detail r={open} canOpenRisk={!!open.risk_id && (me.isStaff || risks.some((x) => x.id === open.risk_id))} money={money} day={day} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Every field of a record under its official column name (always in Spanish, like the files), with the name of each code. */
function Detail({ r, canOpenRisk, money, day, onClose }: { r: RoRecord; canOpenRisk: boolean; money: (n: number | null) => string; day: (v: string) => string; onClose: () => void }) {
  const { t } = useI18n();
  const named: Record<string, string> = { "Código de tipo de evento": "tipo_evento_nombre", "Código de factor de riesgo": "factor_nombre", "Código de municipio": "municipio_nombre" };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto" data-testid="bd-detail">
        <DialogHeader><DialogTitle>{r.code}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">{t("bdSnapshot")}{r.event_id && ` ${t("bdFromAlert")}`}</p>
        <dl className="grid gap-x-6 text-sm sm:grid-cols-2">
          {(r.class === "OC" ? R1_COLUMNS : R2_COLUMNS).map((c) => {
            const v = c.of(r), name = named[c.title];
            const text = v === null ? "" : typeof v === "string" ? v : "number" in v ? (v.number === null ? "" : money(v.number)) : day(v.date ?? "");
            return <div key={c.title} className="border-t py-1.5"><dt className="text-xs text-muted-foreground">{c.title}</dt><dd>{[text, name ? snap(r, name) : ""].filter(Boolean).join(" · ") || "—"}</dd></div>;
          })}
          <div className="border-t py-1.5"><dt className="text-xs text-muted-foreground">{t("bdValidated")}</dt><dd>{r.validated_by_name} · {new Date(r.validated_at).toLocaleString()}</dd></div>
        </dl>
        {r.item_id && <MovementEvidence kind="ro_item" id={r.item_id} match={() => true} />}
        <div className="flex flex-wrap gap-2">
          {r.report_id && <Button asChild variant="outline"><Link to="/reportes/mensual/$reportId" params={{ reportId: r.report_id }}>{t("bdOpenReport")}</Link></Button>}
          {canOpenRisk && r.risk_id && <Button asChild variant="outline"><Link to="/riesgos/$riskId" params={{ riskId: r.risk_id }}>{t("bdOpenRisk")}</Link></Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
