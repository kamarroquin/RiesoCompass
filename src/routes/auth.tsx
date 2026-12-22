import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { cellLevel, levelDef } from "@/lib/scoring";
import { DEFAULT_SCALE } from "@/lib/scale-default";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Iniciar sesión — Riesgo Operacional" },
      { name: "description", content: "Accede a la matriz de riesgos operacionales." },
      { property: "og:title", content: "Iniciar sesión — Riesgo Operacional" },
      { property: "og:description", content: "Accede a la matriz de riesgos operacionales." },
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
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-primary p-12 text-primary-foreground lg:flex">
        <p className="text-sm uppercase tracking-widest opacity-70">{t("appName")}</p>
        <div>
          <h1 className="text-5xl leading-tight">{t("tagline")}</h1>
          <div className="mt-8 grid w-64 grid-cols-5 gap-1">
            {Array.from({ length: 25 }, (_, k) => {
              // The bank's grid: probability on the vertical axis, severity on the horizontal one.
              const sev = (k % 5) + 1, prob = 5 - Math.floor(k / 5);
              return <div key={k} className="aspect-square rounded-sm" style={{ backgroundColor: levelDef(DEFAULT_SCALE, cellLevel(DEFAULT_SCALE, prob, sev)).color }} />;
            })}
          </div>
        </div>
        <p className="text-xs opacity-60">ISO 31000 · COSO ERM · Basilea</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => setLang(lang === "es" ? "en" : "es")}>{lang === "es" ? "English" : "Español"}</Button>
          </div>
          <h2 className="text-3xl">{t("signIn")}</h2>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="email">{t("email")}</Label><Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
            <div className="space-y-1.5"><Label htmlFor="password">{t("password")}</Label><Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
            <Button type="submit" className="w-full" disabled={busy}>{t("signIn")}</Button>
          </form>
          <p className="text-sm text-muted-foreground" data-testid="no-self-signup">{t("noSelfSignup")}</p>
        </div>
      </div>
    </div>
  );
}
