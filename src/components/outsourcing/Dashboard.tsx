import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { capacityState, entries, inForce, needsReview, pendingMeasures, type TpEvaluation, type TpParams } from "@/lib/outsourcing";
import { todayLocal } from "@/lib/plans";
import { CLASS_COLOR, ClassBadge, NO_CLASS, Section } from "./parts";

function Bars({ rows, testid }: { rows: Array<{ name: string; n: number; color?: string | undefined }>; testid: string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return <ul className="space-y-2" data-testid={testid}>{rows.map((r) => <li key={r.name} className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)_2rem] items-center gap-3 text-sm"><span className="break-words">{r.name}</span><span className="h-5">{r.n > 0 && <span className="block h-5 rounded-sm border border-foreground/40" style={{ width: `${(r.n / max) * 100}%`, backgroundColor: r.color ?? "var(--color-brand-emerald)" }} />}</span><b className="text-right">{r.n}</b></li>)}</ul>;
}

/** Results come from the evaluation in force of each service; drafts only count as pending. */
export function Dashboard({ list, paramsOf, latest, isStaff }: { isStaff: boolean; list: TpEvaluation[]; paramsOf: (id: string) => TpParams; latest: TpParams }) {
  const { t } = useI18n();
  const today = todayLocal(), now = inForce(list);
  const gaps = now.filter((e) => capacityState(entries(e.capacity)) === "brechas"), due = now.filter((e) => needsReview(e, today)).sort((a, b) => (a.next_review ?? "").localeCompare(b.next_review ?? ""));
  const todo = now.flatMap((e) => pendingMeasures(paramsOf(e.params_id), e).map((m) => ({ e, m }))).sort((a, b) => (a.m.due || "9").localeCompare(b.m.due || "9"));
  const units = [...new Set(now.map((e) => e.unit_name))].map((name) => ({ name, n: now.filter((e) => e.unit_name === name).length })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const stats: Array<[string, number]> = [[t("tpS_services"), now.length], [t("tpS_providers"), new Set(now.flatMap((e) => e.provider_id ?? [])).size], ...(isStaff ? [[t("tpS_drafts"), list.filter((e) => e.status === "draft").length] as [string, number]] : []), [t("tpS_done"), list.filter((e) => e.status === "completed").length], [t("tpS_gaps"), gaps.length], [t("tpS_due"), due.length], [t("tpS_measures"), todo.length]];
  const date = (v: string | null) => (v ? v.split("-").reverse().join("/") : "—");
  const open = (e: TpEvaluation, tab: "criticidad" | "capacidad", label: ReactNode) => <Link to="/tercerizados/$evaluationId" params={{ evaluationId: e.id }} search={tab === "capacidad" ? { tab } : {}} className="text-primary underline-offset-4 hover:underline">{label}</Link>;
  return (
    <div className="space-y-6">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="tp-stats">{stats.map(([k, v]) => <div key={k} className="rounded border bg-card p-4"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="font-display text-3xl">{v}</dd></div>)}</dl>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title={t("tpByClass")}><Bars testid="tp-by-class" rows={[...latest.ranges.map((r) => ({ name: r.name, n: now.filter((e) => e.class_key === r.key).length, color: CLASS_COLOR[r.key] })), { name: t("tpNotNeeded"), n: now.filter((e) => e.applicability === "no_aplica").length, color: NO_CLASS }]} /></Section>
        <Section title={t("tpByUnit")}>{units.length ? <Bars testid="tp-by-unit" rows={units} /> : <p className="text-sm text-muted-foreground">{t("none")}</p>}</Section>
      </div>
      <Section title={t("tpS_due")}>{due.length === 0 ? <p className="text-sm text-muted-foreground">{t("none")}</p> : <ul className="divide-y text-sm">{due.map((e) => <li key={e.id} className="flex flex-wrap items-center gap-3 py-2">{open(e, "criticidad", e.service_name)}<ClassBadge e={e} /><span className="ml-auto">{date(e.next_review)}</span></li>)}</ul>}</Section>
      <Section title={t("tpS_gaps")}>{gaps.length === 0 ? <p className="text-sm text-muted-foreground">{t("none")}</p> : <ul className="divide-y text-sm">{gaps.map((e) => <li key={e.id} className="flex flex-wrap items-center gap-3 py-2">{open(e, "capacidad", e.service_name)}<span className="text-muted-foreground">{e.provider_name}</span></li>)}</ul>}</Section>
      <Section title={`${t("tpS_measures")} (${todo.length})`} note={t("tpPendingNote")}>{todo.length === 0 ? <p className="text-sm text-muted-foreground">{t("none")}</p> : (
        <div className="max-h-96 overflow-auto"><table className="w-full text-sm"><thead className="text-left text-muted-foreground"><tr>{[t("tpService"), t("tpMeasure"), t("tpRequirement"), t("responsible"), t("dueDate")].map((h) => <th key={h} className="px-2 py-1 font-medium">{h}</th>)}</tr></thead>
          <tbody>{todo.map(({ e, m }) => <tr key={`${e.id}${m.key}`} className="border-t"><td className="px-2 py-1.5">{open(e, "criticidad", e.service_name)}</td><td className="px-2 py-1.5">{m.name}</td><td className="px-2 py-1.5">{m.requirement}</td><td className="px-2 py-1.5">{m.responsible || "—"}</td><td className={`whitespace-nowrap px-2 py-1.5 ${m.due && m.due < today ? "font-semibold text-destructive" : ""}`}>{date(m.due)}</td></tr>)}</tbody></table></div>)}</Section>
    </div>
  );
}
