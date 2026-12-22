import { useI18n, type TKey } from "@/lib/i18n";

const STYLE: Record<string, string> = { submitted: "border-warning bg-warning/15", review: "border-warning bg-warning/15", returned: "border-destructive bg-destructive/10", approved: "border-brand-emerald bg-accent" };
export function ReportStatus({ status, late }: { status: string; late: boolean }) {
  const { t } = useI18n();
  return <span className="inline-flex flex-wrap gap-1"><span className={`rounded border px-2 py-0.5 text-xs ${STYLE[status] ?? ""}`} data-testid="ro-status">{t(`roS_${status}` as TKey)}</span>{late && <span className="rounded border border-destructive px-2 py-0.5 text-xs" data-testid="ro-late">{t("roLate")}</span>}</span>;
}
