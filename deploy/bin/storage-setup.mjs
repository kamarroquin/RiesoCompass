// Creates or updates the private bucket for evidence files through Storage's own API. Runs on every `up`; safe to repeat.
// It never fails the stack: without Storage the rest of the app keeps working and only attachments are unavailable.
const { STORAGE_URL = "http://storage:5000", SERVICE_ROLE_KEY } = process.env;
const headers = { Authorization: `Bearer ${SERVICE_ROLE_KEY}`, apikey: SERVICE_ROLE_KEY, "Content-Type": "application/json" };
const bucket = { id: "evidencias", name: "evidencias", public: false, file_size_limit: 5 * 1024 * 1024 };

try {
  for (let i = 0; ; i++) {
    const up = await fetch(`${STORAGE_URL}/status`).then((r) => r.ok, () => false);
    if (up) break;
    if (i >= 60) throw new Error("Storage did not start");
    await new Promise((r) => setTimeout(r, 2000));
  }
  const found = await fetch(`${STORAGE_URL}/bucket/${bucket.id}`, { headers });
  const res = await fetch(`${STORAGE_URL}/bucket${found.ok ? `/${bucket.id}` : ""}`, { method: found.ok ? "PUT" : "POST", headers, body: JSON.stringify(bucket) });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  console.log(`bucket "${bucket.id}" ready (private)`);
} catch (e) {
  console.error(`WARNING: evidence storage is not available: ${e.message}`);
}
