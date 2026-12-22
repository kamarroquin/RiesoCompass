import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { EVIDENCE_EXTENSIONS, EVIDENCE_MOVEMENTS, type EvidenceConfig } from "@/lib/evidence";
import { evidenceConfigQuery, meQuery } from "@/lib/queries";

function Form({ initial, org }: { initial: EvidenceConfig; org: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [c, setC] = useState(initial);
  const [busy, setBusy] = useState(false);
  const flip = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (c.extensions.length === 0) { toast.error(t("evErrType")); return; }
    setBusy(true);
    const { error } = await supabase.from("evidence_settings").upsert({ organization_id: org, max_mb: c.maxMb, max_files: c.maxFiles, extensions: c.extensions, required: c.required });
    setBusy(false);
    if (error) toast.error(error.message); else toast.success(t("saved"));
    await qc.invalidateQueries({ queryKey: ["evidence"] });
  }
  return (
    <form onSubmit={save} className="max-w-2xl space-y-5" data-testid="evidence-settings">
      <p className="text-sm text-muted-foreground">{t("evSettingsHint")}</p>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("evRequiredFor")}</legend>
        {EVIDENCE_MOVEMENTS.map((m) => <label key={m} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.required.includes(m)} onChange={() => setC({ ...c, required: flip(c.required, m) })} />{t(`evMov_${m}`)}</label>)}
      </fieldset>
      <div className="grid max-w-md gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="ev-mb">{t("evMaxMb")}</Label><Input id="ev-mb" type="number" min={1} max={5} value={c.maxMb} onChange={(e) => setC({ ...c, maxMb: Math.min(5, Math.max(1, Number(e.target.value) || 1)) })} /></div>
        <div className="space-y-1.5"><Label htmlFor="ev-n">{t("evMaxFiles")}</Label><Input id="ev-n" type="number" min={1} max={20} value={c.maxFiles} onChange={(e) => setC({ ...c, maxFiles: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} /></div>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("evTypes")}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">{EVIDENCE_EXTENSIONS.map((x) => <label key={x} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.extensions.includes(x)} onChange={() => setC({ ...c, extensions: flip(c.extensions, x) })} />{x.toUpperCase()}</label>)}</div>
      </fieldset>
      <Button type="submit" disabled={busy}>{t("saveWord")}</Button>
    </form>
  );
}

/** Admin → Evidencias: limits, file types and the movements that are refused without evidence. */
export function EvidenceSettings() {
  const { data: cfg } = useQuery(evidenceConfigQuery);
  const { data: me } = useQuery(meQuery);
  return cfg && me?.org ? <Form key={me.org.id} initial={cfg} org={me.org.id} /> : null;
}
