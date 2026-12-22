import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useI18n, type TKey } from "@/lib/i18n";

/** Name of each page in the browser tab, by route id. The routes' own head() holds the Spanish text for the first load. */
const TABS: Record<string, TKey> = {
  "/auth": "signIn", "/restablecer": "tabReset",
  "/_authenticated/panel": "navPanel", "/_authenticated/riesgos/": "navRisks", "/_authenticated/riesgos/nuevo": "navNew", "/_authenticated/riesgos/$riskId": "tabRisk",
  "/_authenticated/eventos": "navEvents", "/_authenticated/planes": "navPlans", "/_authenticated/controles": "navControls", "/_authenticated/alertas": "navAlerts",
  "/_authenticated/admin": "navAdmin", "/_authenticated/organizaciones": "orgs", "/_authenticated/contrasena": "changePassword", "/_authenticated/reportes/$updateId": "updateTitle", "/_authenticated/reportes/": "roNav", "/_authenticated/reportes/mensual/$reportId": "roNav", "/_authenticated/bdd-ro": "bdNav", "/_authenticated/tercerizados/": "tpNav", "/_authenticated/tercerizados/$evaluationId": "tpNav",
};

/** Keeps the browser-tab title in the user's language. */
export function TabTitle() {
  const { t } = useI18n();
  const routeId = useRouterState({ select: (s) => (s.status === "idle" ? s.matches.at(-1)?.routeId : undefined) });
  const key = routeId ? TABS[routeId] : undefined;
  const title = key ? `${t(key)} — ${t("appName")}` : "";
  useEffect(() => { if (title) document.title = title; }, [title]);
  return null;
}
