import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Dashboard } from "@/components/outsourcing/Dashboard";
import { List, type Filters } from "@/components/outsourcing/List";
import { Parameters } from "@/components/outsourcing/Parameters";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/lib/i18n";
import { meQuery, refQuery, tpEvaluationsQuery, tpParamsQuery, tpProvidersQuery } from "@/lib/queries";

const TABS = ["resumen", "evaluaciones", "capacidad", "contingencia", "parametros"] as const;
type Tab = (typeof TABS)[number];
type Search = Filters & { tab?: Tab | undefined };
const str = (v: unknown) => (typeof v === "string" && v ? v : typeof v === "number" ? String(v) : undefined);

export const Route = createFileRoute("/_authenticated/tercerizados/")({
  head: () => ({ meta: [{ title: "Gestión de Terceros — PRISMA Risk CHN" }, { name: "description", content: "Evaluación de criticidad de servicios tercerizados." }] }),
  validateSearch: (s: Record<string, unknown>): Search => ({ tab: TABS.find((x) => x === s["tab"]), q: str(s["q"]), unit: str(s["unit"]), class: str(s["class"]), status: str(s["status"]) }),
  loader: ({ context: { queryClient: q } }) => Promise.all([q.ensureQueryData(tpEvaluationsQuery), q.ensureQueryData(tpParamsQuery), q.ensureQueryData(tpProvidersQuery), q.ensureQueryData(refQuery)]),
  component: Outsourcing,
});

function Outsourcing() {
  const { t } = useI18n();
  const navigate = Route.useNavigate();
  const { tab = "resumen", ...filters } = Route.useSearch();
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: ref } = useSuspenseQuery(refQuery);
  const { data: list } = useSuspenseQuery(tpEvaluationsQuery);
  const { data: versions } = useSuspenseQuery(tpParamsQuery);
  const { data: providers } = useSuspenseQuery(tpProvidersQuery);
  const latest = versions[0]?.data;
  if (!latest) return <p className="rounded border bg-card p-6">{t("none")}</p>;
  const paramsOf = (id: string) => versions.find((v) => v.id === id)?.data ?? latest;
  const units = ref.units.filter((u) => u.active);
  const labels = { resumen: "tpTabSummary", evaluaciones: "tpTabEvaluations", capacidad: "tpTabCapacity", contingencia: "tpTabContingency", parametros: "tpTabParams" } as const;
  return (
    <div className="space-y-6">
      <div className="max-w-3xl"><h1 className="text-3xl">{t("tpTitle")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("tpIntro")}{!me.isStaff && ` ${t("tpIntroOwn")}`}</p></div>
      <Tabs value={tab} onValueChange={(v) => void navigate({ search: (s) => ({ ...s, tab: v as Tab }) })}>
        <TabsList className="h-auto flex-wrap justify-start">{TABS.map((x) => <TabsTrigger key={x} value={x}>{t(labels[x])}</TabsTrigger>)}</TabsList>
        <TabsContent value="resumen" className="mt-4"><Dashboard isStaff={me.isStaff} list={list} paramsOf={paramsOf} latest={latest} /></TabsContent>
        {(["evaluaciones", "capacidad", "contingencia"] as const).map((v) => <TabsContent key={v} value={v} className="mt-4"><List isStaff={me.isStaff} view={v} list={list} paramsOf={paramsOf} latest={latest} units={units} providers={providers.map((p) => p.name)} filters={filters} setFilters={(f) => void navigate({ search: (s) => ({ ...s, ...f }), replace: true })} /></TabsContent>)}
        <TabsContent value="parametros" className="mt-4"><Parameters versions={versions} isAdmin={me.isAdmin} /></TabsContent>
      </Tabs>
    </div>
  );
}
