import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import { ASPECTS, CAPACITY_LABEL, capacityState, CONTINGENCY, requirement, RESULTS, type TpParams } from "@/lib/outsourcing";
import type { Form } from "./form";
import type { Live } from "./Criticality";
import { ClassBadge, Field, Section, select } from "./parts";

type Props = { form: Form; set: (patch: Partial<Form>) => void; params: TpParams; live: Live; canFollow: boolean };
function Identity({ form, live }: Pick<Props, "form" | "live">) {
  const { t } = useI18n();
  return <dl className="grid gap-3 text-sm sm:grid-cols-3"><div><dt className="text-muted-foreground">{t("tpService")}</dt><dd>{form.service_name}</dd></div><div><dt className="text-muted-foreground">{t("tpProvider")}</dt><dd>{form.provider_name || "—"}</dd></div><div><dt className="text-muted-foreground">{t("tpClass")}</dt><dd><ClassBadge e={live} /></dd></div></dl>;
}
const need = (p: TpParams, key: string, live: Live) => { const m = p.measures.find((x) => x.key === key); return (m && requirement(p, m, live.class_key)) ?? "—"; };

export function Capacity({ form, set, params, live, canFollow }: Props) {
  const { t } = useI18n();
  const put = (key: string, patch: Record<string, string>) => set({ capacity: { ...form.capacity, [key]: { ...form.capacity[key], ...patch } } });
  return (
    <Section title={t("tpCapacity")} note={t("tpCapacityNote")}>
      <Identity form={form} live={live} />
      <p className="text-sm">{t("tpRequirement")}: <b>{need(params, "evaluacion_de_capacidad", live)}</b> · {t("status")}: <b data-testid="tp-capacity-state">{t(CAPACITY_LABEL[capacityState(form.capacity)])}</b></p>
      <ol className="divide-y">{ASPECTS.map(([key, label], i) => {
        const r = form.capacity[key] ?? {}, id = `tp-${key}`, res = r["result"];
        const color = res === "No cumple" ? "#FADADD" : res === "Parcial" ? "#FFF0C1" : undefined;
        return (
          <li key={key} className="space-y-3 py-4" data-testid="tp-aspect">
            <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]"><p className="font-medium">{i + 1}. {t(label)}</p>
              <select aria-label={`${t("tpResultWord")}: ${t(label)}`} className={select} style={color ? { backgroundColor: color, color: "#000" } : undefined} disabled={!canFollow} value={res ?? ""} onChange={(e) => put(key, { result: e.target.value })}><option value="">{t("tpPending")}</option>{RESULTS.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}</select></div>
            <div className="grid gap-3 sm:grid-cols-3">{([["evidence", "tpEvidenceRef"], ["gap", "tpGap"], ["action", "tpAction"]] as const).map(([f, k]) => <Field key={f} id={`${id}-${f}`} label={t(k)}><Textarea id={`${id}-${f}`} rows={2} maxLength={2000} disabled={!canFollow} value={r[f] ?? ""} onChange={(e) => put(key, { [f]: e.target.value })} /></Field>)}</div>
            {res === "No aplica" && !r["evidence"]?.trim() && !r["gap"]?.trim() && <p className="text-sm text-muted-foreground">{t("tpJustifyNA")}</p>}
            {(res === "No cumple" || res === "Parcial") && !r["gap"]?.trim() && <p className="text-sm text-muted-foreground">{t("tpDocumentGap")}</p>}
          </li>
        );
      })}</ol>
    </Section>
  );
}

export function Contingency({ form, set, params, live, canFollow }: Props) {
  const { t } = useI18n();
  return (
    <Section title={t("tpContingency")} note={t("tpContingencyNote")}>
      <Identity form={form} live={live} />
      <p className="text-sm">{t("tpAreaPlan")}: <b>{need(params, "plan_de_contingencia_del_area", live)}</b> · {t("tpProviderPlan")}: <b>{need(params, "plan_de_continuidad_del_proveedor", live)}</b></p>
      <div className="grid gap-4 sm:grid-cols-2">{CONTINGENCY.map(([key, label, long]) => {
        const p = { id: `tp-c-${key}`, disabled: !canFollow, value: form.contingency[key] ?? "", maxLength: 2000 }, on = (v: string) => set({ contingency: { ...form.contingency, [key]: v } });
        return <Field key={key} id={p.id} label={t(label)} wide={long}>{long ? <Textarea {...p} rows={2} onChange={(e) => on(e.target.value)} /> : <Input {...p} type={key === "tested_on" ? "date" : "text"} onChange={(e) => on(e.target.value)} />}</Field>;
      })}</div>
    </Section>
  );
}
