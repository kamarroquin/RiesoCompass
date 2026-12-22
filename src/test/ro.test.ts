import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { roEntries, RO_VIEWS, type RoKind } from "@/lib/ro";

const sql = readFileSync("drizzle/migrations/0036_ro_catalogs.sql", "utf8");
const rows = [...sql.matchAll(/^ {4}\('(\w+)','(\d+)','(.*?)',(?:null|'(\d+)')\),?$/gm)].map((m) => ({ kind: m[1] ?? "", code: m[2] ?? "", label: m[3] ?? "", parent_code: m[4] ?? null }));

describe("BDD RO catalogs", () => {
  it("loads the 416 rows GAR supplied, with unique codes", () => {
    const count = (k: RoKind) => rows.filter((r) => r.kind === k).length;
    expect(rows).toHaveLength(416);
    expect((Object.keys(RO_VIEWS) as RoKind[]).map(count)).toEqual([15, 8, 8, 19, 22, 342, 2]);
    expect(new Set(rows.map((r) => `${r.kind}/${r.code}`)).size).toBe(416);
  });
  it("has a group for every line and municipality", () => {
    for (const [kind, parent] of [["business_line", "business_line_group"], ["municipality", "municipality_group"]] as const) {
      const groups = new Set(rows.filter((r) => r.kind === parent).map((r) => r.code));
      expect(rows.filter((r) => r.kind === kind && !groups.has(r.parent_code ?? ""))).toEqual([]);
    }
  });
  it("orders codes as numbers but keeps them as text", () => {
    expect(roEntries(rows, "process").map((r) => r.code).slice(0, 3)).toEqual(["1", "2", "3"]);
    expect(roEntries(rows, "process").at(-1)?.code).toBe("15");
    expect(rows.find((r) => r.kind === "business_line" && r.code === "33")?.label).toBe("Servicio de tarjetas");
  });
});
