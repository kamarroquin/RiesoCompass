import { describe, expect, it } from "vitest";
import { matchesAlert } from "@/lib/alerts";
import { catalogLabels, repeatedNames } from "@/lib/catalogs";
import { unitCompany, unitScale } from "@/lib/method";
import { parseValidity, passwordAgeDays, passwordError } from "@/lib/password";
import { DEFAULT_SCALE as S } from "@/lib/scale-default";

describe("alerts filters", () => {
  const unread = { read: false, archived_at: null, kind: "event", unit: "u1" };
  const read = { read: true, archived_at: null, kind: "submitted", unit: "u2" };
  const archived = { read: false, archived_at: "2026-12-19T00:00:00Z", kind: "event", unit: null };
  it("the default view lists unread and read alerts, without archived ones", () => {
    expect([unread, read, archived].filter((a) => matchesAlert(a, {}))).toEqual([unread, read]);
  });
  it("archived alerts are listed only under Archivadas, and an archived unread alert is not unread", () => {
    expect([unread, read, archived].filter((a) => matchesAlert(a, { status: "archived" }))).toEqual([archived]);
    expect([unread, read, archived].filter((a) => matchesAlert(a, { status: "unread" }))).toEqual([unread]);
    expect([unread, read, archived].filter((a) => matchesAlert(a, { status: "read" }))).toEqual([read]);
  });
  it("filters by management unit and alert type", () => {
    expect(matchesAlert(unread, { unit: "u1", type: "event" })).toBe(true);
    expect(matchesAlert(unread, { unit: "u2" })).toBe(false);
    expect(matchesAlert(read, { type: "event" })).toBe(false);
    expect(matchesAlert(archived, { status: "archived", unit: "none" })).toBe(true);
  });
});

describe("companies off", () => {
  const other = { ...S };
  const ref = {
    companies: [{ id: "main", name: "Principal", is_default: true }, { id: "monte", name: "Monte", is_default: false }],
    units: [{ id: "u2", company_id: "monte" }], scales: { main: S, monte: other },
  };
  it("every management unit uses the default company's scale set", () => {
    expect(unitCompany({ ...ref, companiesEnabled: false }, "u2")?.id).toBe("main");
    expect(unitScale({ ...ref, companiesEnabled: false }, "u2")).toBe(S);
    expect(unitCompany({ ...ref, companiesEnabled: true }, "u2")?.id).toBe("monte");
  });
});

describe("repeated catalog names", () => {
  const units = [{ id: "u1", name: "Gerencia de Negocios", code: "GN" }, { id: "u2", name: "Gerencia de Operaciones", code: "GO" }] as never;
  const areas = [
    { id: "a1", name: "Caja", management_unit_id: "u1" }, { id: "a2", name: "CAJA ", management_unit_id: "u2" },
    { id: "a3", name: "Créditos", management_unit_id: "u1" }, { id: "a4", name: "Caja", management_unit_id: null },
  ] as never;
  it("finds names repeated without regard to case, accents or spaces", () => {
    expect([...repeatedNames([{ n: "Caja" }, { n: "caja " }, { n: "Créditos" }, { n: "" }, { n: "" }], (x) => x.n)]).toEqual(["caja"]);
  });
  it("two departments with the same name get different labels; a unique name is left alone", () => {
    const labels = catalogLabels({ units, areas }, "Sin gerencia");
    const [a1, a2, a3, a4] = areas as Array<Parameters<typeof labels.area>[0]>;
    expect(labels.area(a1!)).toBe("Caja · Gerencia de Negocios");
    expect(labels.area(a2!)).toBe("CAJA  · Gerencia de Operaciones");
    expect(labels.area(a3!)).toBe("Créditos");
    expect(labels.area(a4!)).toBe("Caja · Sin gerencia");
  });
});

describe("password rules", () => {
  it("a new password needs 10 characters, typed the same twice", () => {
    expect(passwordError("123456789", "123456789")).toBe("passwordMin");
    expect(passwordError("1234567890", "1234567891")).toBe("passwordMismatch");
    expect(passwordError("1234567890", "1234567890")).toBeNull();
  });
  it("password age is counted in whole days", () => {
    expect(passwordAgeDays("2026-11-18T10:00:00Z", new Date("2026-12-19T10:00:00Z"))).toBe(31);
    expect(passwordAgeDays(null)).toBeNull();
  });
  it("an empty validity means no expiry", () => {
    expect(parseValidity("")).toBeNull();
    expect(parseValidity("30")).toBe(30);
    expect(parseValidity("0")).toBeUndefined();
  });
});
