/**
 * A question from the ARC engine to the user, asked in the app's chat while a run waits.
 *
 * The engine works unattended and never asks — with one exception the user set on 2026-10-12:
 * "plastic parts, and casting parts, must have draft angle — ask what the draft angle is; the
 * user will give it; create the model based on it." A drawing that does not state the angle
 * leaves nothing to read it from, so the run asks, and waits:
 *
 *   engine   npx tsx reverse-cad/mcp-server/src/ask-cli.ts <id> "<question>" --suggest=1,1.5,2
 *            → POST /api/mcp-request/:id/question        the question appears in the chat
 *            → GET  /api/mcp-request/:id/answer?wait=…   held open until it is answered
 *   browser  → POST /api/mcp-request/:id/answer          what the user typed, or the chip they chose
 *
 * The mechanism is general (any short question, with suggested answers); what may be asked is
 * decided by the engine's standing instructions, and today that is the draft angle only.
 */
import type { McpQuestion, McpRequest } from "./mcp-queue";

/** After this long without an answer the run is told to stop waiting. */
export const ASK_GIVE_UP_MS = Math.max(1, Number(process.env.ARC_ASK_TIMEOUT_MIN) || 15) * 60_000;
/** One held request waits at most this long (seconds): under the 2 minutes a tool call of the engine may take. */
export const ASK_MAX_WAIT_S = 110;

/** A question as it may be stored: trimmed, bounded, or null when there is nothing to ask. */
export function cleanQuestion(body: unknown): { text: string; suggestions: string[]; unit?: string } | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const text = typeof b.text === "string" ? b.text.replace(/\s+/g, " ").trim().slice(0, 500) : "";
  if (!text) return null;
  const raw = Array.isArray(b.suggestions) ? b.suggestions : typeof b.suggestions === "string" ? b.suggestions.split(",") : [];
  const suggestions = [...new Set(raw.map((s) => String(s).trim().slice(0, 24)).filter(Boolean))].slice(0, 6);
  const unit = typeof b.unit === "string" && b.unit.trim() ? b.unit.trim().slice(0, 8) : undefined;
  return { text, suggestions, ...(unit ? { unit } : {}) };
}

/** An answer as it may be stored, or null when it says nothing. */
export function cleanAnswer(body: unknown): string | null {
  const a = typeof body === "object" && body !== null ? (body as Record<string, unknown>).answer : body;
  const text = typeof a === "string" || typeof a === "number" ? String(a).replace(/\s+/g, " ").trim().slice(0, 200) : "";
  return text || null;
}

export type AskState =
  | { state: "none" }                          // nothing was asked
  | { state: "closed" }                        // the request is over (finished, failed, cancelled)
  | { state: "answered"; answer: string }
  | { state: "gave-up" }                       // asked, and too long ago
  | { state: "waiting"; leftMs: number };

/** Where a request's question stands. */
export function askState(req: McpRequest | undefined, now: number, giveUpMs = ASK_GIVE_UP_MS): AskState {
  if (!req || req.status === "done" || req.status === "error") return { state: "closed" };
  const q = req.question;
  if (!q) return { state: "none" };
  if (typeof q.answer === "string") return { state: "answered", answer: q.answer };
  const leftMs = q.askedAt + giveUpMs - now;
  return leftMs <= 0 ? { state: "gave-up" } : { state: "waiting", leftMs };
}

/** The question as the browser gets it (mirrors McpRequestState.question in the app's api.ts). */
export function publicQuestion(q: McpQuestion | undefined, now: number, giveUpMs = ASK_GIVE_UP_MS) {
  if (!q) return null;
  const answered = typeof q.answer === "string";
  return {
    text: q.text,
    suggestions: q.suggestions ?? [],
    unit: q.unit ?? null,
    askedAt: q.askedAt,
    answered,
    answer: q.answer ?? null,
    gaveUp: !answered && now - q.askedAt >= giveUpMs,
  };
}

/**
 * Holds a reply open. `check` is asked at once and then every `everyMs`; its first non-null
 * result is the reply. After `timeoutMs` the reply is `onTimeout()`. When the caller hangs up
 * first nothing is written, the watching stops, and `onGone` is told.
 *
 * It listens to the RESPONSE's "close" — the connection going away. The request's own "close"
 * means different things in different Node versions (in some it fires once the request has
 * merely been read), and a held reply that stops watching there never answers.
 */
export function holdOpen(
  res: { json(body: unknown): unknown; on(event: "close", listener: () => void): unknown },
  o: { check: () => object | null; timeoutMs: number; onTimeout: () => object; everyMs?: number; onGone?: () => void },
): void {
  const started = Date.now();
  let settled = false;
  const finish = (body: object) => {
    if (settled) return;
    settled = true;
    clearInterval(timer);
    res.json(body);
  };
  const tick = () => {
    if (settled) return;
    const now = o.check();
    if (now) return finish(now);
    if (Date.now() - started >= o.timeoutMs) finish(o.onTimeout());
  };
  const timer = setInterval(tick, o.everyMs ?? 400);
  res.on("close", () => {
    if (settled) return;
    settled = true;
    clearInterval(timer);
    o.onGone?.();
  });
  tick();
}
