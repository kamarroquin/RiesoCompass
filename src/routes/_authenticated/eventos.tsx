import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Fragment, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EvidenceButton } from "@/components/evidence/Evidence";
import { useI18n, type TKey } from "@/lib/i18n";
import { eventsQuery, meQuery, refQuery, risksQuery } from "@/lib/queries";
import { EventDrafts, Level3Select, ReportForm } from "@/components/events/ReportForm";
import type { Tables } from "@/integrations/supabase/types";
import { EFFECT_KEYS } from "@/lib/events";
import { codeName, eventTypePath } from "@/lib/catalogs";
import { Assignment, AssignedFilter, matchesAssigned, takenByOther } from "@/components/risk/Assignment";

/** `focus`: the event an alert points to. The rest are the register's filters. */
type Search = { focus?: string | undefined; pending?: boolean | undefined; area?: string | undefined; type?: string | undefined; assigned?: string | undefined };
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const sel = "h-9 w-full rounded border bg-card px-2 text-sm";

export const Route = createFileRoute("/_authenticated/eventos")({
  head: () => ({ meta: [{ title: "Eventos — PRISMA Risk CHN" }, { name: "description", content: "Registro de eventos reportados y su revisión." }, { property: "og:title", content: "Eventos" }, { property: "og:description", content: "Registro de eventos reportados y su revisión." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  validateSearch: (s: Record<string, unknown>): Search => ({ focus: str(s["focus"]), pending: s["pending"] === true || s["pending"] === "true" ? true : undefined, area: str(s["area"]), type: str(s["type"]), assigned: str(s["assigned"]) }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(eventsQuery), context.queryClient.ensureQueryData(refQuery), context.queryClient.ensureQueryData(risksQuery)]),
  errorComponent: ({ error }: ErrorComponentProps) => <p className="text-destructive">{error instanceof Error ? error.message : "Error"}</p>,
  notFoundComponent: () => <p>404</p>,
  component: Events,
});

function Events() {
  const { t, loc, money } = useI18n();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: ref } = useSuspenseQuery(refQuery);
  const { data: events } = useSuspenseQuery(eventsQuery);
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<Tables<"event_drafts"> | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);

  useEffect(() => {
    if (search.focus) document.getElementById(`ev-${search.focus}`)?.scrollIntoView({ block: "center" });
  }, [search.focus]);

  const areaName = (id: string | null) => ref.areas.find((a) => a.id === id)?.name ?? "—";
  const typeName = (id: string | null) => loc(ref.riskCategories.find((c) => c.id === id)?.name) || "—";
  const procName = (e: (typeof events)[number]) => (e.process_id ? codeName(ref.processes.find((p) => p.id === e.process_id)) : e.process_unknown ? t("procUnknownShort") : "");
  const effectsOf = (e: (typeof events)[number]) => {
    const v = e.effects && typeof e.effects === "object" && !Array.isArray(e.effects) ? e.effects : {};
    return EFFECT_KEYS.flatMap((k) => (typeof v[k] === "string" && v[k] ? [`${t(`eff_${k}`)}: ${v[k]}`] : []));
  };
  const dateOf = (e: (typeof events)[number]) => (e.date_known ? e.occurred_on : t("dateUnknown"));
  const statusText = (e: (typeof events)[number]) =>
    e.reviewed_at ? `${t("evReviewed")}: ${e.review_outcome ? t(`outcome_${e.review_outcome}` as TKey) : ""}` : t("evPending");
  // An event linked to a risk is reviewed on the risk, so whoever has the risk has the event.
  const owner = (e: (typeof events)[number]) => (e.risk_id ? { assigned_to: e.risks?.assigned_to ?? null, assigned_name: e.risks?.assigned_name ?? null } : { assigned_to: e.assigned_to, assigned_name: e.assigned_name });
  const rows = events.filter((e) => (!search.pending || !e.reviewed_at) && (!search.area || e.area_id === search.area) && (!search.type || e.category_id === search.type)
    && matchesAssigned(me.isStaff ? search.assigned : undefined, owner(e).assigned_to, me.id));
  const setFilter = (patch: Search) => navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });

  function exportCsv() {
    const head = [t("occurredOn"), t("occurrenceLabel"), t("eventDetail"), t("effects"), t("relatedProcedure"), t("lossAmount"), t("category"), t("eventL2"), t("eventL3"), t("area"), t("reporter"), t("linkedRisk"), t("status"), t("triageNote"), t("assignedTo")];
    const lines = rows.map((e) => [
      e.date_known ? e.occurred_on : "", e.occurrence ? t(`occ_${e.occurrence}` as TKey) : "", e.description, effectsOf(e).join(" | "), procName(e), Number(e.loss_amount), typeName(e.category_id).replace("—", ""), codeName(eventTypePath(ref, e.event_type_id).l2), codeName(eventTypePath(ref, e.event_type_id).l3), areaName(e.area_id), e.reporter,
      e.risks?.code ? `R${e.risks.code}` : "", statusText(e), e.review_note ?? "", owner(e).assigned_name ?? "",
    ]);
    const csv = [head, ...lines].map((l) => l.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = "eventos.csv";
    a.click();
  }

  const cols = me.isStaff ? 10 : 9;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl">{t("navEvents")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("eventsIntro")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={exportCsv}>{t("exportCsv")}</Button>
          <Button onClick={() => { setDraft(null); setShowForm(!showForm); }}>{t("reportEvent")}</Button>
        </div>
      </div>
      {showForm
        ? <ReportForm key={draft?.id ?? "new"} {...(draft ? { draft } : {})} onDone={() => { setShowForm(false); setDraft(null); }} />
        : <EventDrafts onOpen={(d) => { setDraft(d); setShowForm(true); }} />}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!!search.pending} onChange={(e) => setFilter({ pending: e.target.checked ? true : undefined })} />
          {t("pendingOnly")}
        </label>
        <select aria-label={t("area")} className="h-9 rounded border bg-card px-2" value={search.area ?? ""} onChange={(e) => setFilter({ area: e.target.value || undefined })}>
          <option value="">{t("area")}: {t("all")}</option>
          {ref.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select aria-label={t("eventType")} className="h-9 rounded border bg-card px-2" value={search.type ?? ""} onChange={(e) => setFilter({ type: e.target.value || undefined })}>
          <option value="">{t("eventType")}: {t("allTypes")}</option>
          {ref.riskCategories.map((c) => <option key={c.id} value={c.id}>{loc(c.name)}</option>)}
        </select>
        {me.isStaff && <AssignedFilter value={search.assigned} onChange={(v) => setFilter({ assigned: v })} me={me} />}
      </div>
      <div className="overflow-x-auto rounded border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-muted-foreground">
            <tr>
              {[t("occurredOn"), t("eventDetail"), t("lossAmount"), t("eventType"), t("area"), t("reporter"), t("linkedRisk"), t("status"), t("assignedTo")].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
              {me.isStaff && <th className="px-3 py-2" />}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={cols} className="px-3 py-6 text-center text-muted-foreground">{t("none")}</td></tr>}
            {rows.map((e) => (
              <Fragment key={e.id}>
                <tr id={`ev-${e.id}`} data-testid="event-row" className={`border-t align-top ${e.id === search.focus ? "bg-warning/15" : "hover:bg-muted/50"}`}>
                  <td className="whitespace-nowrap px-3 py-2">{dateOf(e)}</td>
                  <td className="max-w-sm px-3 py-2">
                    {e.occurrence && <span className="mb-1 inline-block rounded border px-1.5 text-xs">{t(`occ_${e.occurrence}` as TKey)}</span>}
                    <span className="block">{e.description}</span>
                    {effectsOf(e).map((x) => <span key={x} className="mt-1 block text-xs text-muted-foreground">{x}</span>)}
                    {procName(e) && <span className="mt-1 block text-xs text-muted-foreground">{t("relatedProcedure")}: {procName(e)}</span>}
                    <span className="mt-2 block"><EvidenceButton kind="event" id={e.id} name={t("eventWord")} size="sm" canAttach={me.isStaff || (e.reported_by === me.id && !e.reviewed_at)} /></span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{money(Number(e.loss_amount))}</td>
                  <td className="px-3 py-2">{typeName(e.category_id)}{e.event_type_id && <span className="mt-1 block text-xs text-muted-foreground">{codeName(eventTypePath(ref, e.event_type_id).l3)}</span>}</td>
                  <td className="px-3 py-2">{areaName(e.area_id)}</td>
                  <td className="px-3 py-2">{e.reporter || "—"}</td>
                  <td className="px-3 py-2">
                    {e.risks ? <Link to="/riesgos/$riskId" params={{ riskId: e.risks.id }} title={e.risks.risk} className="font-medium text-primary underline-offset-4 hover:underline">R{e.risks.code}</Link> : "—"}
                  </td>
                  <td className="max-w-xs px-3 py-2">
                    {e.reviewed_at
                      ? <><span className="font-medium">{statusText(e)}</span><span className="mt-1 block text-xs text-muted-foreground">{e.review_note}</span></>
                      : <><span className="rounded bg-warning/25 px-2 py-0.5 text-xs font-medium">{t("evPending")}</span>{e.risk_id ? <span className="mt-1 block text-xs text-muted-foreground">{t("evInRisk")}{e.review_note ? ` · ${e.review_note}` : ""}</span> : e.review_note && <span className="mt-1 block text-xs text-muted-foreground">{e.review_note}</span>}</>}
                  </td>
                  <td className="px-3 py-2" data-testid="event-assignee">
                    {e.risk_id || e.reviewed_at ? (owner(e).assigned_name ?? "—") : <Assignment kind="event" id={e.id} item={e} me={me} />}
                  </td>
                  {me.isStaff && (
                    <td className="px-3 py-2 text-right">
                      {!e.reviewed_at && !e.risk_id && !takenByOther(e, me) && <Button size="sm" variant="outline" onClick={() => setReviewing(reviewing === e.id ? null : e.id)}>{t("review")}</Button>}
                    </td>
                  )}
                </tr>
                {me.isStaff && reviewing === e.id && !e.reviewed_at && !e.risk_id && !takenByOther(e, me) && (
                  <tr className="border-t bg-muted/40"><td colSpan={cols} className="px-3 py-3"><ReviewPanel eventId={e.id} categoryId={e.category_id} onDone={() => setReviewing(null)} /></td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Risk's decision on an event that has no risk. Every choice goes through review_event; events are never updated directly. */
function ReviewPanel({ eventId, categoryId, onDone }: { eventId: string; categoryId: string | null; onDone: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const navigate = Route.useNavigate();
  const { data: risks } = useSuspenseQuery(risksQuery);
  const [note, setNote] = useState("");
  const { data: ref } = useSuspenseQuery(refQuery);
  const [riskId, setRiskId] = useState("");
  const [etype, setEtype] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide(outcome: "kept" | "linked" | "new_risk") {
    if (!note.trim()) { toast.error(t("triageNoteRequired")); return; }
    if (outcome === "new_risk") {
      // The event is marked reviewed only after the new risk is saved (see riesgos.nuevo).
      navigate({ to: "/riesgos/nuevo", search: { event: eventId, note: note.trim().slice(0, 500), ...(etype ? { etype } : {}) } });
      return;
    }
    if (outcome === "linked" && !riskId) { toast.error(t("reviewPickRisk")); return; }
    setBusy(true);
    const { error } = await supabase.rpc("review_event", {
      p_event: eventId, p_outcome: outcome, p_note: note.trim().slice(0, 1000), ...(outcome === "linked" ? { p_risk: riskId } : {}), ...(etype ? { p_event_type: etype } : {}),
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    // Linking gives the risk to whoever attended the event, when nobody had it.
    const free = outcome === "linked" && !risks.find((r) => r.id === riskId)?.assigned_to;
    toast.success(outcome === "linked" ? `${t("reviewLinked")}${free ? ` ${t("linkedAssigned")}` : ""}` : t("saved"));
    await qc.invalidateQueries();
    onDone();
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label htmlFor="review-note">{t("triageNote")}</Label><Textarea id="review-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <div className="max-w-md space-y-1.5"><Label htmlFor="review-etype">{t("eventL3")} {t("optional")}</Label><Level3Select id="review-etype" ref={ref} categoryId={categoryId} value={etype} onChange={setEtype} /></div>
      <div className="grid gap-2 md:grid-cols-[auto_minmax(0,1fr)_auto_auto] md:items-center">
        <Button disabled={busy} onClick={() => decide("kept")}>{t("reviewKeep")}</Button>
        <select aria-label={t("linkedRisk")} className={sel} value={riskId} onChange={(e) => setRiskId(e.target.value)}>
          <option value="">{t("choose")}…</option>
          {risks.map((r) => <option key={r.id} value={r.id}>R{r.code} · {r.risk}</option>)}
        </select>
        <Button disabled={busy} variant="outline" onClick={() => decide("linked")}>{t("reviewLink")}</Button>
        <Button disabled={busy} variant="outline" onClick={() => decide("new_risk")}>{t("reviewNew")}</Button>
      </div>
    </div>
  );
}
