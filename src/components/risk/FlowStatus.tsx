import { useI18n } from "@/lib/i18n";
import { flowActor, flowStage } from "@/lib/flow";

type Risk = { status: string; archived_at: string | null; needs_review: boolean; assigned_name: string | null };
const STEPS = ["stepDraft", "stepReview", "stepValidated"] as const;

/** Where the risk is in its flow (draft → Risk review → validated), who has to act now and what comes next. */
export function FlowStatus({ risk, returned, department }: { risk: Risk; returned: boolean; department: string }) {
  const { t } = useI18n();
  const stage = flowStage(risk, returned);
  const actor = flowActor(risk, returned);
  const at = stage === "validated" ? 2 : stage === "review" ? 1 : stage === "archived" ? -1 : 0;
  const who = actor === "owner" ? `${t("actorOwner")}${department ? ` (${department})` : ""}`
    : actor === "risk" ? (risk.assigned_name ? `${t("actorRisk")}: ${risk.assigned_name}` : t("actorRiskUnassigned")) : t("actorNone");
  const next = stage === "validated" && risk.needs_review ? t("next_event") : t(`next_${stage}`);
  return (
    <div className="rounded border bg-card p-4 text-sm" data-testid="flow-status">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1" aria-label={t("flowTitle")}>
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2" {...(i === at ? { "aria-current": "step" as const } : {})}>
            {i > 0 && <span aria-hidden className="text-muted-foreground">→</span>}
            <span className={`rounded-full border px-3 py-1 ${i === at ? "border-primary bg-primary font-medium text-primary-foreground" : i < at ? "bg-muted" : "text-muted-foreground"}`}>{i + 1}. {t(s)}</span>
          </li>
        ))}
      </ol>
      <dl className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt className="text-muted-foreground">{t("flowTitle")}</dt><dd className="font-medium" data-testid="flow-stage">{t(`flow_${stage}`)}</dd>
        <dt className="text-muted-foreground">{t("actsNow")}</dt><dd className="font-medium" data-testid="flow-actor">{who}</dd>
        <dt className="text-muted-foreground">{t("actsNext")}</dt><dd data-testid="flow-next">{next}</dd>
      </dl>
    </div>
  );
}
