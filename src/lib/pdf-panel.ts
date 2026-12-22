// PDF of the panel with the filters in use: totals, levels, both heat maps and the list of risks.
import type { TKey } from "./i18n";
import { newSheet, PAGE, pdfText, type PdfTools } from "./pdf";
import { todayLocal } from "./plans";
import { cellLevel, LEVEL_KEYS, levelDef, textOn, type RiskScore, type ScaleSet } from "./scoring";

type Data = {
  title: string; filters: Array<[string, string]>; scale: ScaleSet; overduePlans: number | null;
  risks: Array<{ code: number | null; risk: string; area: string; status: string; needsReview: boolean; scale: ScaleSet; s: RiskScore }>;
};
export function panelPdf(tools: PdfTools, { title, filters, scale, overduePlans, risks }: Data) {
  const { t, loc } = tools;
  const s = newSheet(tools, t("pdfPanel"), `${t("matrixOf")} ${title}`);
  const { doc } = s;
  s.title();
  s.facts([[t("pdfGenerated"), s.generated], [t("pdfFilters"), filters.map(([k, v]) => `${k}: ${v}`).join("\n") || t("pdfNoFilters")]]);
  const n = (f: (r: Data["risks"][number]) => boolean) => risks.filter(f).length;
  s.table([t("totalRisks"), t("status_borrador"), t("submitted"), t("status_validado"), t("needsReview"), ...(overduePlans === null ? [] : [t("overduePlans")])],
    [[risks.length, n((r) => r.status === "borrador"), n((r) => r.status === "enviado"), n((r) => r.status === "validado"), n((r) => r.needsReview), ...(overduePlans === null ? [] : [overduePlans])]]);

  s.heading(t("pdfLevels"));
  const levels = [...LEVEL_KEYS].reverse();
  const share = (k: number) => (risks.length ? `${k} (${Math.round((k / risks.length) * 100)}%)` : "0");
  s.table([t("pdfLevelScale"), t("inherent"), t("residual")], levels.map((l) => [s.level(scale, l), share(n((r) => r.s.inherentLevel === l)), share(n((r) => r.s.residualLevel === l))]), { 0: { cellWidth: 40 } });

  s.heading(t("heatMap"));
  const cell = 14, h = 10, gap = 1;
  s.room(5 * (h + gap) + 24);
  const top = s.y;
  const grid = (x: number, name: string, at: (r: RiskScore) => [prob: number, sev: number]) => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor("#1D2733"); doc.text(pdfText(name), x + 8, top + 3);
    for (let p = 5; p >= 1; p--) for (let v = 1; v <= 5; v++) {
      const cx = x + 8 + (v - 1) * (cell + gap), cy = top + 6 + (5 - p) * (h + gap), color = levelDef(scale, cellLevel(scale, p, v)).color;
      const k = n((r) => { const [a, b] = at(r.s); return a === p && b === v; });
      doc.setFillColor(color); doc.rect(cx, cy, cell, h, "F");
      if (k) { doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(textOn(color)); doc.text(String(k), cx + cell / 2, cy + h / 2 + 1.5, { align: "center" }); }
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor("#5B6875");
      if (v === 1) doc.text(String(p), x + 6, cy + h / 2 + 1, { align: "right" });
      if (p === 1) doc.text(String(v), cx + cell / 2, cy + h + 4, { align: "center" });
    }
    const bottom = top + 6 + 5 * (h + gap);
    doc.text(pdfText(t("severity")), x + 8 + 2.5 * (cell + gap), bottom + 7.5, { align: "center" });
    // jsPDF misplaces text that is both turned and centred, so it is centred by hand.
    const axis = pdfText(t("probability"));
    doc.text(axis, x + 1.5, top + 6 + 2.5 * (h + gap) + doc.getTextWidth(axis) / 2, { angle: 90 });
  };
  grid(PAGE.left, t("inherent"), (r) => [r.probabilityLevel, r.severityLevel]);
  grid(PAGE.left + PAGE.width / 2 + 4, t("residual"), (r) => [r.residualProbabilityLevel, r.residualSeverityLevel]);
  s.y = top + 6 + 5 * (h + gap) + 11;
  s.note(`${t("probability")}: ${scale.probability.map((p, i) => `${i + 1} ${loc(p.name)}`).join(" · ")}`);
  s.note(`${t("severity")}: ${scale.severityNames.map((v, i) => `${i + 1} ${loc(v)}`).join(" · ")}`);

  s.heading(`${t("pdfRiskList")} (${risks.length})`);
  const rank = (r: RiskScore) => LEVEL_KEYS.indexOf(r.residualLevel) * 10 + LEVEL_KEYS.indexOf(r.inherentLevel);
  if (risks.length === 0) s.text(t("none"));
  else s.table([t("code"), t("risk"), t("area"), t("inherent"), t("residual"), t("status")], [...risks].sort((a, b) => rank(b.s) - rank(a.s) || (a.code ?? 0) - (b.code ?? 0))
    .map((r) => [`R${r.code ?? "?"}`, r.risk, r.area || t("noDepartment"), s.level(r.scale, r.s.inherentLevel), s.level(r.scale, r.s.residualLevel), t(`status_${r.status}` as TKey) + (r.needsReview ? `\n${t("needsReview")}` : "")]),
    { 0: { cellWidth: 14 }, 2: { cellWidth: 36 }, 3: { cellWidth: 21 }, 4: { cellWidth: 21 }, 5: { cellWidth: 25 } });
  s.note(t("methodNote"));
  s.note(t("pdfManagement"));
  return s.finish(`Panel_${todayLocal().replaceAll("-", "_")}.pdf`, title);
}
