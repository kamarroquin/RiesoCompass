import { useState } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { refQuery, roReportingUnitsQuery, usersQuery } from "@/lib/queries";

/** Who reports for a whole management unit in the monthly report. It gives no other access. */
export function ReportingUnits() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: ref } = useSuspenseQuery(refQuery);
  const { data: users } = useQuery(usersQuery);
  const { data: rows } = useQuery(roReportingUnitsQuery);
  const [user, setUser] = useState("");
  const [unit, setUnit] = useState("");
  const sel = "h-9 max-w-72 rounded border bg-card px-2 text-sm";
  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await p;
    if (error) toast.error(error.message);
    await qc.invalidateQueries({ queryKey: ["ro"] });
  }
  return (
    <section className="space-y-3 rounded border bg-card p-4 text-sm" data-testid="reporting-units">
      <h3 className="text-base">{t("roUnitsTitle")}</h3>
      <p className="text-muted-foreground">{t("roUnitsHint")}</p>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (user && unit) void run(supabase.from("ro_reporting_units").insert({ user_id: user, management_unit_id: unit })).then(() => { setUser(""); setUnit(""); }); }}>
        <select aria-label={t("fullName")} className={sel} value={user} onChange={(e) => setUser(e.target.value)}><option value="">{t("choose")}</option>{(users ?? []).map((u) => <option key={u.id} value={u.id}>{u.full_name || u.email}</option>)}</select>
        <select aria-label={t("unit")} className={sel} value={unit} onChange={(e) => setUnit(e.target.value)}><option value="">{t("unit")}</option>{ref.units.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        <Button type="submit" variant="outline" disabled={!user || !unit}>{t("add")}</Button>
      </form>
      <ul className="divide-y">{(rows ?? []).map((r) => (
        <li key={`${r.user_id}${r.management_unit_id}`} className="flex items-center justify-between gap-2 py-1.5"><span>{(() => { const u = users?.find((x) => x.id === r.user_id); return u?.full_name || u?.email || "—"; })()} · {ref.units.find((u) => u.id === r.management_unit_id)?.name}</span>
          <Button size="sm" variant="ghost" onClick={() => void run(supabase.from("ro_reporting_units").delete().eq("user_id", r.user_id).eq("management_unit_id", r.management_unit_id))}>{t("removeWord")}</Button></li>
      ))}</ul>
    </section>
  );
}
