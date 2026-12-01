/**
 * Claude Code CLI transport — the backend's own model calls run through the
 * installed `claude` binary on the signed-in subscription, instead of the
 * Messages API on an `ANTHROPIC_API_KEY`.
 *
 * Why a transport and not a provider: every call in anthropic.ts is "POST a
 * Messages body, read the text blocks back". This module answers that same
 * shape (see `CliResponse`) by spawning the CLI, so each call site's existing
 * parsing works unchanged and only the billing path differs.
 *
 * Four things this deliberately does differently from the ARC worker, which
 * spawns the same binary for a different job (mcp-worker.ts):
 *
 *  - `ANTHROPIC_API_KEY` is deleted from the child environment. That is the
 *    point of this file: with the key present the CLI would spend it, and the
 *    deployment would be back on two meters.
 *  - The child runs in a scratch directory, NOT the repo root. From the repo
 *    root the CLI would load this project's CLAUDE.md, skills and `.mcp.json`
 *    — tens of thousands of tokens of instructions, and a CAD MCP server — on
 *    a call that only has to describe a bracket. `--strict-mcp-config` with no
 *    `--mcp-config` keeps MCP out of it.
 *  - Writing tools are refused. This transport reads images and thinks; it has
 *    no business editing the checkout.
 *  - The nesting guards (`CLAUDECODE` and friends) are stripped, because the
 *    backend may itself have been started from inside a Claude Code session,
 *    and a CLI that sees them refuses to run at all.
 *
 * Model names are NOT the API's. The CLI resolves its own catalogue, and an
 * API-style id the subscription doesn't carry fails the whole call with
 * "It may not exist or you may not have access to it" — `claude-sonnet-4-5`
 * does exactly that today. Use an alias (`sonnet`, `opus`, `haiku`), which
 * tracks whatever that tier currently is.
 */
import { spawn } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { resolveClaudeBin } from "../mcp-worker";
import { sanitizeAiError } from "./ai-error";

/** The subset of a Messages response that anthropic.ts actually reads. */
export interface CliResponse {
  content: Array<{
    type: string;
    text?: string;
    content?: Array<{ type?: string; url?: string }>;
  }>;
}

type ContentPart =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

export interface CliMessage {
  role: "user" | "assistant";
  content: string | ContentPart[];
}

export interface CliCallOptions {
  /** Goes to --append-system-prompt-file (a file, because CQ_SPEC is ~32 KB). */
  system?: string;
  messages: CliMessage[];
  /** A CLI alias — "sonnet" / "opus" / "haiku". Not an API model id. */
  model?: string;
  /** Allow WebSearch/WebFetch for this call (visualResearch needs it). */
  webSearch?: boolean;
  maxTurns?: number;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 10 * 60_000;
/** The CLI's own preamble costs ~25 k tokens a call, so don't run many at once. */
const MAX_CONCURRENT = Number(process.env.CLAUDE_CLI_CONCURRENCY) || 2;

const EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

let cachedBin: { bin: string | null; source: string } | null = null;

/** Where the CLI is, and how it was found. Memoized — the lookup globs directories. */
export function cliBin(): { bin: string | null; source: string } {
  if (!cachedBin) cachedBin = resolveClaudeBin(process.env);
  return cachedBin;
}

/** True when this transport can actually be used. */
export function cliAvailable(): boolean {
  return !!cliBin().bin;
}

/** Test seam. */
export function resetCliBinCache(): void {
  cachedBin = null;
}

// ── A small gate, so N simultaneous requests don't spawn N heavy processes ────
let active = 0;
const waiting: Array<() => void> = [];

async function acquire(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active++;
    return;
  }
  await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
}

function release(): void {
  active--;
  const next = waiting.shift();
  if (next) next();
}

/**
 * The child environment: the parent's, minus the nesting guards, minus the API
 * key. `CLAUDE_CODE_OAUTH_TOKEN` is left in place — it is what authenticates
 * the run on a server with no terminal to log in from.
 */
export function buildCliEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = { ...env };
  for (const k of ["CLAUDECODE", "CLAUDE_CODE_CHILD_SESSION", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SSE_PORT"]) {
    delete out[k];
  }
  delete out.ANTHROPIC_API_KEY;
  return out;
}

/**
 * Flatten a Messages array into one prompt, writing any inline images to disk
 * and replacing them with instructions to Read that path.
 *
 * The CLI has no image-content-block input: an image reaches the model only by
 * being read off the filesystem with the Read tool. So the base64 the HTTP path
 * would have posted is written into `dir` and named in the text instead.
 */
export function flattenMessages(messages: CliMessage[], dir: string): { prompt: string; imageCount: number } {
  let imageCount = 0;
  const turns: string[] = [];

  for (const msg of messages) {
    const parts: string[] = [];
    if (typeof msg.content === "string") {
      parts.push(msg.content);
    } else {
      for (const part of msg.content) {
        if (part.type === "text") {
          parts.push(part.text);
          continue;
        }
        const file = path.join(dir, `image-${++imageCount}${EXT[part.source.media_type] ?? ".png"}`);
        fs.writeFileSync(file, Buffer.from(part.source.data, "base64"));
        parts.push(`[Image ${imageCount}] Read this file to see it: ${file}`);
      }
    }
    const body = parts.join("\n\n");
    // A single user turn needs no role label; a real exchange does, or the
    // model cannot tell its own earlier reply from the new instruction.
    turns.push(messages.length > 1 ? `${msg.role === "user" ? "User" : "Assistant"}: ${body}` : body);
  }

  let prompt = turns.join("\n\n---\n\n");
  if (imageCount > 0) {
    prompt =
      `You have been given ${imageCount} image${imageCount > 1 ? "s" : ""} as ` +
      `file path${imageCount > 1 ? "s" : ""}. Use the Read tool on ` +
      `${imageCount > 1 ? "each one" : "it"} FIRST, then answer.\n\n${prompt}`;
  }
  return { prompt, imageCount };
}

/** Hostnames of any URLs the answer cites, so visualResearch can still report sources. */
export function extractSources(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>()[\]"']+/g) ?? [];
  const hosts = found.map((u) => {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  });
  return Array.from(new Set(hosts.filter(Boolean))).slice(0, 3);
}

interface CliResult {
  is_error?: boolean;
  result?: string;
  subtype?: string;
}

/** The CLI prints one JSON document on stdout; tolerate noise around it. */
function parseResult(stdout: string): CliResult | null {
  const text = stdout.trim();
  if (!text) return null;
  try {
    return JSON.parse(text) as CliResult;
  } catch {
    /* fall through to a line scan */
  }
  for (const line of text.split(/\r?\n/).reverse()) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    try {
      return JSON.parse(t) as CliResult;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

/**
 * Run one call. Resolves to a Messages-shaped response so the HTTP call sites
 * in anthropic.ts need no changes.
 */
export async function callClaudeCli(opts: CliCallOptions): Promise<CliResponse> {
  const { bin, source } = cliBin();
  if (!bin) {
    // 503: the server is misconfigured, not the request. sanitizeAiError keeps
    // provider wording out of the UI, so log the real reason here too.
    console.error(`[llm] Claude Code CLI unavailable — ${source}`);
    throw sanitizeAiError(503, `Claude Code CLI not found: ${source}`);
  }

  await acquire();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anvil-llm-"));
  try {
    const { prompt, imageCount } = flattenMessages(opts.messages, dir);

    const args = [
      "-p",
      "--output-format", "json",
      "--max-turns", String(opts.maxTurns ?? (imageCount > 0 ? 4 : 2)),
      // No --mcp-config alongside it, so: no MCP servers. Without this the
      // child would try to start whatever the nearest .mcp.json names.
      "--strict-mcp-config",
    ];
    if (opts.model) args.push("--model", opts.model);

    if (opts.system) {
      const sysFile = path.join(dir, "system.md");
      fs.writeFileSync(sysFile, opts.system, "utf8");
      // The FILE form, not the inline one: Windows caps a command line at
      // 32 767 characters and CQ_SPEC alone is about that long, so inline made
      // the spawn itself fail with ENAMETOOLONG (the same trap buildClaudeArgs
      // documents in mcp-worker.ts).
      args.push("--append-system-prompt-file", sysFile);
    }

    // Reading the images we just wrote is the only filesystem access needed.
    args.push("--add-dir", dir);
    const allowed = ["Read"];
    if (opts.webSearch) allowed.push("WebSearch", "WebFetch");
    args.push("--disallowedTools", "Bash", "Write", "Edit", "NotebookEdit", "Task");
    args.push("--allowedTools", ...allowed);

    const child = spawn(bin, args, {
      cwd: dir,                       // not the repo root — see the file header
      env: buildCliEnv(),
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));

    // The prompt goes on stdin: no argv length limit and no quoting to get wrong.
    child.stdin.write(prompt);
    child.stdin.end();

    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    const code = await new Promise<number | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    }).finally(() => clearTimeout(timer));

    if (timedOut) {
      console.error(`[llm] CLI call exceeded ${Math.round(timeoutMs / 1000)}s — killed`);
      throw sanitizeAiError(504, "the model took too long to answer");
    }

    const parsed = parseResult(stdout);
    if (!parsed || parsed.is_error || typeof parsed.result !== "string") {
      const detail = parsed?.result ?? stderr.slice(0, 500) ?? `exit ${code}`;
      console.error(`[llm] CLI call failed (exit ${code}): ${detail.slice(0, 500)}`);
      throw sanitizeAiError(502, detail);
    }

    const text = parsed.result.trim();
    const content: CliResponse["content"] = [{ type: "text", text }];
    if (opts.webSearch) {
      // Shaped like the API's web_search_tool_result blocks so visualResearch's
      // existing source extraction keeps working.
      content.push({
        type: "web_search_tool_result",
        content: extractSources(text).map((h) => ({ type: "web_search_result", url: `https://${h}` })),
      });
    }
    return { content };
  } finally {
    release();
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* a leftover temp dir is not worth failing the request over */
    }
  }
}
