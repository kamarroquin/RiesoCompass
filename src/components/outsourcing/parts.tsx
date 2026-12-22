import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { inForce, type TpEvaluation } from "@/lib/outsourcing";

/** The workbook's own colours for each class. Their meaning is always written too. */
export const CLASS_COLOR: Record<string, string> = { bajo: "#DDF2E3", estandar: "#E2EED5", significativo: "#FFF0C1", importante: "#FCE0BD", critico: "#FADADD" };
export const NO_CLASS = "#E8EBEE";
export const select = "h-9 w-full rounded border bg-card px-2 text-sm disabled:opacity-70";

type Result = Pick<TpEvaluation, "applicability" | "class_key" | "class_name">;
export function useClassName() {
  const { t } = useI18n();
  return (e: Result) => e.class_name ?? t(e.applicability === "no_aplica" ? "tpNotNeeded" : "tpPending");
}
export function ClassBadge({ e }: { e: Result }) {
  const name = useClassName();
  return <span data-testid="tp-class" className="inline-block rounded border border-foreground/20 px-2 py-0.5 text-xs font-medium text-black" style={{ backgroundColor: CLASS_COLOR[e.class_key ?? ""] ?? NO_CLASS }}>{name(e)}</span>;
}
export function EvaluationStatus({ e, current }: { e: Pick<TpEvaluation, "status">; current: boolean }) {
  const { t } = useI18n();
  return <span className="inline-block rounded border px-2 py-0.5 text-xs" data-testid="tp-status">{t(e.status === "draft" ? "tpDraft" : e.status === "cancelled" ? "tpCancelled" : current ? "tpInForce" : "tpHistoric")}</span>;
}
export const forceIds = (list: TpEvaluation[]) => new Set(inForce(list).map((e) => e.id));

export function Field({ id, label, hint, wide = false, children }: { id: string; label: string; hint?: string; wide?: boolean; children: ReactNode }) {
  return <div className={`space-y-1.5 ${wide ? "sm:col-span-2" : ""}`}><Label htmlFor={id}>{label}</Label>{children}{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>;
}
export function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return <section className="space-y-4 rounded border bg-card p-5"><div><h2 className="text-xl">{title}</h2>{note && <p className="mt-1 text-sm text-muted-foreground">{note}</p>}</div>{children}</section>;
}
