import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ChangePassword } from "@/components/account/ChangePassword";
import { PrismaMark } from "@/components/brand/PrismaBrand";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/restablecer")({
  ssr: false,
  head: () => ({ meta: [{ title: "Crear contraseña — PRISMA Risk CHN" }, { name: "description", content: "Cree o recupere la contraseña de su cuenta con el enlace del administrador." }, { property: "og:title", content: "Crear contraseña" }, { property: "og:description", content: "Cree o recupere la contraseña de su cuenta con el enlace del administrador." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Reset,
});

/**
 * Where a recovery email or an administrator's one-time link lands. The link signs its owner in once; the page then asks for
 * the new password. A link that was already used or has expired signs nobody in.
 */
function Reset() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [state, setState] = useState<"loading" | "ready" | "invalid">("loading");

  useEffect(() => {
    let live = true;
    void (async () => {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const access = hash.get("access_token");
      const refresh = hash.get("refresh_token");
      if (hash.get("error") || hash.get("error_code")) { if (live) setState("invalid"); return; }
      if (access && refresh) {
        // The link's own session replaces whoever was signed in on this browser.
        const { error } = await supabase.auth.setSession({ access_token: access, refresh_token: refresh });
        window.history.replaceState(null, "", window.location.pathname);
        if (live) setState(error ? "invalid" : "ready");
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (live) setState(data.session ? "ready" : "invalid");
    })();
    return () => { live = false; };
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6" data-testid="reset-page">
        <div className="flex items-center gap-3"><PrismaMark className="h-10" /><div><p className="font-semibold">{t("appName")}</p><p className="text-sm text-muted-foreground">{t("brandDescriptor")}</p></div></div>
        {state === "ready" && <ChangePassword title={t("setPassword")} onDone={() => void navigate({ to: "/panel", replace: true })} />}
        {state === "invalid" && (
          <div className="space-y-4">
            <p className="rounded border border-destructive bg-destructive/10 p-3 text-sm" data-testid="link-invalid">{t("linkInvalid")}</p>
            <Button asChild variant="outline"><Link to="/auth">{t("goSignIn")}</Link></Button>
          </div>
        )}
      </div>
    </div>
  );
}
