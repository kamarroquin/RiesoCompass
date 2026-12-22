import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { addUser, issueAccess } from "@/lib/access.functions";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, KeyRound, Mail, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReportingUnits } from "@/components/ro/ReportingUnits";
import { EvidenceSettings } from "@/components/evidence/EvidenceSettings";
import { useI18n } from "@/lib/i18n";
import { accessActionsQuery, meQuery, refQuery, usersQuery } from "@/lib/queries";
import type { TKey } from "@/lib/i18n";
import { catalogLabels } from "@/lib/catalogs";
import { parseValidity, passwordAgeDays } from "@/lib/password";
import { Catalogs, CatalogsReadOnly } from "@/components/admin/Catalogs";
import { Methodology } from "@/components/admin/Methodology";
import { MatrixImport } from "@/components/admin/MatrixImport";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Administración — PRISMA Risk CHN" }, { name: "description", content: "Gerencias, departamentos, catálogos, metodología y usuarios." }, { property: "og:title", content: "Administración" }, { property: "og:description", content: "Gerencias, departamentos, catálogos, metodología y usuarios." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  loader: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    // Risk analysts read the catalogs and weights; users and access are for administrators only.
    if (!me.isStaff) throw redirect({ to: "/panel" });
    await Promise.all([context.queryClient.ensureQueryData(refQuery), ...(me.isAdmin ? [context.queryClient.ensureQueryData(usersQuery)] : [])]);
  },
  component: Admin,
});

const ROLES = ["owner", "analyst", "admin"] as const;
type Role = (typeof ROLES)[number];
const asRole = (v: string): Role => ROLES.find((r) => r === v) ?? "owner";

function useRun() {
  const qc = useQueryClient();
  return async (p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p;
    if (error) toast.error(error.message);
    await qc.invalidateQueries();
  };
}

function Admin() {
  const { t } = useI18n();
  const { data: me } = useSuspenseQuery(meQuery);
  const ro = !me.isAdmin;
  return (
    <CatalogsReadOnly value={ro}>
    <div className="space-y-6">
      <h1 className="text-3xl">{t("navAdmin")}</h1>
      {ro && <p data-testid="admin-read-only" className="rounded border bg-card p-3 text-sm text-muted-foreground">{t("readOnlyCatalogs")}</p>}
      <Tabs defaultValue="catalogs">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="catalogs">{t("catalogs")}</TabsTrigger>
          <TabsTrigger value="method">{t("methodology")}</TabsTrigger>
          {!ro && <TabsTrigger value="matrix">{t("matrixImport")}</TabsTrigger>}
          {!ro && <TabsTrigger value="evidence">{t("evidences")}</TabsTrigger>}
          {!ro && <TabsTrigger value="users">{t("users")}</TabsTrigger>}
        </TabsList>
        <TabsContent value="catalogs"><Catalogs /></TabsContent>
        <TabsContent value="method"><Methodology readOnly={ro} /></TabsContent>
        {!ro && <TabsContent value="matrix"><MatrixImport /></TabsContent>}
        {!ro && <TabsContent value="evidence"><EvidenceSettings /></TabsContent>}
        {!ro && <TabsContent value="users" className="space-y-4"><Users /><ReportingUnits /></TabsContent>}
      </Tabs>
    </div>
    </CatalogsReadOnly>
  );
}

function Users() {
  const { t } = useI18n();
  const run = useRun();
  const qc = useQueryClient();
  const { data: users } = useSuspenseQuery(usersQuery);
  const { data: ref } = useSuspenseQuery(refQuery);
  const { data: me } = useSuspenseQuery(meQuery);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("owner");
  const [area, setArea] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  // The one-time link just issued: shown once so the administrator can hand it over.
  const [issued, setIssued] = useState<{ email: string; link: string } | null>(null);
  const create = useServerFn(addUser);
  const issue = useServerFn(issueAccess);
  const { data: actions } = useQuery(accessActionsQuery);
  const labels = catalogLabels(ref, t("noUnit"));
  // "Vigencia de la contraseña (días)": empty = passwords never expire.
  const maxDays = me.org?.passwordDays ?? null;
  const [validity, setValidity] = useState(maxDays === null ? "" : String(maxDays));

  async function saveValidity(e: React.FormEvent) {
    e.preventDefault();
    const days = parseValidity(validity);
    if (days === undefined || !me.org) { toast.error(`${t("passwordValidity")}: 1–3650`); return; }
    const { error } = await supabase.from("organizations").update({ password_max_age_days: days }).eq("id", me.org.id);
    if (error) { toast.error(error.message); return; }
    toast.success(t("saved"));
    await qc.invalidateQueries();
  }

  // Users do not sign up: the administrator creates the account here and hands over a one-time link to set the password.
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    try {
      const r = await create({ data: { email: email.trim(), fullName: fullName.trim(), role, areaId: area || null, origin: window.location.origin } });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(t("userAdded"));
      setIssued(r.link ? { email: r.email, link: r.link } : null);
      setEmail(""); setFullName("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("accessFailed"));
    } finally {
      setBusy(false);
      await qc.invalidateQueries();
    }
  }

  /** A recovery email, or a link the administrator hands over; both let the user set a new password once. */
  async function access(userId: string, mode: "link" | "email") {
    setBusy(true);
    try {
      const r = await issue({ data: { userId, mode, origin: window.location.origin } });
      if (!r.ok) { toast.error(`${t("accessFailed")} (${r.error})`); return; }
      if (r.link) setIssued({ email: r.email, link: r.link }); else toast.success(`${t("recoverySent")}: ${r.email}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("accessFailed"));
    } finally {
      setBusy(false);
      await qc.invalidateQueries({ queryKey: accessActionsQuery.queryKey });
    }
  }

  async function resetDemo() {
    if (!confirm(t("resetDemoConfirm"))) return;
    const { error } = await supabase.rpc("reset_demo_data");
    if (error) { toast.error(error.message); return; }
    toast.success(t("resetDone"));
    await qc.invalidateQueries();
  }

  const sel = "h-9 rounded border bg-card px-2";
  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-2" onSubmit={add}>
        <Input className="max-w-52" aria-label={t("fullName")} placeholder={t("fullName")} value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <Input className="max-w-xs" type="email" aria-label={t("email")} placeholder={t("email")} value={email} onChange={(e) => setEmail(e.target.value)} />
        <select aria-label={t("role")} className={sel} value={role} onChange={(e) => setRole(asRole(e.target.value))}>
          {ROLES.map((r) => <option key={r} value={r}>{t(r)}</option>)}
        </select>
        <select aria-label={t("area")} className={sel} value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">{t("noAreaShort")}</option>
          {ref.areas.map((a) => <option key={a.id} value={a.id}>{labels.area(a)}</option>)}
        </select>
        <Button type="submit" disabled={busy}>{t("addMember")}</Button>
      </form>
      {issued && (
        <div className="space-y-2 rounded border border-warning bg-warning/15 p-3 text-sm" data-testid="issued-link">
          <p>{t("linkReady").replace("{email}", issued.email)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Input readOnly className="min-w-0 flex-1 font-mono text-xs" aria-label={t("oneTimeLink")} value={issued.link} onFocus={(e) => e.target.select()} />
            <Button type="button" size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(issued.link).then(() => toast.success(t("copied"))); }}><Copy />{t("copyLink")}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setIssued(null)}>{t("close")}</Button>
          </div>
        </div>
      )}
      <form className="flex flex-wrap items-end gap-2 rounded border bg-card p-3" onSubmit={saveValidity} data-testid="password-validity">
        <label className="space-y-1 text-sm"><span className="block">{t("passwordValidity")}</span>
          <Input className="w-32" inputMode="numeric" value={validity} onChange={(e) => setValidity(e.target.value.replace(/\D/g, ""))} />
        </label>
        <Button type="submit" variant="outline">{t("saveWord")}</Button>
        <p className="text-sm text-muted-foreground">{t("passwordValidityHint")}</p>
      </form>
      <div className="overflow-x-auto rounded border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-muted-foreground"><tr><th className="px-3 py-2 font-medium">{t("fullName")}</th><th className="px-3 py-2 font-medium">{t("email")}</th><th className="px-3 py-2 font-medium">{t("area")}</th><th className="px-3 py-2 font-medium">{t("role")}</th><th className="px-3 py-2 font-medium">{t("passwordAge")}</th><th /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.memberId} className="border-t">
                <td className="px-3 py-2">{u.full_name}</td>
                <td className="px-3 py-2">{u.email}</td>
                <td className="px-3 py-2">
                  <select aria-label={`${t("area")} ${u.email}`} className={sel} value={u.area_id ?? ""} disabled={u.id === me.id} onChange={(e) => run(supabase.from("organization_members").update({ area_id: e.target.value || null }).eq("id", u.memberId))}>
                    <option value="">{t("noAreaShort")}</option>
                    {ref.areas.map((a) => <option key={a.id} value={a.id}>{labels.area(a)}</option>)}
                  </select>
                </td>
                <td className="px-3 py-2">
                  <select aria-label={`${t("role")} ${u.email}`} className={sel} value={u.role} disabled={u.id === me.id}
                    onChange={(e) => run(supabase.from("organization_members").update({ role: asRole(e.target.value) }).eq("id", u.memberId))}>
                    {ROLES.map((r) => <option key={r} value={r}>{t(r)}</option>)}
                  </select>
                </td>
                {(() => {
                  const age = passwordAgeDays(u.passwordChangedAt);
                  return <td className={`whitespace-nowrap px-3 py-2 ${age !== null && maxDays !== null && age > maxDays ? "text-destructive" : ""}`} data-testid="password-age">{age === null ? "—" : `${age} ${t("daysWord")}`}</td>;
                })()}
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <Button size="sm" variant="outline" disabled={busy} className="mr-1" aria-label={`${t("oneTimeLink")} ${u.email}`} onClick={() => access(u.id, "link")}><KeyRound />{t("oneTimeLink")}</Button>
                  <Button size="sm" variant="ghost" disabled={busy} aria-label={`${t("sendRecovery")} ${u.email}`} onClick={() => access(u.id, "email")}><Mail />{t("sendRecovery")}</Button>
                  {u.id !== me.id && <Button size="icon" variant="ghost" aria-label={`${t("removeMember")} ${u.email}`} onClick={() => confirm(t("delete_confirm")) && run(supabase.from("organization_members").delete().eq("id", u.memberId))}><Trash2 /></Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(actions ?? []).length > 0 && (
        <div className="rounded border bg-card p-3 text-sm" data-testid="access-log">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("accessLog")}</p>
          <ul className="mt-1 divide-y">
            {(actions ?? []).map((a) => <li key={a.id} className="py-1.5">{new Date(a.created_at).toLocaleString()} · {t(`act_${a.action}` as TKey)} · {a.target_email} · {a.created_by_name ?? "—"}</li>)}
          </ul>
        </div>
      )}
      {me.org && !me.homeOrg && me.org.template !== "blank" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded border bg-card p-4">
          <p className="text-sm text-muted-foreground">{t("sampleData")}: {me.org.name}</p>
          <Button variant="outline" onClick={resetDemo}>{t("resetDemo")}</Button>
        </div>
      )}
    </div>
  );
}
