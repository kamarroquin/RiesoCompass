// Codes of the operational risk event database (BDD RO). Codes are text: they are never numbers, positions or database ids.
import type { Tables } from "@/integrations/supabase/types";
import type { TKey } from "./i18n";

export type RoKind = "process" | "associated_risk" | "business_line_group" | "business_line" | "municipality_group" | "municipality" | "currency";
export type RoEntry = Pick<Tables<"ro_catalog">, "id" | "kind" | "code" | "label" | "parent_code" | "active">;

/** Every catalog, with the catalog its entries are grouped by. */
export const RO_VIEWS: Record<RoKind, RoKind | null> = {
  process: null, associated_risk: null, business_line_group: null, business_line: "business_line_group",
  municipality_group: null, municipality: "municipality_group", currency: null,
};

/** BDD RO risk factor codes (dictionary column 08). */
export const RO_FACTORS: Array<[code: string, label: TKey]> = [["1", "roFactor1"], ["2", "roFactor2"], ["3", "roFactor3"], ["4", "roFactor4"]];

/** One catalog's entries in code order (2 before 11), grouped entries together. */
export const roEntries = <T extends Pick<RoEntry, "kind" | "code" | "parent_code">>(catalog: T[], kind: RoKind): T[] =>
  catalog.filter((x) => x.kind === kind).sort((a, b) => Number(a.parent_code ?? 0) - Number(b.parent_code ?? 0) || Number(a.code) - Number(b.code));
