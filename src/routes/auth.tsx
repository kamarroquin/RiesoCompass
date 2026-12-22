import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PrismaMark } from "@/components/brand/PrismaBrand";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Iniciar sesión — PRISMA Risk CHN" },
      { name: "description", content: "Acceso a PRISMA Risk CHN, gestión integral de riesgos." },
      { property: "og:title", content: "Iniciar sesión — PRISMA Risk CHN" },
      { property: "og:description", content: "Acceso a PRISMA Risk CHN, gestión integral de riesgos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

const schema = z.object({ email: z.string().trim().email().max(255), password: z.string().min(8).max(128) });

function AuthPage() {
  const { t, lang, setLang } = useI18n();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  // Sign-in only: accounts are created by the administrator, who also issues the links to set or recover a password.
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse({ email, password });
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "Error"); return; }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    navigate({ to: "/panel" });
  }

  return (
    <div className="relative grid min-h-screen content-start overflow-hidden bg-primary text-primary-foreground lg:content-stretch lg:grid-cols-[1.15fr_1fr]">
      {/* The mark's own facets, oversized and cropped, as the page's only ornament. */}
      <PrismaMark inverse className="pointer-events-none absolute -bottom-[22vh] -left-[14vh] h-[95vh] max-w-none opacity-[0.07]" />
      <section className="relative flex flex-col gap-8 px-6 pb-2 pt-8 lg:justify-between lg:p-14">
        <p className="hidden text-sm text-primary-foreground/80 lg:block">{t("bankName")}</p>
        <div>
          <div className="flex items-center gap-4 lg:block">
            <PrismaMark inverse className="h-14 lg:h-32" />
            <div className="lg:mt-8">
              <h1 className="text-2xl leading-tight lg:text-5xl">{t("appName")}</h1>
              <p className="text-primary-foreground/85 lg:mt-2 lg:text-xl">{t("brandDescriptor")}</p>
            </div>
          </div>
          <p className="mt-8 hidden max-w-md border-l-2 border-brand-gold pl-4 text-lg lg:block">{t("brandSlogan")}</p>
          <p className="mt-4 hidden max-w-md text-sm text-primary-foreground/75 lg:block">{t("brandConcept")}</p>
        </div>
        <p className="hidden text-sm text-primary-foreground/80 lg:block">{t("bankUnit")}</p>
      </section>
      <section className="relative flex items-start justify-center p-6 lg:items-center">
        <div className="w-full max-w-md space-y-6 rounded-lg bg-card p-6 text-card-foreground shadow-xl sm:p-10">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl">{t("signIn")}</h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => setLang(lang === "es" ? "en" : "es")}>{lang === "es" ? "English" : "Español"}</Button>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="email">{t("email")}</Label><Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
            <div className="space-y-1.5"><Label htmlFor="password">{t("password")}</Label><Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
            <Button type="submit" className="w-full" disabled={busy}>{t("signIn")}</Button>
          </form>
          <p className="text-sm text-muted-foreground" data-testid="no-self-signup">{t("noSelfSignup")}</p>
        </div>
      </section>
    </div>
  );
}
