/**
 * MCP request queue — the bridge between the web app's ARC chat box and
 * whoever fulfils prompts: the in-process auto worker (see mcp-worker.ts) or
 * a Claude Code session polling GET /api/mcp-request/next.
 *
 * Extracted from index.ts so the queue is a plain, unit-testable object, and
 * persisted to a JSON file so a backend restart (tsx watch restarts on every
 * source edit) neither loses queued prompts nor 404s a browser that is still
 * polling its request id.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

export type McpEffort = "medium" | "high" | "xhigh";
export type McpRequestStatus = "pending" | "claimed" | "done" | "error";
/** Who holds a claim: the in-process auto worker, or an external Claude Code session. */
export type McpClaimant = "worker" | "external";

export type McpRunInfo = {
  exitCode?: number | null;
  numTurns?: number;
  durationMs?: number;
  sessionId?: string;
  summary?: string;
  toolCalls?: number;
};

/** A question the engine put to the user while its run waits for the answer (ask.ts). */
export type McpQuestion = {
  text: string;
  /** Answers offered as one-click choices. */
  suggestions?: string[];
  unit?: string;
  askedAt: number;
  answer?: string;
  answeredAt?: number;
};

export type McpRequest = {
  id: string;
  prompt: string;
  effort: McpEffort;
  status: McpRequestStatus;
  createdAt: number;
  claimedAt?: number;
  doneAt?: number;
  error?: string;
  /** Absolute path to a reference image the user attached (saved to disk so
   *  the worker can Read it — the MCP text channel can't carry image bytes). */
  imagePath?: string;
  /** Digest of that image, so re-sending the SAME photo is recognised as the
   *  same request rather than a new one. */
  imageHash?: string;
  /** Every attached image (a PDF's pages, several views); `imagePath` is the first. */
  imagePaths?: string[];
  /** Text layers of attached PDF pages (the exact dimension strings), one file per page that had one. */
  textPaths?: string[];
  /** Reference-library folder an image-driven build was saved under (set when the run ends). */
  savedAs?: string;
  /**
   * "drawing-check": nothing is built. The model in `modelPath` is compared with the attached
   * drawing, callout by callout, and corrected where the two differ.
   */
  kind?: "drawing-check";
  /** The model's script as it stood when the check was asked for (on disk, for the worker to Read). */
  modelPath?: string;
  /** Where the worker writes what it found, callout by callout (JSON). */
  checkPath?: string;
  /** A drawing check that only compares: nothing is corrected, nothing is pushed. */
  reportOnly?: boolean;
  /** Where a 2D → 3D build writes its dimension report — every callout against the model it pushes (JSON). */
  reportPath?: string;
  /** What kind of object to make — the app's top bar ▸ Type: part design, sheet metal or assembly. */
  modelType?: McpModelType;
  /** What the engine asked the user (the draft angle of a plastic or cast part), and the answer once given. */
  question?: McpQuestion;
  /**
   * Which engine transport runs this one — the app's toolbar switch.
   *
   *   "cli" — ARC: the installed Claude Code binary, on a subscription.
   *   "api" — AI:  the same method over the Claude API, on an API key.
   *
   * Unset means "whatever the server is configured for", which is how every
   * request behaved before the switch existed and how an externally claimed
   * request still behaves.
   */
  transport?: "cli" | "api";
  /** How many times this request has been claimed. A requeue after a stale or
   *  lost claim lets it be claimed again, up to MCP_MAX_ATTEMPTS. */
  attempts: number;
  /**
   * Times this request was interrupted by something that was not its own fault
   * — the backend restarted, or the worker was not logged in yet. Counted apart
   * from `attempts` (and capped separately) so infrastructure churn cannot
   * permanently fail a perfectly good prompt.
   */
  interruptions?: number;
  claimedBy?: McpClaimant;
  /** PID of the headless Claude Code process working on it (worker claims
   *  only). Persisted so a restarted backend can adopt the orphan instead of
   *  starting a duplicate build. */
  childPid?: number;
  /** Diagnostics recorded by the worker when a run ends. */
  run?: McpRunInfo;
};

/** Cap on remembered requests so a long-running server can't grow unbounded. */
export const MCP_REQ_MAX = 200;
/** A request is claimed at most this many times before it is failed for good. */
export const MCP_MAX_ATTEMPTS = 2;
/**
 * How often a request may be interrupted by the backend itself before it is
 * given up on. Separate from MCP_MAX_ATTEMPTS because a restart says nothing
 * about the prompt: four submissions of "create a sugarcane machine" were all
 * failed with "worker child lost across a backend restart" without a single
 * real attempt ever running to completion. Still capped, so a crash-loop
 * cannot re-launch the same build forever.
 */
export const MCP_MAX_INTERRUPTIONS = 4;
export const DEFAULT_PERSIST_PATH = path.join(os.tmpdir(), "bnc-arc-mcp-queue.json");

export type McpQueueOptions = {
  /** JSON file to persist to; `null` disables persistence (tests). */
  persistPath?: string | null;
  max?: number;
  now?: () => number;
  log?: (msg: string) => void;
};

export type McpModelType = "part" | "sheet" | "assembly";

/** The model type a request names, or undefined for none / an unknown word (the run then makes a part). */
export function normalizeModelType(t: unknown): McpModelType | undefined {
  return t === "part" || t === "sheet" || t === "assembly" ? t : undefined;
}

export function normalizeEffort(effort: unknown): McpEffort {
  return effort === "medium" || effort === "high" || effort === "xhigh" ? effort : "high";
}

/**
 * Compare two prompts as the user meant them, not as they typed them — case,
 * punctuation and spacing carry no intent here, so "Create a sugarcane machine"
 * and "create sugarcane machine!" are the same ask.
 */
export function normalizePrompt(prompt: string): string {
  return prompt.toLowerCase().replace(/[^a-z0-9\s]+/g, " ").split(/\s+/).filter(Boolean).join(" ");
}

export class McpQueue {
  private items: McpRequest[] = [];
  private counter = 0;
  private readonly persistPath: string | null;
  private readonly max: number;
  private readonly now: () => number;
  private readonly log: (msg: string) => void;

  constructor(opts: McpQueueOptions = {}) {
    this.persistPath = opts.persistPath === undefined ? DEFAULT_PERSIST_PATH : opts.persistPath;
    this.max = opts.max ?? MCP_REQ_MAX;
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? (() => {});
  }

  /**
   * Restore the queue from disk. External claims cannot survive our restart
   * (that session was talking to the old process), so they are handed back.
   * Worker claims that still have a child PID are returned to the caller so
   * the worker can adopt the orphaned process instead of building twice.
   */
  load(): McpRequest[] {
    if (!this.persistPath || !fs.existsSync(this.persistPath)) return [];
    try {
      const raw = JSON.parse(fs.readFileSync(this.persistPath, "utf8")) as { counter?: number; items?: McpRequest[] };
      const items = Array.isArray(raw.items) ? raw.items : [];
      this.items = items
        .filter((r) => r && typeof r.id === "string" && typeof r.prompt === "string")
        .map((r) => ({ ...r, effort: normalizeEffort(r.effort), attempts: typeof r.attempts === "number" ? r.attempts : 1 }));
      const maxId = this.items.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
      this.counter = Math.max(Number(raw.counter) || 0, maxId);
      const adoptable: McpRequest[] = [];
      for (const r of this.items) {
        if (r.status !== "claimed") continue;
        if (r.claimedBy === "worker" && r.childPid) { adoptable.push(r); continue; }
        this.requeueEntry(r, "claim lost across a backend restart", true);
      }
      this.save();
      return adoptable;
    } catch (e) {
      this.log(`could not load ${this.persistPath}: ${(e as Error).message}`);
      this.items = [];
      return [];
    }
  }

  enqueue(input: {
    prompt: string; effort?: unknown; imagePath?: string; imageHash?: string; imagePaths?: string[]; textPaths?: string[];
    kind?: "drawing-check"; modelPath?: string; checkPath?: string; reportOnly?: boolean; reportPath?: string;
    modelType?: unknown; transport?: unknown;
  }): McpRequest {
    const req: McpRequest = {
      id: String(++this.counter),
      prompt: input.prompt,
      effort: normalizeEffort(input.effort),
      status: "pending",
      createdAt: this.now(),
      attempts: 0,
    };
    // Only the two known values are accepted; anything else falls through to
    // the server's own setting rather than being stored and acted on later.
    if (input.transport === "cli" || input.transport === "api") req.transport = input.transport;
    if (input.imagePath) req.imagePath = input.imagePath;
    if (input.imageHash) req.imageHash = input.imageHash;
    if (input.imagePaths?.length) req.imagePaths = input.imagePaths;
    if (input.textPaths?.length) req.textPaths = input.textPaths;
    if (input.kind) req.kind = input.kind;
    if (input.modelPath) req.modelPath = input.modelPath;
    if (input.checkPath) req.checkPath = input.checkPath;
    if (input.reportOnly) req.reportOnly = true;
    if (input.reportPath) req.reportPath = input.reportPath;
    const modelType = normalizeModelType(input.modelType);
    if (modelType) req.modelType = modelType;
    this.items.push(req);
    this.trim();
    this.save();
    return req;
  }

  /**
   * An unfinished request for the same prompt, if one is already in the queue.
   *
   * A user who types the same thing twice is impatient, not asking for a second
   * model. Without this the second submission is a NEW request, which the
   * newest-prompt-wins rule then uses to kill the build already running for the
   * first one — so the retype destroys the very work it was waiting for, and
   * both bubbles end in an error. Attaching the retype to the running request
   * instead means the model it is already building is the one that lands.
   *
   * The attached photo is part of the identity: same words with a DIFFERENT
   * reference photo is a genuinely different request, but the same words with
   * the SAME photo is the same one asked twice. Comparing the image by digest
   * is what makes that distinction — matching on the prompt alone would fold
   * two different photos together, and ignoring images entirely (as this did)
   * let three identical photo requests kill each other in turn.
   */
  findActiveDuplicate(prompt: string, imageHash?: string, kind?: McpRequest["kind"]): McpRequest | undefined {
    const key = normalizePrompt(prompt);
    if (!key) return undefined;
    return this.items.find(
      (r) =>
        (r.status === "pending" || r.status === "claimed") &&
        // (a check of a model against a drawing is not a build from that drawing)
        r.kind === kind &&
        (r.imageHash ?? undefined) === (imageHash ?? undefined) &&
        !!r.imagePath === !!imageHash &&
        normalizePrompt(r.prompt) === key,
    );
  }

  /**
   * Keep only the NEWEST pending request and fail the rest as superseded.
   *
   * The user's rule: a new prompt means the earlier ones no longer matter, so
   * they must not be built one after another once the slot frees. Returns the
   * ones dropped so the caller can log them.
   */
  supersedeOlderPending(reason: string): McpRequest[] {
    const pending = this.items.filter((r) => r.status === "pending");
    if (pending.length < 2) return [];
    const dropped = pending.slice(0, -1);
    for (const r of dropped) {
      r.status = "error";
      r.error = reason;
      r.doneAt = this.now();
      delete r.claimedAt;
      delete r.claimedBy;
      delete r.childPid;
    }
    this.save();
    return dropped;
  }

  /**
   * Abandon everything still in flight — every pending request and any claim.
   *
   * Refreshing the browser means the user has walked away from whatever was
   * being built: the thread is gone, the viewport is empty, and a run that
   * keeps going can only push a model into a page that no longer asked for it.
   * Returns what was cancelled so the caller can log it.
   */
  cancelAll(reason: string): McpRequest[] {
    const live = this.items.filter((r) => r.status === "pending" || r.status === "claimed");
    for (const r of live) {
      r.status = "error";
      r.error = reason;
      r.doneAt = this.now();
      delete r.claimedAt;
      delete r.claimedBy;
      delete r.childPid;
    }
    if (live.length) this.save();
    return live;
  }

  /** Atomically claim the oldest pending request (FIFO). */
  claimNext(by: McpClaimant): McpRequest | undefined {
    const next = this.items.find((r) => r.status === "pending");
    if (!next) return undefined;
    next.status = "claimed";
    next.claimedAt = this.now();
    next.claimedBy = by;
    next.attempts += 1;
    delete next.childPid;
    this.save();
    return next;
  }

  get(id: string): McpRequest | undefined {
    return this.items.find((r) => r.id === id);
  }

  /**
   * Put a question to the user. Asking the same thing again (the engine re-runs its command
   * while it waits) leaves the question, its clock and its answer as they are; another text
   * replaces it. Says whether a NEW question was put.
   */
  ask(id: string, q: { text: string; suggestions?: string[]; unit?: string }): { req: McpRequest; created: boolean } | undefined {
    const r = this.get(id);
    if (!r) return undefined;
    if (r.question && r.question.text === q.text) return { req: r, created: false };
    r.question = {
      text: q.text,
      askedAt: this.now(),
      ...(q.suggestions?.length ? { suggestions: q.suggestions } : {}),
      ...(q.unit ? { unit: q.unit } : {}),
    };
    this.save();
    return { req: r, created: true };
  }

  /** The user's answer to the question that is waiting. False when none is (nothing asked, or answered already). */
  answer(id: string, text: string): boolean {
    const r = this.get(id);
    if (!r?.question || typeof r.question.answer === "string") return false;
    r.question.answer = text;
    r.question.answeredAt = this.now();
    this.save();
    return true;
  }

  /** Remember which reference-library folder an image-driven build was saved under. */
  setSavedAs(id: string, slug: string): void {
    const r = this.get(id);
    if (!r) return;
    r.savedAs = slug;
    this.save();
  }

  /** Mark fulfilled (no error) or failed (error message). */
  complete(id: string, error?: string): McpRequest | undefined {
    const r = this.get(id);
    if (!r) return undefined;
    if (error) { r.status = "error"; r.error = String(error); }
    else { r.status = "done"; delete r.error; }
    r.doneAt = this.now();
    delete r.childPid;
    this.save();
    return r;
  }

  /**
   * Hand a claimed request back to the front of the line so it can be claimed
   * again; fails it instead once MCP_MAX_ATTEMPTS is reached, so a prompt that
   * keeps dying cannot loop forever.
   */
  requeue(id: string, reason: string, opts: { interrupted?: boolean } = {}): McpRequest | undefined {
    const r = this.get(id);
    if (!r || r.status !== "claimed") return r;
    this.requeueEntry(r, reason, opts.interrupted);
    this.save();
    return r;
  }

  setChildPid(id: string, pid: number): void {
    const r = this.get(id);
    if (!r) return;
    r.childPid = pid;
    this.save();
  }

  attachRun(id: string, run: McpRunInfo): void {
    const r = this.get(id);
    if (!r) return;
    r.run = { ...(r.run ?? {}), ...run };
    this.save();
  }

  /**
   * Stale-claim reaper. External claims (a Claude Code session that called
   * /next or /wait and then closed) older than ttlMs are handed back. Worker
   * claims are supervised by the worker itself and are left alone.
   */
  reapStale(ttlMs: number): McpRequest[] {
    const now = this.now();
    const touched: McpRequest[] = [];
    for (const r of this.items) {
      // typeof, not truthiness: a claimedAt of 0 (fake clocks, epoch bugs) must still be reaped.
      if (r.status !== "claimed" || r.claimedBy === "worker" || typeof r.claimedAt !== "number") continue;
      if (now - r.claimedAt <= ttlMs) continue;
      this.requeueEntry(r, `claimed ${Math.round((now - r.claimedAt) / 60_000)} min ago but never completed`);
      touched.push(r);
    }
    if (touched.length) this.save();
    return touched;
  }

  /** 1-based place in the pending line, or null when not pending. */
  positionOf(id: string): number | null {
    let pos = 0;
    for (const r of this.items) {
      if (r.status !== "pending") continue;
      pos++;
      if (r.id === id) return pos;
    }
    return null;
  }

  counts(): { pending: number; claimed: number; done: number; error: number } {
    const c = { pending: 0, claimed: 0, done: 0, error: 0 };
    for (const r of this.items) c[r.status]++;
    return c;
  }

  list(): readonly McpRequest[] {
    return this.items;
  }

  private requeueEntry(r: McpRequest, reason: string, interrupted = false): void {
    // An interruption is the backend's fault, not the prompt's, so it hands the
    // attempt back and is counted against its own (looser) cap instead.
    if (interrupted) {
      r.interruptions = (r.interruptions ?? 0) + 1;
      r.attempts = Math.max(0, r.attempts - 1);
    }
    const spent = interrupted
      ? (r.interruptions ?? 0) >= MCP_MAX_INTERRUPTIONS
      : r.attempts >= MCP_MAX_ATTEMPTS;
    if (spent) {
      r.status = "error";
      r.error = interrupted
        ? `${reason} — gave up after ${r.interruptions} interruptions`
        : `${reason} — gave up after ${r.attempts} attempts`;
      r.doneAt = this.now();
    } else {
      r.status = "pending";
      delete r.error;
    }
    delete r.claimedAt;
    delete r.claimedBy;
    delete r.childPid;
  }

  /** Drop finished entries oldest-first; never drop one a browser may still be polling. */
  private trim(): void {
    for (let i = 0; i < this.items.length && this.items.length > this.max; ) {
      const s = this.items[i]!.status;
      if (s === "done" || s === "error") this.items.splice(i, 1);
      else i++;
    }
  }

  private save(): void {
    if (!this.persistPath) return;
    try {
      const tmp = `${this.persistPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ counter: this.counter, items: this.items }));
      fs.renameSync(tmp, this.persistPath);
    } catch (e) {
      this.log(`could not persist queue: ${(e as Error).message}`);
    }
  }
}
