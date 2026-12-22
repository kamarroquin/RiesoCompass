import { describe, expect, it } from "vitest";
import { lastPeriod, netLoss, periodLabel, problemText, proposedRisk } from "@/lib/ro-report";

describe("monthly report", () => {
  it("proposes the last closed month, in Guatemala's time", () => {
    expect(lastPeriod(new Date("2027-01-15T12:00:00Z"))).toBe("2026-12-01");
    expect(lastPeriod(new Date("2027-02-02T12:00:00Z"))).toBe("2027-01-01");
    // 1 January 03:00 UTC is still 31 December in Guatemala.
    expect(lastPeriod(new Date("2027-01-01T03:00:00Z"))).toBe("2026-11-01");
    expect(periodLabel("2026-12-01", "es")).toMatch(/^Diciembre/);
  });
  it("computes the balance without floating point surprises", () => {
    expect(netLoss({ gross: "100", recovered_cover: "20", recovered_other: "10" })).toBe(70);
    expect(netLoss({ gross: "0.30", recovered_cover: "0.10", recovered_other: "" })).toBe(0.2);
  });
  it("applies a proposal without letting it move the risk", () => {
    const base = { risk: { id: "r", code: 3, risk: "Antes", area_id: "a", management_unit_id: "u", status: "validado" }, process_ids: ["p"], controls: [{ id: "c1" }, { id: "c2" }] };
    const p = proposedRisk(base, { fields: { risk: "Después", area_id: "otra" }, controls: [{ id: "c2" }, { name: "Nuevo" }] }, []);
    expect([p.risk, p.area_id, p.process_ids, p.controls.map((c) => c.id), p.drafts.length]).toEqual(["Después", "a", ["p"], ["c2"], 1]);
  });
  it("puts problems in words", () => {
    expect(problemText("event:2:municipality", (k) => k)).toBe("eventWord 2: roE_municipality");
    expect(problemText("confirm", (k) => k)).toBe("roP_confirm");
  });
});
