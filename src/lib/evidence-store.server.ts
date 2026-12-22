// Where evidence files are kept and scanned. Both services are reached only from the server, inside the stack's network.
import { connect } from "node:net";

const BUCKET = "evidencias";

/** The private bucket, through Storage's own API and the service key. The bucket is created by the storage-setup service. */
async function storage(method: string, path: string, body?: Uint8Array, type?: string): Promise<Response> {
  const url = process.env["STORAGE_URL"], key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key) throw new Error("evidence: storage is not configured (STORAGE_URL, SUPABASE_SERVICE_ROLE_KEY)");
  return fetch(`${url}/object/${BUCKET}/${path}`, {
    method, signal: AbortSignal.timeout(30_000),
    headers: { Authorization: `Bearer ${key}`, apikey: key, ...(type ? { "content-type": type, "x-upsert": "false" } : {}) },
    ...(body ? { body: new Uint8Array(body) } : {}),
  });
}
export async function putObject(path: string, data: Buffer, type: string) {
  const r = await storage("POST", path, data, type);
  if (!r.ok) throw new Error(`storage upload ${r.status}: ${(await r.text()).slice(0, 200)}`);
}
export async function getObject(path: string): Promise<Buffer> {
  const r = await storage("GET", path);
  if (!r.ok) throw new Error(`storage read ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
export async function removeObject(path: string) {
  const r = await storage("DELETE", path);
  if (!r.ok && r.status !== 404) throw new Error(`storage delete ${r.status}`);
}

export type Scan = "limpio" | "omitido" | "pendiente" | "infectado";

/**
 * EVIDENCE_SCAN=required (the default) uses ClamAV; without a clean result the file stays in quarantine.
 * EVIDENCE_SCAN=off is for test installs, or for a compensating control that Information Security has formally approved:
 * files are then usable and shown as not scanned. A scan is never reported as done when it was not.
 */
export async function scan(data: Buffer): Promise<Scan> {
  if (process.env["EVIDENCE_SCAN"] === "off") return "omitido";
  const [host = "clamav", port = "3310"] = (process.env["CLAMAV_ADDRESS"] ?? "clamav:3310").split(":");
  try {
    const answer = await new Promise<string>((resolve, reject) => {
      const s = connect({ host, port: Number(port) });
      let out = "";
      s.setTimeout(30_000, () => s.destroy(new Error("scan timeout")));
      s.on("connect", () => {
        s.write("zINSTREAM\0");
        for (let i = 0; i < data.length; i += 65536) {
          const part = data.subarray(i, i + 65536);
          const len = Buffer.alloc(4);
          len.writeUInt32BE(part.length);
          s.write(len);
          s.write(part);
        }
        s.write(Buffer.alloc(4));
      });
      s.on("data", (d) => { out += d.toString("utf8"); });
      s.on("end", () => resolve(out));
      s.on("error", reject);
    });
    if (/\bFOUND\b/.test(answer)) return "infectado";
    if (/^stream: OK/.test(answer)) return "limpio";
    console.error("[evidence] unexpected scanner answer:", answer.slice(0, 200));
  } catch (e) {
    console.error("[evidence] scanner not available:", e instanceof Error ? e.message : e);
  }
  return "pendiente";
}
