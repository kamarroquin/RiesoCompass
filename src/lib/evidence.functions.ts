// Evidence files go through the app's server: it checks the user's permission in the database (as the user), the content, the
// virus scan and the hash, and only then talks to Storage. The browser never gets a Storage address or key.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type EvidenceKind = "risk" | "control" | "plan" | "event" | "batch" | "ro_item" | "ro_plan" | "tp";
export type EvidencePurpose = "general" | "change" | "execution" | "review" | "update" | "step" | "report";
type Outcome = { ok: true; status: "ready" | "quarantine" } | { ok: false; error: string };

const HARD_LIMIT = 5 * 1024 * 1024;
const target = z.object({
  kind: z.enum(["risk", "control", "plan", "event", "batch", "ro_item", "ro_plan", "tp"]), id: z.string().uuid(),
  purpose: z.enum(["general", "change", "execution", "review", "update", "step", "report"]), step: z.string().uuid().optional(), note: z.string().max(500).optional(),
});

/** One file per request, so a failed one never affects the others. */
export const uploadEvidence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    if (!(d instanceof FormData)) throw new Error("invalid input");
    const file = d.get("file");
    if (!(file instanceof File)) throw new Error("invalid input");
    const get = (k: string) => { const v = d.get(k); return typeof v === "string" && v ? v : undefined; };
    return { file, ...target.parse({ kind: get("kind"), id: get("id"), purpose: get("purpose"), step: get("step"), note: get("note") }) };
  })
  .handler(async ({ data, context }): Promise<Outcome> => {
    if (data.file.size > HARD_LIMIT) return { ok: false, error: "evidence: file too large" };
    const begun = await context.supabase.rpc("evidence_begin", {
      p_kind: data.kind, p_target: data.id, p_purpose: data.purpose, p_name: data.file.name, p_size: data.file.size,
      ...(data.note ? { p_note: data.note } : {}), ...(data.step ? { p_step: data.step } : {}),
    });
    const row = begun.data?.[0];
    if (begun.error || !row) return { ok: false, error: begun.error?.message ?? "not allowed" };

    const [{ supabaseAdmin }, { checkEvidence, mimeOf }, { putObject, removeObject, scan }, { createHash }] = await Promise.all([
      import("@/integrations/supabase/client.server"), import("./evidence-check.server"), import("./evidence-store.server"), import("node:crypto"),
    ]);
    const finish = async (status: string, more: { p_sha256?: string; p_scan?: string; p_note?: string }) => {
      const { error } = await supabaseAdmin.rpc("evidence_finish", { p_id: row.id, p_status: status, ...more });
      if (error) throw new Error(error.message);
    };
    let stored = false;
    try {
      const bytes = Buffer.from(await data.file.arrayBuffer());
      const ext = row.object_path.split(".").pop() ?? "";
      const problem = checkEvidence(data.file.name, ext, bytes);
      if (problem) { await finish("rejected", { p_note: problem }); return { ok: false, error: `evidence: ${problem}` }; }
      const result = await scan(bytes);
      if (result === "infectado") { await finish("rejected", { p_scan: result, p_note: "infected" }); return { ok: false, error: "evidence: infected" }; }
      await putObject(row.object_path, bytes, mimeOf(ext));
      stored = true;
      const status = result === "pendiente" ? "quarantine" : "ready";
      await finish(status, { p_sha256: createHash("sha256").update(bytes).digest("hex"), p_scan: result });
      return { ok: true, status };
    } catch (e) {
      // Storage and the database are not one transaction: undo what was stored and leave the row as failed.
      console.error("[evidence] upload failed", e);
      if (stored) await removeObject(row.object_path).catch((x: unknown) => console.error("[evidence] orphan object", row.object_path, x));
      await finish("rejected", { p_note: "storage" }).catch(() => undefined);
      return { ok: false, error: "evidence: storage" };
    }
  });

/** Returns the file itself, after checking the user's permission now and the file's hash. */
export const downloadEvidence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<Response> => {
    const fail = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { "content-type": "application/json" } });
    const opened = await context.supabase.rpc("evidence_open", { p_id: data.id });
    const row = opened.data?.[0];
    if (opened.error || !row) return fail(403, opened.error?.message ?? "not allowed");
    const [{ getObject }, { mimeOf }, { createHash }] = await Promise.all([import("./evidence-store.server"), import("./evidence-check.server"), import("node:crypto")]);
    try {
      const bytes = await getObject(row.object_path);
      if (createHash("sha256").update(bytes).digest("hex") !== row.sha256) {
        console.error("[evidence] hash mismatch", data.id);
        return fail(500, "evidence: corrupt");
      }
      return new Response(new Uint8Array(bytes), { headers: {
        "content-type": mimeOf(row.extension), "content-length": String(bytes.length), "cache-control": "no-store", "x-content-type-options": "nosniff",
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.original_name)}`,
      } });
    } catch (e) {
      console.error("[evidence] download failed", e);
      return fail(502, "evidence: storage");
    }
  });

/** Takes back a file that was not sent yet. */
export const discardEvidence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; error?: string }> => {
    const { data: path, error } = await context.supabase.rpc("evidence_discard", { p_id: data.id });
    if (error) return { ok: false, error: error.message };
    const { removeObject } = await import("./evidence-store.server");
    if (path) await removeObject(path).catch((x: unknown) => console.error("[evidence] orphan object", path, x));
    return { ok: true };
  });

/** Cancels the user's own monthly report draft and removes the files it had. */
export const cancelMonthlyReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; error?: string }> => {
    const { data: paths, error } = await context.supabase.rpc("ro_cancel", { p_report: data.id });
    if (error) return { ok: false, error: error.message };
    const { removeObject } = await import("./evidence-store.server");
    for (const path of paths ?? []) await removeObject(path).catch((x: unknown) => console.error("[evidence] orphan object", path, x));
    return { ok: true };
  });

/** Scans again a file that stayed in quarantine because the scanner did not answer. */
export const rescanEvidence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<Outcome> => {
    const { data: rows, error } = await context.supabase.rpc("evidence_rescan", { p_id: data.id });
    const path = rows?.[0]?.object_path;
    if (error || !path) return { ok: false, error: error?.message ?? "evidence: not available" };
    const [{ supabaseAdmin }, { getObject, scan }] = await Promise.all([import("@/integrations/supabase/client.server"), import("./evidence-store.server")]);
    try {
      const result = await scan(await getObject(path));
      if (result === "pendiente") return { ok: false, error: "evidence: scanner" };
      const bad = result === "infectado";
      const done = await supabaseAdmin.rpc("evidence_finish", { p_id: data.id, p_status: bad ? "rejected" : "ready", p_scan: result, ...(bad ? { p_note: "infected" } : {}) });
      if (done.error) return { ok: false, error: done.error.message };
      return bad ? { ok: false, error: "evidence: infected" } : { ok: true, status: "ready" };
    } catch (e) {
      console.error("[evidence] rescan failed", e);
      return { ok: false, error: "evidence: storage" };
    }
  });
