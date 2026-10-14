/**
 * The ARC engine asks the user ONE short question in the app's chat, and waits for the answer:
 *
 *   npx tsx reverse-cad/mcp-server/src/ask-cli.ts <request id> "<question>" [--suggest=1,1.5,2] [--unit=°] [--wait=100]
 *
 * It prints exactly one of
 *   ANSWER: <what the user typed>        build with it
 *   NO ANSWER YET …                      run the SAME command again — the question stays in the chat
 *   GIVE UP: …                           stop waiting; do what your instructions say for "no answer"
 *   CLOSED: …                            the request was cancelled or is over: stop
 * and exits 0 for all four. `ASK FAILED: …` (exit 1) means the backend could not be reached.
 *
 * What may be asked is decided by the engine's standing instructions (today: the draft angle
 * of a plastic or cast part whose drawing does not state it — the user's rule, 2026-10-12).
 * The backend is the one the run was started by (BNC_ARC_BACKEND_URL).
 */
const args = process.argv.slice(2);
const flags = new Map<string, string>();
const plain: string[] = [];
for (const a of args) {
  const m = /^--([a-z-]+)=(.*)$/s.exec(a);
  if (m) flags.set(m[1]!, m[2]!);
  else plain.push(a);
}
const [id, ...words] = plain;
const text = words.join(" ").trim();
if (!id || !text) {
  console.error('usage: tsx ask-cli.ts <request id> "<question>" [--suggest=1,1.5,2] [--unit=°] [--wait=100]');
  process.exit(2);
}
const base = (process.env.BNC_ARC_BACKEND_URL || "http://localhost:4001").replace(/\/+$/, "");
const wait = Math.min(110, Math.max(5, Number(flags.get("wait")) || 100));
const suggestions = (flags.get("suggest") ?? "").split(",").map((s) => s.trim()).filter(Boolean);

type Reply = { ok?: boolean; error?: string; state?: string; answer?: string; waitedS?: number; giveUpMin?: number };
const call = async (method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; json: Reply }> => {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout((wait + 20) * 1000),
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Reply };
};

try {
  const asked = await call("POST", `/api/mcp-request/${encodeURIComponent(id)}/question`, { text, suggestions, unit: flags.get("unit") });
  if (asked.status === 404) { console.log(`CLOSED: the backend has no request ${id} — stop.`); process.exit(0); }
  if (asked.status === 409) { console.log(`CLOSED: ${asked.json.error ?? "the request is over"} — stop.`); process.exit(0); }
  if (asked.status !== 200) { console.log(`ASK FAILED: ${asked.json.error ?? `HTTP ${asked.status}`}`); process.exit(1); }

  const got = await call("GET", `/api/mcp-request/${encodeURIComponent(id)}/answer?wait=${wait}`);
  const r = got.json;
  if (r.state === "answered") console.log(`ANSWER: ${r.answer}`);
  else if (r.state === "gave-up") console.log(`GIVE UP: the user has not answered in ${r.giveUpMin ?? 15} min. Stop waiting and go on as your instructions say for "no answer".`);
  else if (r.state === "closed" || got.status === 404) console.log("CLOSED: the request was cancelled or is over — stop.");
  else console.log(`NO ANSWER YET (waited ${r.waitedS ?? wait} s). Run the SAME command again — the question stays in the user's chat.`);
  process.exit(0);
} catch (e) {
  console.log(`ASK FAILED: ${(e as Error).message} (backend ${base})`);
  process.exit(1);
}
