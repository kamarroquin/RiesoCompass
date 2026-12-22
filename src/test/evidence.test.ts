import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkEvidence } from "@/lib/evidence-check.server";
import { newId, parseEvidenceConfig, preCheck } from "@/lib/evidence";

const file = (n: string) => readFileSync(`src/test/fixtures/evidence/${n}`);
const check = (fixture: string, name = fixture) => checkEvidence(name, name.split(".").pop() ?? "", file(fixture));

describe("evidence content check", () => {
  it.each(["ok.pdf", "ok.xlsx", "ok.xls", "ok.docx", "ok.csv", "ok.txt", "ok.jpg", "ok.png"])("accepts %s", (n) => expect(check(n)).toBeNull());
  it("refuses content that doesn't match the extension", () => {
    expect(check("ok.png", "foto.jpg")).toBe("signature");
    expect(check("ok.txt", "informe.pdf")).toBe("signature");
    expect(check("ok.xlsx", "carta.docx")).toBe("signature");
    expect(check("zip.docx")).toBe("signature");
    expect(checkEvidence("a.txt", "txt", Buffer.from([0x4d, 0x5a, 0, 1]))).toBe("signature");
  });
  it("refuses macros, passwords and active content", () => {
    expect(check("macro.xlsx")).toBe("macros");
    expect(check("activex.docx")).toBe("active");
    expect(check("js.pdf")).toBe("active");
    expect(check("clave.pdf")).toBe("encrypted");
    expect(checkEvidence("a.txt", "txt", Buffer.from("  <script>alert(1)</script>"))).toBe("active");
  });
  it("refuses hidden names: a script name escaped inside a PDF, and a misleading double extension", () => {
    expect(checkEvidence("a.pdf", "pdf", Buffer.from("%PDF-1.4\n/J#61vaScript (x)\n%%EOF"))).toBe("active");
    expect(check("ok.pdf", "factura.exe.pdf")).toBe("double");
    expect(check("ok.pdf", "acta v1.2 firmada.pdf")).toBeNull();
  });
  it("refuses damaged files instead of failing", () => {
    expect(checkEvidence("a.xlsx", "xlsx", file("ok.xlsx").subarray(0, 900))).toBe("corrupt");
    expect(checkEvidence("a.pdf", "pdf", Buffer.from("%PDF-1.4 cortado"))).toBe("corrupt");
  });
});

describe("evidence in the browser", () => {
  const cfg = parseEvidenceConfig({ max_mb: 5, max_files: 5, extensions: ["pdf"], required: [] });
  it("sees type and size before sending", () => {
    expect(preCheck({ name: "a.PDF", size: 10 }, cfg)).toBeNull();
    expect(preCheck({ name: "a.exe", size: 10 }, cfg)).toContain("not allowed");
    expect(preCheck({ name: "a.pdf", size: 5 * 1048576 + 1 }, cfg)).toContain("too large");
  });
  it("makes valid ids without crypto.randomUUID, which http pages don't have", () => {
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newId()).not.toBe(newId());
  });
});
