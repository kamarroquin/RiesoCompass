import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { MonthlyReport } from "@/components/risk/MonthlyReport";
import { Button } from "@/components/ui/button";
import { LevelBadge } from "@/components/risk/LevelBadge";
import { useI18n, type TKey } from "@/lib/i18n";
import { archivedRisksQuery, matrixUpdateQuery, meQuery, refQuery, risksQuery } from "@/lib/queries";
import { catalogLabels, codeName, eventTypePath, normName } from "@/lib/catalogs";
import { riskCompany, scoreOf, unitCompany } from "@/lib/method";
import { levelDef, pct } from "@/lib/scoring";
import { AssignedFilter, matchesAssigned } from "@/components/risk/Assignment";
import { flowActor } from "@/lib/flow";

/** The matrix filters, kept in the URL so a filtered view can be shared. */
type Search = { company?: string | undefined; unit?: string | undefined; area?: string | undefined; type?: string | undefined; level1?: string | undefined; factor?: string | undefined; archived?: boolean | undefined; assigned?: string | undefined; pending?: boolean | undefined;
  /** Typed filters: text of the procedure (code or name) and of the risk (codes, risk, cause). */
  proc?: string | undefined; q?: string | undefined;
  /** A monthly report (set by its alert): shows the risks it changed. */
  update?: string | undefined };
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const sel = "h-9 max-w-48 rounded border bg-card px-2 text-sm";

export const Route = createFileRoute("/_authenticated/riesgos/")({
  head: () => ({ meta: [{ title: "Matriz de riesgos — Riesgo Operacional" }, { name: "description", content: "Matriz de riesgos por gerencia, departamento y procedimiento." }, { property: "og:title", content: "Matriz de riesgos" }, { property: "og:description", content: "Matriz de riesgos por gerencia, departamento y procedimiento." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  validateSearch: (s: Record<string, unknown>): Search => ({
    company: str(s["company"]), unit: str(s["unit"]), area: str(s["area"]), type: str(s["type"]), level1: str(s["level1"]), factor: str(s["factor"]),
    archived: s["archived"] === true || s["archived"] === "true" ? true : undefined,
    assigned: str(s["assigned"]), pending: s["pending"] === true || s["pending"] === "true" ? true : undefined,
    proc: str(s["proc"]), q: str(s["q"]), update: str(s["update"]),
  }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(risksQuery), context.queryClient.ensureQueryData(refQuery)]),
  component: Matrix,
});

function Matrix() {
  const { t, loc } = useI18n();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: risks } = useSuspenseQuery(risksQuery);
  const { data: ref } = useSuspenseQuery(refQuery);
  const { data: me } = useSuspenseQuery(meQuery);
  const showArchived = !!search.archived && me.isStaff;
  const { data: archived } = useQuery({ ...archivedRisksQuery, enabled: showArchived });
  const setFilter = (patch: Search) => navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  const name = (list: Array<{ id: string; name: string }>, id: string | null) => list.find((x) => x.id === id)?.name ?? "—";
  const labels = catalogLabels(ref, t("noUnit"));
  const typeName = (id: string | null) => loc(ref.riskTypes.find((x) => x.id === id)?.name);
  const [reporting, setReporting] = useState(false);
  // Only process owners send the monthly report; Risk staff never see the button.
  const canReport = !me.isStaff && !!me.profile?.area_id;
  const { data: update } = useQuery({ ...matrixUpdateQuery(search.update ?? ""), enabled: !!search.update });
  const procText = (r: (typeof risks)[number]) => r.process_ids.map((id) => codeName(ref.processes.find((p) => p.id === id))).join(" | ");
  const has = (text: string, q: string | undefined) => !q?.trim() || normName(text).includes(normName(q));
  // A monthly report shows the risks it changed; one without changes shows its department's matrix.
  const inUpdate = (r: (typeof risks)[number]) => !search.update || !update || (update.risk_ids.length > 0 ? update.risk_ids.includes(r.id) : r.area_id === update.area_id);
  const rows = [...risks, ...(showArchived ? (archived ?? []) : [])]
    .filter((r) => inUpdate(r) && has(procText(r), search.proc) && has(`R${r.code ?? ""} ${r.external_code ?? ""} ${r.risk} ${r.cause}`, search.q)
      && (!search.company || !ref.companiesEnabled || riskCompany(ref, r)?.id === search.company) && (!search.unit || r.management_unit_id === search.unit) && (!search.area || r.area_id === search.area) && (!search.type || r.risk_type_id === search.type)
      && (!search.level1 || r.category_id === search.level1) && (!search.factor || r.factor_id === search.factor)
      && matchesAssigned(me.isStaff ? search.assigned : undefined, r.assigned_to, me.id) && (!search.pending || r.status === "enviado" || r.needs_review))
    .map((r) => ({ r, ...scoreOf(ref, r), company: riskCompany(ref, r)?.name ?? "" }));
  const inherentPct = (s: (typeof rows)[number]["s"]) => `P ${pct(s.probabilityPct)} · S ${pct(s.severityPct)}`;
  const residualPct = (s: (typeof rows)[number]["s"]) => `P ${pct(s.residualProbabilityPct)} · S ${pct(s.residualSeverityPct)}`;

  function exportCsv() {
    const head = [t("code"), t("bankCode"), ...(ref.companiesEnabled ? [t("company")] : []), t("unit"), t("area"), t("process"), t("activity"), t("risk"), t("cause"), t("consequence"), t("riskType"), t("category"), t("eventL2"), t("eventL3"),
      t("factor"), t("businessLine"), t("treatment"), t("probability"), `${t("probability")} %`, `${t("severity")} %`, t("inherent"), t("controlsCount"), `${t("residualProb")} %`, `${t("residualSev")} %`, t("residual"), t("status"), t("archiveReason"), t("assignedTo")];
    const lines = rows.map(({ r, s, scale, company }) => {
      const et = eventTypePath(ref, r.event_type_id);
      return [
        r.code ? `R${r.code}` : "", r.external_code ?? "", ...(ref.companiesEnabled ? [company] : []), name(ref.units, r.management_unit_id).replace("—", ""), name(ref.areas, r.area_id), procText(r),
        r.activity, r.risk, r.cause, r.consequence, typeName(r.risk_type_id), loc(ref.riskCategories.find((c) => c.id === r.category_id)?.name), codeName(et.l2), codeName(et.l3),
        name(ref.factors, r.factor_id).replace("—", ""), name(ref.businessLines, r.business_line_id).replace("—", ""), r.treatment ? t(`treatment_${r.treatment}` as TKey) : "",
        r.probability, pct(s.probabilityPct), pct(s.severityPct), loc(levelDef(scale, s.inherentLevel).name),
        r.controls.length, pct(s.residualProbabilityPct), pct(s.residualSeverityPct), loc(levelDef(scale, s.residualLevel).name), t(`status_${r.status}`), r.archive_reason ? t(`reason_${r.archive_reason}` as TKey) : "", r.assigned_name ?? "",
      ];
    });
    const csv = [head, ...lines].map((l) => l.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = "matriz-riesgos.csv";
    a.click();
  }

  const heads = [t("code"), t("bankCode"), ...(ref.companiesEnabled ? [t("company")] : []), t("unit"), t("area"), t("process"), t("risk"), t("cause"), t("inherent"), t("controls"), t("residual"), t("status"), t("assignedTo")];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl">{t("navRisks")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {me.isStaff && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={showArchived} onChange={(e) => setFilter({ archived: e.target.checked ? true : undefined })} />
              {t("showArchived")}
            </label>
          )}
          <Button variant="outline" onClick={exportCsv}>{t("exportCsv")}</Button>
          {canReport && <Button variant="outline" onClick={() => setReporting(true)}>{t("monthlyReport")}</Button>}
          <Button asChild><Link to="/riesgos/nuevo">{t("navNew")}</Link></Button>
        </div>
      </div>
      {reporting && canReport && <MonthlyReport risks={risks} me={me} ref={ref} onClose={() => setReporting(false)} />}
      {search.update && update && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-warning bg-warning/15 p-3 text-sm" data-testid="update-banner">
          <div className="min-w-0">
            <p className="font-medium">{t("alertMatrixUpdate")}: {[update.unit_name, update.area_name].filter(Boolean).join(" / ")} · {update.period.slice(5, 7)}/{update.period.slice(0, 4)}</p>
            <p className="text-muted-foreground">{t("sentBy")} {update.submitted_by_name ?? "—"} · {new Date(update.created_at).toLocaleString()} · {update.risk_ids.length > 0 ? `${update.risk_ids.length} ${t("monthlyChanges")}` : t("updateNone")}{update.note ? ` · ${update.note}` : ""}</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button asChild size="sm"><Link to="/reportes/$updateId" params={{ updateId: update.id }}>{t("updateTitle")}</Link></Button>
            <Button size="sm" variant="outline" onClick={() => setFilter({ update: undefined })}>{t("showAllRisks")}</Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" className="h-9 max-w-56" aria-label={t("filterProcedure")} placeholder={t("filterProcedure")} value={search.proc ?? ""} onChange={(e) => setFilter({ proc: e.target.value || undefined })} />
        <Input type="search" className="h-9 max-w-56" aria-label={t("filterRisk")} placeholder={t("filterRisk")} value={search.q ?? ""} onChange={(e) => setFilter({ q: e.target.value || undefined })} />
        {ref.companiesEnabled && <select aria-label={t("company")} className={sel} value={search.company ?? ""} onChange={(e) => setFilter({ company: e.target.value || undefined, unit: undefined, area: undefined })}>
          <option value="">{t("allCompanies")}</option>
          {ref.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>}
        <select aria-label={t("unit")} className={sel} value={search.unit ?? ""} onChange={(e) => setFilter({ unit: e.target.value || undefined, area: undefined })}>
          <option value="">{t("unit")}: {t("all")}</option>
          {ref.units.filter((u) => !search.company || unitCompany(ref, u.id)?.id === search.company).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        {me.isStaff && (
          <select aria-label={t("area")} className={sel} value={search.area ?? ""} onChange={(e) => setFilter({ area: e.target.value || undefined })}>
            <option value="">{t("area")}: {t("allTypes")}</option>
            {ref.areas.filter((a) => !search.unit || a.management_unit_id === search.unit).map((a) => <option key={a.id} value={a.id}>{labels.area(a)}</option>)}
          </select>
        )}
        <select aria-label={t("riskType")} className={sel} value={search.type ?? ""} onChange={(e) => setFilter({ type: e.target.value || undefined })}>
          <option value="">{t("riskType")}: {t("allTypes")}</option>
          {ref.riskTypes.map((x) => <option key={x.id} value={x.id}>{loc(x.name)}</option>)}
        </select>
        <select aria-label={t("category")} className={sel} value={search.level1 ?? ""} onChange={(e) => setFilter({ level1: e.target.value || undefined })}>
          <option value="">{t("category")}: {t("allTypes")}</option>
          {ref.riskCategories.map((c) => <option key={c.id} value={c.id}>{loc(c.name)}</option>)}
        </select>
        <select aria-label={t("factor")} className={sel} value={search.factor ?? ""} onChange={(e) => setFilter({ factor: e.target.value || undefined })}>
          <option value="">{t("factor")}: {t("allTypes")}</option>
          {ref.factors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        {me.isStaff && <AssignedFilter value={search.assigned} onChange={(v) => setFilter({ assigned: v })} me={me} />}
        {me.isStaff && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!search.pending} onChange={(e) => setFilter({ pending: e.target.checked ? true : undefined })} />
            {t("pendingOnly")}
          </label>
        )}
      </div>
      <div className="overflow-x-auto rounded border bg-card">
        <table className="w-full text-sm" data-testid="risk-matrix">
          <thead className="bg-muted text-left text-muted-foreground">
            <tr>{heads.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={heads.length} className="px-3 py-6 text-center text-muted-foreground">{t("none")}</td></tr>}
            {rows.map(({ r, s, scale, company }) => (
              <tr key={r.id} data-testid="risk-row" className="border-t align-top hover:bg-muted/50">
                <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{r.code ? `R${r.code}` : "—"}</td>
                <td className="whitespace-nowrap px-3 py-2">{r.external_code ?? "—"}</td>
                {ref.companiesEnabled && <td className="px-3 py-2">{company}</td>}
                <td className="px-3 py-2">{name(ref.units, r.management_unit_id)}</td>
                <td className="px-3 py-2">{name(ref.areas, r.area_id)}</td>
                <td className="px-3 py-2">{procText(r) || "—"}</td>
                <td className="max-w-xs px-3 py-2">
                  <Link to="/riesgos/$riskId" params={{ riskId: r.id }} className="font-medium text-primary underline-offset-4 hover:underline">{r.risk || "—"}</Link>
                  {r.needs_review && <span className="mt-1 block text-xs text-destructive">⚠ {t("needsReview")}</span>}
                </td>
                <td className="max-w-xs px-3 py-2 text-muted-foreground">{r.cause}</td>
                <td className="px-3 py-2" data-testid="inherent"><LevelBadge scale={scale} level={s.inherentLevel} /><span className="mt-1 block whitespace-nowrap text-xs text-muted-foreground">{inherentPct(s)}</span></td>
                <td className="px-3 py-2">{r.controls.length}</td>
                <td className="px-3 py-2" data-testid="residual"><LevelBadge scale={scale} level={s.residualLevel} /><span className="mt-1 block whitespace-nowrap text-xs text-muted-foreground">{residualPct(s)}</span></td>
                <td className="px-3 py-2">{t(`status_${r.status}`)}
                  {flowActor(r) !== "none" && <span className="mt-1 block text-xs text-muted-foreground" data-testid="acts-now">{t("actsNow")}: {flowActor(r) === "owner" ? t("actorOwner") : (r.assigned_name ?? t("actorRiskUnassigned"))}</span>}
                  {r.archived_at && <span className="mt-1 block text-xs text-muted-foreground">{r.archive_reason ? t(`reason_${r.archive_reason}` as TKey) : t("archived")}</span>}</td>
                <td className="px-3 py-2">{r.assigned_name ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
