import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PRISMA Risk CHN" },
      { name: "description", content: "Identificación, valoración y seguimiento de riesgos operacionales por área y proceso." },
      { property: "og:title", content: "PRISMA Risk CHN" },
      { property: "og:description", content: "Identificación, valoración y seguimiento de riesgos operacionales." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/panel" });
  },
});
