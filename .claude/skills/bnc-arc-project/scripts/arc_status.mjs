// usage: node arc_status.mjs [backend url, default http://localhost:4001]
//
// The three facts the project owner wants when they type "status" while the ARC engine works:
//   1. what is going on   (request id, prompt, part)
//   2. which step is running now, and for how long
//   3. the estimated time to push
// Read-only: it asks the backend and reads the request queue file; it changes nothing.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const base = (process.argv[2] ?? process.env.BNC_ARC_BACKEND_URL ?? "http://localhost:4001").replace(/\/$/, "");
const fmt = (ms) => `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`;
const clock = (t) => new Date(t).toLocaleTimeString();

async function main() {
let status;
try {
  status = await (await fetch(`${base}/api/worker/status`, { signal: AbortSignal.timeout(5000) })).json();
} catch (e) {
  console.log(`The backend at ${base} does not answer (${e.message}). Is it running? (reverse-cad/backend: npm run dev)`);
  process.exitCode = 1;
  return;
}
let preview = null;
try { preview = await (await fetch(`${base}/api/preview/status`, { signal: AbortSignal.timeout(5000) })).json(); } catch { /* optional */ }

// The queue persists to one fixed file; its finished items say how long runs take on this machine.
let items = [];
try {
  const q = JSON.parse(fs.readFileSync(path.join(os.tmpdir(), "bnc-arc-mcp-queue.json"), "utf8"));
  items = q.items ?? [];
} catch { /* no history */ }

const now = Date.now();
const cur = status.current;
if (!status.busy || !cur) {
  console.log(`1. What is going on: nothing - the ARC engine is idle (${status.pending ?? 0} queued).`);
  console.log(`2. Step: none. Last finished: ${status.lastRun ? `#${status.lastRun.id} (${status.lastRun.status}, ${fmt(status.lastRun.durationMs ?? 0)})` : "nothing since the backend started"}.`);
  console.log(`3. Time to push: nothing to push. Tabs listening: ${preview?.clients ?? "?"}; last push ${preview?.lastPushAt ? clock(preview.lastPushAt) : "none since the backend started"}.`);
  return;
}

const record = items.find((r) => String(r.id) === String(cur.id)) ?? {};
const isCheck = !!record.kind;                       // drawing checks carry a kind; builds do not
const elapsed = now - cur.startedAt;
const act = cur.activity ?? {};
const q = record.question;
const waiting = q && q.answer == null && !q.gaveUp;

console.log(`1. What is going on: request #${cur.id} - "${String(cur.prompt).slice(0, 80)}"${isCheck ? " (a drawing check)" : ""}${q ? ` - it asked: "${q.text.slice(0, 120)}"${q.answer != null ? ` (answered: ${q.answer})` : ""}` : ""}.`);
console.log(`2. Step now: ${waiting ? "WAITING FOR YOUR ANSWER in the chat (this time is not counted against the run)" : `${act.step ?? "starting"}${act.tool ? ` [${act.tool}]` : ""}`}, ${act.toolCalls ?? 0} tool calls; last tool call ${act.at ? fmt(now - act.at) + " ago" : "-"}; request running ${fmt(elapsed)} (since ${clock(cur.startedAt)}). Delivered: ${cur.delivered ? "yes" : "not yet"}.`);

const done = items.filter((r) => r.status === "done" && r.run?.durationMs && !!r.kind === isCheck).slice(-8).map((r) => r.run.durationMs);
if (!done.length) {
  console.log("3. Time to push: no finished runs of this kind to go by - builds from a new drawing have taken about 9-15 min, reuses of a stored part about 3-5 min.");
} else {
  const sorted = [...done].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const longest = sorted[sorted.length - 1];
  const left = median - elapsed;
  const tail = elapsed > 40 * 60000 ? " Note: the app's chat stops waiting 45 min after the claim (App.tsx CLAIMED_BUDGET_MS) and says \"never finished\" - the engine can still deliver after that." : "";
  console.log(`3. Time to push: ${left > 60000 ? `about ${Math.round(left / 60000)} more min (around ${clock(now + left)})` : `past the typical run (${fmt(median)}); the longest recent one took ${fmt(longest)}`} - from the last ${done.length} ${isCheck ? "checks" : "builds"} (median ${fmt(median)}, ${fmt(sorted[0])}-${fmt(longest)}).${tail}`);
}
}

// (no process.exit: on Windows, exiting with a fetch socket still open trips a libuv assertion)
await main();
