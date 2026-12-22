import { createFileRoute } from "@tanstack/react-router";
import { ChangePassword } from "@/components/account/ChangePassword";

export const Route = createFileRoute("/_authenticated/contrasena")({
  head: () => ({ meta: [{ title: "Cambiar contraseña — Riesgo Operacional" }, { name: "description", content: "Cambie la contraseña de su cuenta." }, { property: "og:title", content: "Cambiar contraseña" }, { property: "og:description", content: "Cambie la contraseña de su cuenta." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: () => <ChangePassword />,
});
