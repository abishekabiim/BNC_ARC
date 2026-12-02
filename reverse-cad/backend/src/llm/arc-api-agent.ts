/**
 * The ARC engine, driven by the Claude API instead of the Claude Code CLI.
 *
 * ARC and AI are meant to differ in ONE thing: the credential. ARC runs the
 * installed `claude` binary on a subscription; AI runs this, the same method
 * over an API key — claim the request, read the drawing, build DSL, compile it
 * on the OCCT kernel, look at the result, fix it, push it, report. Everything
 * around the run (claiming, the push gate, attribution, timeouts, status) stays
 * in McpWorker and is shared, so a run looks identical in the app whichever
 * transport produced it.
 *
 * What is deliberately NOT shared: the CLI gets Claude Code's whole toolbox
 * (arbitrary Bash, Edit, Glob, …). This agent gets a small, explicit tool set
 * that covers what the worker prompt actually asks for. A narrower surface is
 * the point — it is reachable with nothing but an API key, so a deployment
 * needs no binary, no login, and no shell.
 *
 * Why a manual loop rather than the SDK tool runner: the runner is beta, and
 * the pinned SDK (0.104.1) predates its paused-turn resumption. The loop below
 * handles `pause_turn` explicitly and keeps every turn under our own cap.
 */
import Anthropic from "@anthropic-ai/sdk";
import * as fs from "fs";
import * as path from "path";
import { DSL_SPEC } from "../dsl-spec";
import { validateDsl } from "../dsl-validator";
import { compileDslSafe } from "../dsl-compile";
import type { McpEffort, McpRequest } from "../mcp-queue";

export type ArcAgentOutcome =
  | { kind: "done"; turns: number; toolCalls: number; summary?: string }
  | { kind: "error"; error: string; turns: number; toolCalls: number };

export type ArcAgentOpts = {
  req: McpRequest;
  /** ARC_WORKER_PROMPT.md — the same standing instructions the CLI gets. */
  systemPrompt: string;
  /** composeRequestPrompt() output — the same first user message the CLI gets. */
  userPrompt: string;
  /** http://localhost:<port> — the agent pushes through the same routes the MCP server uses. */
  backendUrl: string;
  apiKey: string;
  model: string;
  /** Everything the file tools may touch. Nothing outside it is readable or writable. */
  repoRoot: string;
  maxTurns: number;
  signal?: AbortSignal;
  log: (msg: string) => void;
  /**
   * Each step, for the app's status line.
   *
   * `tool` is the tool's own id, not prose: the app decides from it whether a
   * run is still working or on its last steps, and an id is a fixed vocabulary
   * while a sentence gets reworded.
   */
  onActivity?: (step: { tool: string; step: string; toolCalls: number }) => void;
};

/** 128 KB per file read — a DSL script or a report, never a STEP body. */
const MAX_READ_BYTES = 128 * 1024;
/** Output cap per turn. Streaming is used, so this can be generous. */
const MAX_TOKENS = 32_000;

/**
 * The dynamic-filtering web tools need a 4.6-or-later model; older ones 400 on
 * that type and accept only the basic variant. Same family check the rest of
 * the backend uses for thinking support.
 */
function modernWebTools(model: string): boolean {
  return /claude-(opus-(4-6|4-7|4-8|5)|sonnet-(4-6|5)|haiku-5|fable-5|mythos-5)/.test(model);
}

/** Adaptive thinking exists from 3.7 on; older models reject the field. */
function supportsAdaptiveThinking(model: string): boolean {
  return /claude-(3-7|opus-4|sonnet-4|haiku-4|opus-5|sonnet-5|haiku-5|fable-5|mythos-5)/.test(model);
}

/** The app's three effort levels map straight onto the API's. */
function effortOf(effort: McpEffort): "medium" | "high" | "xhigh" {
  return effort === "medium" ? "medium" : effort === "xhigh" ? "xhigh" : "high";
}

function mediaTypeOf(file: string): "image/png" | "image/jpeg" | "image/gif" | "image/webp" {
  switch (path.extname(file).toLowerCase()) {
    case ".png": return "image/png";
    case ".gif": return "image/gif";
    case ".webp": return "image/webp";
    default: return "image/jpeg";
  }
}

/**
 * Resolve a model-supplied path inside the repo, or throw.
 *
 * The path comes from model output, so it is untrusted: schema validation says
 * it is a string, not that it stays in the tree. Absolute paths and `..` are
 * rejected after resolution, and the root is canonicalised first so a symlinked
 * directory cannot be used to step outside it.
 */
export function safePath(repoRoot: string, rel: string): string {
  const root = fs.realpathSync(repoRoot);
  const target = path.resolve(root, rel);
  const relative = path.relative(root, target);
  if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
    throw new Error(`path escapes the project root: ${rel}`);
  }
  return target;
}

/** The tool surface. Mirrors what ARC_WORKER_PROMPT.md asks the engine to do. */
function toolDefs(): Anthropic.Tool[] {
  return [
    {
      name: "get_dsl_reference",
      description:
        "The full CAD DSL reference: every primitive, sketch op, boolean, transform, pattern and " +
        "sheet-metal call, with worked examples. Read it before writing DSL for the first time.",
      input_schema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "validate_cad",
      description:
        "Check DSL without showing it to the user: validates the syntax, then BUILDS it on the OCCT " +
        "kernel and reports the resulting size and volume. Use this after every edit. A build error " +
        "here is the real kernel error, not a guess.",
      input_schema: {
        type: "object",
        properties: { dsl: { type: "string", description: "The complete DSL script." } },
        required: ["dsl"],
        additionalProperties: false,
      },
    },
    {
      name: "preview_in_browser",
      description:
        "Build the DSL and push the model to the user's viewer. This is how the user sees the result. " +
        "Pushing is gated: a 2D → 3D run is refused until its dimension report accounts for every " +
        "callout. The refusal text says what is missing — fix that and push again.",
      input_schema: {
        type: "object",
        properties: {
          dsl: { type: "string", description: "The complete DSL script." },
          report: {
            type: "object",
            description: "The dimension report for a drawing-driven build (same shape the report file takes).",
            additionalProperties: true,
          },
        },
        required: ["dsl"],
        additionalProperties: false,
      },
    },
    {
      name: "read_file",
      description:
        "Read a UTF-8 file inside the project (a reference folder's SKILL.md, a saved DSL script, a " +
        "drawing's extracted text layer). Paths are relative to the project root.",
      input_schema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path relative to the project root." },
        },
        required: ["path"],
        additionalProperties: false,
      },
    },
    {
      name: "write_file",
      description:
        "Write a UTF-8 file inside the project — the part's DSL script, its SKILL.md, its dimension " +
        "report. Creates parent directories. Paths are relative to the project root.",
      input_schema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path relative to the project root." },
          contents: { type: "string" },
        },
        required: ["path", "contents"],
        additionalProperties: false,
      },
    },
    {
      name: "list_dir",
      description: "List the entries of a directory inside the project, to find a reference folder or a saved part.",
      input_schema: {
        type: "object",
        properties: { path: { type: "string", description: "Path relative to the project root." } },
        required: ["path"],
        additionalProperties: false,
      },
    },
    {
      name: "ask_user",
      description:
        "Ask the user one question and WAIT for the answer — used when the drawing does not state " +
        "something that changes the geometry (the draft angle of a plastic or cast part). The question " +
        "appears in their chat. Do not use it for anything the drawing already answers.",
      input_schema: {
        type: "object",
        properties: {
          text: { type: "string", description: "The question, in one sentence." },
          suggestions: { type: "array", items: { type: "string" }, description: "One-click answers." },
          unit: { type: "string", description: "Unit shown beside the input, e.g. \"°\" or \"mm\"." },
        },
        required: ["text"],
        additionalProperties: false,
      },
    },
    {
      name: "mark_request_done",
      description:
        "End the run. Call it once, after the model is pushed and its files are written. Pass `error` " +
        "only if the request genuinely could not be fulfilled.",
      input_schema: {
        type: "object",
        properties: {
          summary: { type: "string", description: "One line on what was built." },
          error: { type: "string", description: "Why it failed, if it did." },
        },
        additionalProperties: false,
      },
    },
  ];
}

/** What a tool call produced, plus whether it ends the run. */
type ToolOutcome = { content: string; isError?: boolean; finished?: ArcAgentOutcome; step?: string };

/**
 * One human-readable line per tool, shown while the user waits.
 *
 * Mirrors describeToolUse() on the CLI side so an AI run reads the same as an
 * ARC run — the app shows the phase, not this text, but the text is what the
 * badge's tooltip carries.
 */
function describeTool(name: string, input: Record<string, unknown>): string {
  switch (name) {
    case "get_dsl_reference": return "reading the DSL reference";
    case "validate_cad": return "building and checking the model";
    case "preview_in_browser": return "pushing the model";
    case "read_file": return `reading ${String(input.path ?? "a file").split(/[\\/]/).pop()}`;
    case "write_file": return `writing ${String(input.path ?? "a file").split(/[\\/]/).pop()}`;
    case "list_dir": return "looking through the library";
    case "ask_user": return "waiting for your answer";
    case "mark_request_done": return "finishing";
    case "web_search": return "researching";
    default: return name;
  }
}

export async function runArcApiAgent(opts: ArcAgentOpts): Promise<ArcAgentOutcome> {
  const { req, backendUrl, repoRoot, log, onActivity } = opts;
  const client = new Anthropic({ apiKey: opts.apiKey });

  let turns = 0;
  let toolCalls = 0;
  let finished: ArcAgentOutcome | undefined;

  const post = async (url: string, body: unknown): Promise<{ status: number; text: string }> => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
    return { status: r.status, text: await r.text().catch(() => "") };
  };

  async function runTool(name: string, input: Record<string, unknown>): Promise<ToolOutcome> {
    switch (name) {
      case "get_dsl_reference":
        return { content: DSL_SPEC };

      case "validate_cad": {
        const dsl = String(input.dsl ?? "");
        const v = validateDsl(dsl);
        if (!v.ok) return { content: `INVALID: ${v.error}`, isError: true };
        try {
          const step = await compileDslSafe(dsl, "step");
          return { content: `OK — builds on the kernel. STEP is ${step.length} bytes.` };
        } catch (e) {
          // The kernel's own message, verbatim: it names the failing operation.
          return { content: `BUILD FAILED: ${(e as Error).message}`, isError: true };
        }
      }

      case "preview_in_browser": {
        const dsl = String(input.dsl ?? "");
        const v = validateDsl(dsl);
        if (!v.ok) return { content: `INVALID, not pushed: ${v.error}`, isError: true };
        const body: Record<string, unknown> = { dsl };
        if (input.report && typeof input.report === "object") body.report = input.report;
        const r = await post(`${backendUrl}/api/preview`, body);
        if (r.status === 409) {
          // The push gate — the run is told what to do, not merely refused.
          return { content: `PUSH REFUSED: ${r.text}`, isError: true };
        }
        if (r.status >= 400) return { content: `push failed (${r.status}): ${r.text}`, isError: true };
        return { content: `Pushed. ${r.text}`, step: "pushed the model to the viewer" };
      }

      case "read_file": {
        const file = safePath(repoRoot, String(input.path ?? ""));
        const stat = await fs.promises.stat(file);
        if (stat.size > MAX_READ_BYTES) {
          return { content: `file is ${stat.size} bytes, over the ${MAX_READ_BYTES} byte read limit`, isError: true };
        }
        return { content: await fs.promises.readFile(file, "utf8") };
      }

      case "write_file": {
        const file = safePath(repoRoot, String(input.path ?? ""));
        await fs.promises.mkdir(path.dirname(file), { recursive: true });
        await fs.promises.writeFile(file, String(input.contents ?? ""), "utf8");
        return {
          content: `written (${Buffer.byteLength(String(input.contents ?? ""), "utf8")} bytes)`,
          step: `wrote ${path.relative(repoRoot, file)}`,
        };
      }

      case "list_dir": {
        const dir = safePath(repoRoot, String(input.path ?? ""));
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });
        return { content: entries.map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).join("\n") || "(empty)" };
      }

      case "ask_user": {
        const asked = await post(`${backendUrl}/api/mcp-request/${encodeURIComponent(req.id)}/question`, {
          text: String(input.text ?? ""),
          suggestions: Array.isArray(input.suggestions) ? input.suggestions : undefined,
          unit: input.unit,
        });
        if (asked.status >= 400) return { content: `could not ask: ${asked.text}`, isError: true };
        // Long-poll for the answer, exactly as ask-cli does.
        const r = await fetch(
          `${backendUrl}/api/mcp-request/${encodeURIComponent(req.id)}/answer?wait=600`,
          { signal: opts.signal },
        );
        const text = await r.text().catch(() => "");
        return { content: text || "(no answer yet)" };
      }

      case "mark_request_done": {
        const error = typeof input.error === "string" && input.error.trim() ? input.error.trim() : undefined;
        const summary = typeof input.summary === "string" ? input.summary : undefined;
        // The worker records the verdict itself when the agent returns, so this
        // only ends the loop — it must not also close the queue entry, or the
        // request would be completed twice.
        return {
          content: error ? "recorded as failed" : "recorded as done",
          finished: error
            ? { kind: "error", error, turns, toolCalls }
            : { kind: "done", turns, toolCalls, summary },
        };
      }

      default:
        return { content: `unknown tool: ${name}`, isError: true };
    }
  }

  // ── The first user message: the prompt, plus every attached image ──────────
  const first: Anthropic.ContentBlockParam[] = [];
  const images = req.imagePaths?.length ? req.imagePaths : req.imagePath ? [req.imagePath] : [];
  for (const file of images) {
    try {
      const data = await fs.promises.readFile(file);
      first.push({
        type: "image",
        source: { type: "base64", media_type: mediaTypeOf(file), data: data.toString("base64") },
      });
    } catch (e) {
      log(`#${req.id} could not read attachment ${file}: ${(e as Error).message}`);
    }
  }
  first.push({ type: "text", text: opts.userPrompt });

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: first }];
  const tools = [
    ...toolDefs(),
    modernWebTools(opts.model)
      ? ({ type: "web_search_20260209", name: "web_search", max_uses: 8 } as const)
      : ({ type: "web_search_20250305", name: "web_search", max_uses: 8 } as const),
  ];

  log(`#${req.id} → API agent (${opts.model}, effort=${effortOf(req.effort)}${images.length ? `, +${images.length} image(s)` : ""})`);

  while (turns < opts.maxTurns) {
    if (opts.signal?.aborted) return { kind: "error", error: "cancelled", turns, toolCalls };
    turns++;

    const stream = client.messages.stream(
      {
        model: opts.model,
        max_tokens: MAX_TOKENS,
        system: opts.systemPrompt,
        messages,
        tools,
        output_config: { effort: effortOf(req.effort) },
        ...(supportsAdaptiveThinking(opts.model) ? { thinking: { type: "adaptive" as const } } : {}),
      },
      { signal: opts.signal },
    );

    let message: Anthropic.Message;
    try {
      message = await stream.finalMessage();
    } catch (e) {
      if (e instanceof Anthropic.APIError) {
        return { kind: "error", error: `model API error: ${e.message}`, turns, toolCalls };
      }
      return { kind: "error", error: (e as Error).message, turns, toolCalls };
    }

    // A refusal can cut a tool_use off mid-input — never run that turn's tools.
    if (message.stop_reason === "refusal") {
      return { kind: "error", error: "the model declined this request", turns, toolCalls };
    }
    // A server tool (web search) hit its per-turn limit: hand the turn back.
    if (message.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: message.content });
      continue;
    }

    const toolUses = message.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
    );

    if (message.stop_reason === "max_tokens" && toolUses.length) {
      // Truncated input usually still parses, so it would run on bad arguments.
      return { kind: "error", error: "a tool call was truncated (max_tokens)", turns, toolCalls };
    }

    if (!toolUses.length) {
      // No tools left to run. The engine is expected to end through
      // mark_request_done; a plain stop means it stopped without pushing.
      const said = message.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text).join(" ").trim();
      return said
        ? { kind: "error", error: `ended without finishing: ${said.slice(0, 300)}`, turns, toolCalls }
        : { kind: "error", error: "ended without finishing", turns, toolCalls };
    }

    messages.push({ role: "assistant", content: message.content });

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of toolUses) {
      toolCalls++;
      const input = (call.input ?? {}) as Record<string, unknown>;
      // Reported BEFORE the call, not after: ask_user can wait minutes and a
      // kernel build takes seconds, so announcing a step only once it finished
      // would leave the user watching the previous one the whole time.
      onActivity?.({ tool: call.name, step: describeTool(call.name, input), toolCalls });
      let out: ToolOutcome;
      try {
        out = await runTool(call.name, input);
      } catch (e) {
        out = { content: `${call.name} failed: ${(e as Error).message}`, isError: true };
      }
      if (out.step) onActivity?.({ tool: call.name, step: out.step, toolCalls });
      results.push({
        type: "tool_result",
        tool_use_id: call.id,
        content: out.content.slice(0, 60_000),
        ...(out.isError ? { is_error: true } : {}),
      });
      if (out.finished) finished = out.finished;
    }

    // Every result goes back in ONE user message, including the errors —
    // splitting them teaches the model to stop calling tools in parallel.
    messages.push({ role: "user", content: results });

    if (finished) return { ...finished, turns, toolCalls };
  }

  return { kind: "error", error: `ran out of turns (${opts.maxTurns})`, turns, toolCalls };
}
