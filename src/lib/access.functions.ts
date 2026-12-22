// Access help that only an administrator can give: create a user, send a recovery email, issue a one-time link.
// The database decides who is an administrator (access_action / add_member_by_email) and records each action.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** The page a link lands on, on the same site the administrator is using. */
const landing = (origin: string) => `${new URL(origin).origin}/restablecer`;
const origin = z.string().url().max(300);
type Result = { ok: true; email: string; link: string | null } | { ok: false; error: string };

export const issueAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid(), mode: z.enum(["link", "email"]), origin }).parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    // Refused unless the caller is an administrator and the user is a member of the caller's organization.
    const who = await context.supabase.rpc("access_action", { p_user: data.userId, p_action: data.mode === "link" ? "one_time_link" : "recovery_email" });
    if (who.error || !who.data) return { ok: false, error: who.error?.message ?? "not allowed" };
    const email = who.data;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.mode === "email") {
      const sent = await supabaseAdmin.auth.resetPasswordForEmail(email, { redirectTo: landing(data.origin) });
      if (sent.error) { console.error("recovery email failed", sent.error.message); return { ok: false, error: "email" }; }
      return { ok: true, email, link: null };
    }
    const made = await supabaseAdmin.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: landing(data.origin) } });
    const link = made.data.properties?.action_link;
    if (made.error || !link) { console.error("one-time link failed", made.error?.message); return { ok: false, error: "link" }; }
    return { ok: true, email, link };
  });

export const addUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    email: z.string().trim().toLowerCase().email().max(255), fullName: z.string().trim().max(120),
    role: z.enum(["owner", "analyst", "admin"]), areaId: z.string().uuid().nullable(), origin,
  }).parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    const member = () => context.supabase.rpc("add_member_by_email", { _email: data.email, _role: data.role, _area: data.areaId as string });
    // Refused here unless the caller administers the organization; nothing is created before this passes.
    const gate = await member();
    if (gate.error) return { ok: false, error: gate.error.message };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // The administrator vouches for the email, so the account starts confirmed and without a password.
    const created = await supabaseAdmin.auth.admin.createUser({ email: data.email, email_confirm: true, user_metadata: { full_name: data.fullName } });
    // An account that already existed was added to the organization above; it keeps its own password.
    if (created.error || !created.data.user) return { ok: true, email: data.email, link: null };
    const again = await member();
    if (again.error) return { ok: false, error: again.error.message };
    await context.supabase.rpc("access_action", { p_user: created.data.user.id, p_action: "user_created" });
    const made = await supabaseAdmin.auth.admin.generateLink({ type: "recovery", email: data.email, options: { redirectTo: landing(data.origin) } });
    return { ok: true, email: data.email, link: made.data.properties?.action_link ?? null };
  });
