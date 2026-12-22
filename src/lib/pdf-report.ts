// PDF summary of one monthly report, in whatever state it is. Final codes come only from ro_records, which exist once it is approved.
import type { Tables } from "@/integrations/supabase/types";
import type { TKey } from "./i18n";
import { newSheet, type PdfCell, type PdfTools } from "./pdf";
import { baseNames, itemLevels, netLoss, periodLabel, readItem } from "./ro-report";

type Data = {
  report: Tables<"ro_reports">; items: Tables<"ro_items">[]; plans: Tables<"ro_report_plans">[]; records: Tables<"ro_records">[];
  ref: Parameters<typeof itemLevels>[0]; catalog: Parameters<typeof itemLevels>[3];
};
export function reportPdf(tools: PdfTools, { report, items, plans, records, ref, catalog }: Data) {
  const { t, lang } = tools;
  const locale = lang === "es" ? "es-GT" : "en-US";
  const money = (v: string | number | null) => (v === null || v === "" ? "—" : new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v)));
  const when = (v: string | null) => (v ? new Date(v).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }) : "—");
  const day = (v: string) => v.split("-").reverse().join("/");
  const approved = report.status === "approved";
  const s = newSheet(tools, t("pdfReport"), periodLabel(report.period, lang));
  const status = t(`roS_${report.status}` as TKey);
  s.title();
  s.notice(`${status}. ${t(approved ? "pdfOfficial" : "pdfNotOfficial")}`, !approved);
  s.facts([
    [t("bdPeriod"), periodLabel(report.period, lang)], [t("status"), status],
    [t("responsible"), report.user_name ?? ""], [t("pdfScope"), [report.unit_name, report.whole_unit ? t("roWholeUnit") : report.area_name].filter(Boolean).join(" / ")],
    [t("roSentOn"), when(report.submitted_at)], [t("pdfDeadline"), report.late ? t("roLate") : report.submitted_at ? t("pdfOnTime") : "—"],
    [t("roReviewer"), report.reviewer_name ?? ""], [t("roS_approved"), when(report.approved_at)],
  ]);
  if (report.status === "returned" && report.review_note) s.text(`${t("roReturnedBy")} ${report.reviewer_name ?? ""}: ${report.review_note}`);

  const rows = items.map((i) => { const d = readItem(i); return { i, d, ...itemLevels(ref, i.base, d.proposal, catalog) }; }).sort((a, b) => (a.base.code ?? 0) - (b.base.code ?? 0));
  const n = (f: (i: Tables<"ro_items">) => boolean) => items.filter(f).length;
  s.table([t("totalRisks"), t("bdEvents"), t("bdNoEvents"), t("roUndeclared")], [[items.length, n((i) => i.declaration === "OC"), n((i) => i.declaration === "PT"), n((i) => !i.declaration)]]);
  s.heading(t("pdfReviewResults"));
  s.table([t("roR_accepted"), t("roR_correction"), t("roR_pending")], [[n((i) => i.review === "accepted"), n((i) => i.review === "correction"), n((i) => i.review === "pending")]]);

  s.heading(t("navRisks"));
  const code = (b: (typeof rows)[number]["base"]) => [`R${b.code ?? "?"}`, b.external_code].filter(Boolean).join("\n");
  s.table([t("code"), t("risk"), t("inherent"), t("residual"), t("roDeclaration"), t("roReviewWord")], rows.map(({ i, d, base, official, proposed }): PdfCell[] => {
    const shown = proposed ?? official, star = proposed ? " *" : "";
    const area = report.whole_unit ? baseNames(i.base).area : "";
    return [code(base), [base.risk || base.activity, area].filter(Boolean).join("\n"), s.level(shown.scale, shown.s.inherentLevel, star), s.level(shown.scale, shown.s.residualLevel, star),
      i.declaration === "OC" ? `OC: ${d.events.length} ${t("roEventsWord")}${d.disposition ? `, ${t(`roDispShort_${d.disposition}`)}` : ""}` : i.declaration === "PT" ? `PT: ${t("roPTShort")}` : t("roUndeclared"),
      t(`roR_${i.review}` as TKey) + (i.review === "correction" && i.review_note ? `: ${i.review_note}` : "")];
  }), { 0: { cellWidth: 18 }, 2: { cellWidth: 21 }, 3: { cellWidth: 21 }, 4: { cellWidth: 32 }, 5: { cellWidth: 30 } });
  if (rows.some((r) => r.proposed)) s.note(t("pdfProposedMark"));

  s.heading(t("pdfEventsByRisk"));
  const events = rows.filter((r) => r.d.declaration === "OC").flatMap(({ i, d, base }) => {
    // Closing gives codes in the order of the item's events.
    const official = approved ? records.filter((r) => r.item_id === i.id && r.class === "OC").sort((a, b) => a.code.localeCompare(b.code)) : [];
    return d.events.map((e, k): PdfCell[] => {
      const recovered = (Math.round(Number(e.recovered_cover || 0) * 100) + Math.round(Number(e.recovered_other || 0) * 100)) / 100;
      return [...(approved ? [official[k]?.code ?? "—"] : []), code(base), e.description || "—", day(e.occurred_on) || "—", t(e.currency === "2" ? "pdfCurForeign" : "pdfCurNational"), money(e.gross || 0), money(recovered), money(netLoss(e))];
    });
  });
  const right = { halign: "right" as const, cellWidth: 21 }, o = approved ? 1 : 0;
  if (events.length === 0) s.text(t("pdfNoEvents"));
  else s.table([...(approved ? [t("code")] : []), t("risk"), t("bdDescription"), t("roOccurred"), t("roCurrencyWord"), t("bdGross"), t("pdfRecovered"), t("bdNet")], events, { ...(approved ? { 0: { cellWidth: 28 } } : {}), [o]: { cellWidth: 16 }, [o + 2]: { cellWidth: 21 }, [o + 3]: { cellWidth: 20 }, [o + 4]: right, [o + 5]: right, [o + 6]: right });

  if (plans.length > 0) {
    s.heading(t("roPlans"));
    s.table([t("pdfPlan"), t("responsible"), t("dueDate"), t("roPreviously"), t("status"), t("roPlanNote")], plans.map((p): PdfCell[] => {
      const b = p.base && typeof p.base === "object" && !Array.isArray(p.base) ? p.base : {};
      const v = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
      return [v("description"), v("responsible") || "—", day(v("due_date")) || "—", v("status") ? t(`plan_${v("status")}` as TKey) : "—", t(`plan_${p.status}` as TKey), p.note || "—"];
    }), { 1: { cellWidth: 28 }, 2: { cellWidth: 21 }, 3: { cellWidth: 22 }, 4: { cellWidth: 22 }, 5: { cellWidth: 45 } });
  }
  s.note(t("pdfNotR"));
  return s.finish(`Reporte_mensual_${report.period.slice(0, 7).replace("-", "_")}_${report.status === "approved" ? "validado" : "no_oficial"}.pdf`, `${periodLabel(report.period, lang)} · ${status}`);
}
