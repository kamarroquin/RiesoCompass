import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { passwordError } from "@/lib/password";

/**
 * The new password, twice. The database records the date of the change itself (trigger on the account),
 * so an expired password is cleared only by really changing it.
 */
export function ChangePassword({ forced = false, title, onDone }: { forced?: boolean; /** Replaces the heading, e.g. on the page a one-time link opens. */ title?: string; onDone?: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = passwordError(a, b);
    if (problem) { toast.error(t(problem)); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: a });
    setBusy(false);
    // The sign-in service refuses a new password equal to the current one.
    if (error) { toast.error(error.code === "same_password" ? t("passwordSame") : error.message); return; }
    setA(""); setB("");
    toast.success(t("passwordChanged"));
    await qc.invalidateQueries();
    onDone?.();
  }

  return (
    <form onSubmit={submit} className="max-w-sm space-y-4" data-testid="change-password">
      <h1 className="text-3xl">{title ?? (forced ? t("mustChangePassword") : t("changePassword"))}</h1>
      {forced && <p className="rounded border border-warning bg-warning/15 p-3 text-sm">{t("passwordExpiredNote")}</p>}
      <div className="space-y-1.5"><Label htmlFor="new-password">{t("newPassword")}</Label><Input id="new-password" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} required /></div>
      <div className="space-y-1.5"><Label htmlFor="repeat-password">{t("repeatPassword")}</Label><Input id="repeat-password" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} required /></div>
      <p className="text-xs text-muted-foreground">{t("passwordMin")}</p>
      <Button type="submit" disabled={busy}>{t("changePassword")}</Button>
    </form>
  );
}
