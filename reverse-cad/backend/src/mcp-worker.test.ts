import { describe, it, expect, vi, afterEach } from "vitest";
import { EventEmitter } from "events";
import * as fs from "fs";
import * as os from "os";
import * as nodePath from "path";
import { PassThrough } from "stream";
import type { ChildProcess } from "child_process";
import { McpQueue, type McpRequest } from "./mcp-queue";
import {
  resolveClaudeBin,
  buildClaudeArgs,
  buildChildEnv,
  composeRequestPrompt,
  parseClaudeJson,
  decideOutcome,
  describeToolUse,
  ClaudeStreamTracker,
  createMcpWorker,
  loadWorkerConfig,
  DEFAULT_ALLOWED_TOOLS,
  DEFAULT_DISALLOWED_TOOLS,
  type WorkerConfig,
  type BinProbe,
  type SpawnFn,
} from "./mcp-worker";

// ── fixtures ──────────────────────────────────────────────────────────────────

function cfg(over: Partial<WorkerConfig> = {}): WorkerConfig {
  return {
    enabled: true,
    claudeBin: "C:/fake/claude.exe",
    binSource: "test",
    repoRoot: "d:/repo",
    backendUrl: "http://localhost:4000",
    promptFile: "d:/repo/missing-prompt.md", // falls back to the built-in prompt
    uploadDir: "C:/tmp/uploads",
    // Nothing on disk: the library check yields no briefing, so these tests
    // exercise the worker itself and not the reference resolver.
    referencesDir: "d:/repo/no-such-references",
    maxTurns: 42,
    timeoutMs: 30 * 60_000,
    permissionMode: "acceptEdits",
    allowedTools: DEFAULT_ALLOWED_TOOLS,
    disallowedTools: DEFAULT_DISALLOWED_TOOLS,
    passApiKey: false,
    killGraceMs: 15_000,
    claimTtlMs: 35 * 60_000,
    postDoneGraceMs: 60_000,
    preemptOnNewRequest: false, // opted into per-test; most tests assert FIFO behaviour
    // Production default is false (the model at done is final). The fixture keeps
    // the old flow so the slot-handover tests below still mean what they say;
    // the refinement-off tests opt out explicitly.
    refineAfterDone: true,
    preflight: false,
    // The CLI is what these tests exercise (they assert on spawned args); the
    // API transport has its own tests.
    engineTransport: "cli",
    apiModel: "claude-opus-5-5",
    ...over,
  };
}

function req(over: Partial<McpRequest> = {}): McpRequest {
  return { id: "7", prompt: "create a coffee mug", effort: "high", status: "claimed", createdAt: 1, attempts: 1, ...over };
}

type FakeChild = ChildProcess & { input: () => string; finish: (code: number | null, stdoutText?: string, stderrText?: string) => void };

function fakeChild(pid = 4242): FakeChild {
  const c = new EventEmitter() as unknown as FakeChild;
  (c as { pid: number }).pid = pid;
  const stdout = new PassThrough(), stderr = new PassThrough(), stdin = new PassThrough();
  Object.assign(c, { stdout, stderr, stdin });
  let input = "";
  stdin.on("data", (d) => { input += String(d); });
  c.input = () => input;
  c.finish = (code, out, err) => {
    if (err) stderr.write(err);
    if (out) stdout.write(out);
    setImmediate(() => c.emit("exit", code));
  };
  return c;
}

const tick = () => new Promise((r) => setTimeout(r, 15));

function harness(over: Partial<WorkerConfig> = {}) {
  const queue = new McpQueue({ persistPath: null });
  let pushCount = 0;
  const spawned: { bin: string; args: string[]; child: FakeChild; cwd: string; env: NodeJS.ProcessEnv }[] = [];
  const spawnImpl: SpawnFn = (bin, args, opts) => {
    const child = fakeChild(1000 + spawned.length);
    spawned.push({ bin, args, child, cwd: opts.cwd, env: opts.env });
    return child;
  };
  const killTree = vi.fn((pid: number | undefined) => {
    const s = spawned.find((x) => x.child.pid === pid);
    s?.child.finish(null);
  });
  const logs: string[] = [];
  let clock = 1_000_000;
  const worker = createMcpWorker({
    queue, cfg: cfg(over), getPushCount: () => pushCount, log: (m) => logs.push(m),
    spawnImpl, killTree, timers: false, now: () => clock,
  });
  return {
    queue, worker, spawned, logs, killTree,
    push: () => { pushCount++; },
    advance: (ms: number) => { clock += ms; },
  };
}

const okJson = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ type: "result", is_error: false, result: "Pushed the mug.", num_turns: 9, duration_ms: 12345, session_id: "sess-1", ...extra });

// ── pure helpers ──────────────────────────────────────────────────────────────

describe("resolveClaudeBin", () => {
  const probe = (files: string[], dirs: Record<string, string[]> = {}, platform: NodeJS.Platform = "win32"): BinProbe => ({
    exists: (p) => files.includes(p.replace(/\\/g, "/")),
    listDir: (d) => dirs[d.replace(/\\/g, "/")] ?? [],
    platform,
    home: "C:/Users/me",
  });

  it("honours ARC_CLAUDE_BIN and reports a bad path instead of falling through", () => {
    expect(resolveClaudeBin({ ARC_CLAUDE_BIN: "C:/x/claude.exe" }, probe(["C:/x/claude.exe"]))).toEqual({ bin: "C:/x/claude.exe", source: "ARC_CLAUDE_BIN" });
    const r = resolveClaudeBin({ ARC_CLAUDE_BIN: "C:/gone.exe" }, probe(["C:/Users/me/.local/bin/claude.exe"]));
    expect(r.bin).toBeNull();
    expect(r.source).toMatch(/missing file/);
  });

  it("prefers the native installer, then PATH, then the newest VS Code extension binary", () => {
    const ext = "C:/Users/me/.vscode/extensions";
    const dirs = { [ext]: ["anthropic.claude-code-2.1.9-win32-x64", "anthropic.claude-code-2.1.251-win32-x64", "anthropic.claude-code-2.1.30-win32-x64", "other.ext-1.0.0"] };
    const newest = `${ext}/anthropic.claude-code-2.1.251-win32-x64/resources/native-binary/claude.exe`;
    const older = `${ext}/anthropic.claude-code-2.1.30-win32-x64/resources/native-binary/claude.exe`;
    expect(resolveClaudeBin({}, probe(["C:/Users/me/.local/bin/claude.exe", newest], dirs)).source).toMatch(/native installer/);
    expect(resolveClaudeBin({ PATH: "C:/bin;C:/other" }, probe(["C:/other/claude.exe", newest], dirs))).toEqual({ bin: path("C:/other/claude.exe"), source: "PATH" });
    const viaExt = resolveClaudeBin({}, probe([older, newest], dirs));
    expect(viaExt.bin?.replace(/\\/g, "/")).toBe(newest);
    expect(viaExt.source).toMatch(/2\.1\.251/);
    expect(resolveClaudeBin({}, probe([], dirs)).bin).toBeNull();
  });
});

// path.join normalises separators per platform; mirror that for the PATH expectation.
function path(p: string): string {
  return process.platform === "win32" ? p.replace(/\//g, "\\") : p;
}

describe("buildClaudeArgs / composeRequestPrompt / buildChildEnv", () => {
  it("builds a headless, non-interactive invocation with the request's effort and the upload dir", () => {
    const args = buildClaudeArgs(req({ effort: "xhigh" }), cfg({ model: "claude-opus-5" }), "SYSTEM");
    // stream-json (needs --verbose in print mode) so the worker can report live steps.
    expect(args.slice(0, 4)).toEqual(["-p", "--output-format", "stream-json", "--verbose"]);
    expect(args).toContain("--permission-mode");
    expect(args[args.indexOf("--permission-mode") + 1]).toBe("acceptEdits");
    expect(args[args.indexOf("--max-turns") + 1]).toBe("42");
    expect(args[args.indexOf("--effort") + 1]).toBe("xhigh");
    expect(args[args.indexOf("--model") + 1]).toBe("claude-opus-5");
    expect(args[args.indexOf("--append-system-prompt") + 1]).toBe("SYSTEM");
    expect(args[args.indexOf("--add-dir") + 1]).toBe("C:/tmp/uploads");
    // The worker already claimed the request — Claude must not claim another.
    const dis = args.indexOf("--disallowedTools");
    expect(args.slice(dis + 1)).toContain("mcp__bnc-arc-cad__get_pending_request");
    expect(args.slice(dis + 1)).toContain("AskUserQuestion");
    // Variadic lists come last so they cannot swallow a later flag.
    expect(args.indexOf("--allowedTools")).toBeGreaterThan(args.indexOf("--add-dir"));
    expect(args).not.toContain("--model-x");
    expect(buildClaudeArgs(req(), cfg(), "")).not.toContain("--append-system-prompt");
  });

  it("passes the standing instructions as a FILE PATH, never inline", () => {
    // Windows caps a command line at 32767 characters. ARC_WORKER_PROMPT.md is about
    // 32 KB on its own, so the inline form overflowed argv and every spawn died with
    // ENAMETOOLONG before the worker existed to report it (2026-09-21).
    const file = "C:/repo/reverse-cad/backend/worker/ARC_WORKER_PROMPT.md";
    const huge = "x".repeat(32_000);
    const args = buildClaudeArgs(req(), cfg(), huge, file);
    expect(args).toContain("--append-system-prompt-file");
    expect(args[args.indexOf("--append-system-prompt-file") + 1]).toBe(file);
    expect(args).not.toContain("--append-system-prompt");
    expect(args).not.toContain(huge);
    // The whole command line, quoting included, has to stay far below the cap.
    const argvChars = args.reduce((n, a) => n + a.length + 3, 0);
    expect(argvChars).toBeLessThan(8_000);
  });

  it("still accepts an inline prompt when no file is available", () => {
    // The fallback prompt is a few hundred characters and cannot overflow argv.
    const args = buildClaudeArgs(req(), cfg(), "FALLBACK");
    expect(args[args.indexOf("--append-system-prompt") + 1]).toBe("FALLBACK");
    expect(args).not.toContain("--append-system-prompt-file");
  });

  it("puts the request id, effort, image path and prompt on stdin and tells Claude it is already claimed", () => {
    const text = composeRequestPrompt(req({ id: "12", imagePath: "C:/tmp/uploads/req-12.png", attempts: 2 }));
    expect(text).toMatch(/request #12/);
    expect(text).toMatch(/ALREADY CLAIMED/);
    expect(text).toMatch(/Do NOT call get_pending_request/);
    expect(text).toMatch(/Effort: high/);
    expect(text).toMatch(/Reference image: C:\/tmp\/uploads\/req-12\.png/);
    expect(text).toMatch(/Attempt: 2/);
    expect(text).toMatch(/create a coffee mug/);
    expect(text).toMatch(/mark_request_done with id "12"/);
    expect(composeRequestPrompt(req())).toMatch(/Reference image: none/);
  });

  it("strips the nested-session guard and the backend's API key, and points MCP at this backend", () => {
    const env = buildChildEnv({ PATH: "x", CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", ANTHROPIC_API_KEY: "sk-secret" }, cfg());
    expect(env.CLAUDECODE).toBeUndefined();
    expect(env.CLAUDE_CODE_ENTRYPOINT).toBeUndefined();
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.PATH).toBe("x");
    expect(env.BNC_ARC_BACKEND_URL).toBe("http://localhost:4000");
    expect(buildChildEnv({ ANTHROPIC_API_KEY: "sk" }, cfg({ passApiKey: true })).ANTHROPIC_API_KEY).toBe("sk");
  });

  it("lists every attached page and text layer, and tells an image build to name the part before done", () => {
    const multi = composeRequestPrompt(req({
      id: "3", imagePath: "C:/u/req-3-p1.jpg", imagePaths: ["C:/u/req-3-p1.jpg", "C:/u/req-3-p2.jpg"], textPaths: ["C:/u/req-3-p1.txt"],
    }));
    expect(multi).toMatch(/Reference image: C:\/u\/req-3-p1\.jpg/);
    expect(multi).toMatch(/Additional reference images \(1[^\n]*C:\/u\/req-3-p2\.jpg/);
    expect(multi).toMatch(/Drawing text layer[^\n]*C:\/u\/req-3-p1\.txt/);
    expect(multi).toMatch(/POST \/api\/preview\/target[\s\S]{0,200}"name"/);
    // The path only holds if the run is told the exact steps and what to skip —
    // and, since the user chose accuracy over speed, that there is no clock on
    // getting the dimensions right.
    expect(multi).toMatch(/FIXED PATH/);
    expect(multi).not.toMatch(/MINUTE BUDGET/);
    expect(multi).toMatch(/no time limit on matching the drawing/);
    expect(multi).toMatch(/ONE build-cli run/);
    expect(multi).toMatch(/--expect=/);
    expect(multi).toMatch(/--expect-holes=/);
    expect(multi).toMatch(/DO NOT[\s\S]{0,120}read this project's source code/);
    const single = composeRequestPrompt(req({ imagePath: "C:/u/one.png", imagePaths: ["C:/u/one.png"] }));
    expect(single).not.toMatch(/Additional reference images/);
    expect(single).not.toMatch(/Drawing text layer/);
    expect(single).toMatch(/assets\/references\/<name>\//);
    expect(composeRequestPrompt(req())).not.toMatch(/2D → 3D build/);
  });

  it("turns an image build into an IMPROVE when the library already holds the drawing", () => {
    // The image path normally bans reference folders outright. A stored-drawing
    // briefing has to invert that for the matched folder, or the run rebuilds a
    // model that already exists (and, saving under the same name, overwrites it).
    const brief = "STORED DRAWING MATCH: **this drawing is ALREADY BUILT - `vee notch eye link`**.";
    const hit = composeRequestPrompt(req({ imagePath: "C:/u/one.png", imagePaths: ["C:/u/one.png"] }), brief);
    expect(hit).toMatch(/1a\. READ THE STORED MODEL/);
    expect(hit).toMatch(/any reference folder OTHER than the matched one below/);
    expect(hit).toContain(brief);
  });

  it("leaves the from-scratch image path untouched when nothing in the library matches", () => {
    const miss = composeRequestPrompt(req({ imagePath: "C:/u/one.png", imagePaths: ["C:/u/one.png"] }), null);
    expect(miss).not.toMatch(/1a\. READ THE STORED MODEL/);
    expect(miss).toMatch(/read the shape library, INDEX\.md or any reference folder;/);
    // A text prompt's own library briefing must not trip the image-only step.
    const text = composeRequestPrompt(req(), "LIBRARY CHECK: **folder hit**");
    expect(text).not.toMatch(/1a\. READ THE STORED MODEL/);
  });

  it("tells the run whether it may refine after done, and what to verify before its single push", () => {
    const off = composeRequestPrompt(req());
    expect(off).toMatch(/Refinement after done: OFF/);
    expect(off).toMatch(/Verify BEFORE the push/);
    expect(off).toMatch(/dimensioned drawing/);
    const on = composeRequestPrompt(req(), null, { refineAfterDone: true });
    expect(on).toMatch(/Refinement after done: ALLOWED/);
    expect(on).not.toMatch(/Verify BEFORE the push/);
  });
});

describe("loadWorkerConfig", () => {
  const probe: BinProbe = { exists: () => false, listDir: () => [], platform: "win32", home: "C:/u" };
  it("leaves refinement after done OFF unless ARC_REFINE_AFTER_DONE=1, and points the run at this backend's port", () => {
    const opts = { port: 4001, uploadDir: "C:/tmp/up", probe };
    expect(loadWorkerConfig({}, opts).refineAfterDone).toBe(false);
    expect(loadWorkerConfig({ ARC_REFINE_AFTER_DONE: "0" }, opts).refineAfterDone).toBe(false);
    expect(loadWorkerConfig({ ARC_REFINE_AFTER_DONE: "1" }, opts).refineAfterDone).toBe(true);
    expect(loadWorkerConfig({}, opts).backendUrl).toBe("http://localhost:4001");
  });
});

describe("a drawing check: a model exists, a drawing says what it should be", () => {
  const check = (over: Partial<McpRequest> = {}) => req({
    id: "31", kind: "drawing-check", prompt: "Check this model against the drawing and correct what differs",
    imagePath: "C:/u/req-9-p1.png", imagePaths: ["C:/u/req-9-p1.png"],
    modelPath: "C:/u/req-9-model.dsl", checkPath: "C:/u/req-9-check.json", ...over,
  });

  it("is given the model's script and a place for its findings - and is told NOT to build from the drawing", () => {
    const text = composeRequestPrompt(check());
    expect(text).toMatch(/^ARC web-app request #31 — ALREADY CLAIMED/);
    expect(text).toContain("Drawing: C:/u/req-9-p1.png");
    expect(text).toContain("Model script: C:/u/req-9-model.dsl");
    expect(text).toContain("Comparison report (you write it): C:/u/req-9-check.json");
    expect(text).toContain("DRAWING CHECK — FIXED PATH. This is NOT a 2D → 3D build");
    expect(text).toContain("C:/u/req-9-model-corrected.dsl");
    expect(text).toMatch(/If the model already agreed with every callout: push NOTHING/);
    expect(text).toMatch(/"status": "corrected"/);
    expect(text).not.toContain("2D → 3D BUILD — FIXED PATH");           // the build path would have it rebuilt from scratch
    expect(text).not.toMatch(/Reference image:/);
    expect(text).toContain('mark_request_done with id "31"');
  });

  // The user's question, 2026-10-13: "can we edit STP directly based on mismatches identified".
  it("corrects a piece kept from an imported STEP by a direct edit of the solid - and says what it could not correct", () => {
    const text = composeRequestPrompt(check());
    expect(text).toContain('box(w, d, h, "imported:<key>")');
    expect(text).toMatch(/corrected by a DIRECT EDIT after the script's last line/);
    expect(text).toContain('offset(part, d, "z", at) moves the flat faces at that position');
    expect(text).toContain('offset(part, d, "x", at, "above") lengthens or');
    expect(text).toContain('offset(part, d, "r", radius) resizes its full round faces');
    expect(text).toMatch(/What no direct edit can answer stays a mismatch,\s+with the reason/);
    // the corrected script is measured, and the rows say where - so that the app can measure them itself
    expect(text).toMatch(/--expect-holes=R3x8,R4x8 whenever the drawing shows holes, and --measure/);
    expect(text).toMatch(/status is "ok", "corrected", "added", "removed", "mismatch" or "unclear"/);
    expect(text).toMatch(/say where the CORRECTED solid has it.*"at": \{"axis": "z", "from": 0, "to": 20\}/s);
    // (comparing only changes nothing: no edit of any kind is offered there)
    expect(composeRequestPrompt(check({ reportOnly: true }))).not.toContain("DIRECT EDIT");
  });

  it("names every page of the drawing and its text layer", () => {
    const text = composeRequestPrompt(check({ imagePaths: ["C:/u/req-9-p1.png", "C:/u/req-9-p2.png"], textPaths: ["C:/u/req-9-p1.txt"] }));
    expect(text).toContain("More pages / views of the same drawing (Read EVERY one): C:/u/req-9-p2.png");
    expect(text).toContain("Drawing text layer");
  });

  it("is handed the team's modelling standard when one is loaded - as is a 2D → 3D build", () => {
    const std = "D:/app/assets/standards/loaded/SKILL.md";
    expect(composeRequestPrompt(check(), null, { standardsPath: std })).toContain(`Modelling standard (the team's skill file`);
    expect(composeRequestPrompt(check(), null, { standardsPath: std })).toContain(std);
    expect(composeRequestPrompt(req({ imagePath: "C:/u/one.png" }), null, { standardsPath: std })).toContain(std);
    expect(composeRequestPrompt(req({ imagePath: "C:/u/one.png" }))).not.toContain("Modelling standard");
  });

  it("is finished by its written report: a check that finds nothing to correct pushes nothing", async () => {
    const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "arc-check-test-"));
    try {
      const report = nodePath.join(dir, "check.json");
      let asked = 0;
      const queue = new McpQueue({ persistPath: null });
      const spawned: FakeChild[] = [];
      const worker = createMcpWorker({
        queue, cfg: cfg(), getPushCount: () => 0, timers: false,
        spawnImpl: () => { const c = fakeChild(2000 + spawned.length); spawned.push(c); return c; },
        getStandardsPath: () => { asked++; return "D:/std/SKILL.md"; },
      });
      const silent = queue.enqueue({ prompt: "check", imagePath: "C:/u/a-p1.png", kind: "drawing-check", modelPath: "C:/u/a-model.dsl", checkPath: report });
      worker.start();
      await tick();
      expect(asked).toBe(1);
      expect(spawned[0]!.input()).toContain("Modelling standard (the team's skill file");
      expect(spawned[0]!.input()).toContain("DRAWING CHECK — FIXED PATH");
      fs.writeFileSync(report, JSON.stringify({ changed: false, summary: "all 6 callouts agree", callouts: [] }));
      spawned[0]!.finish(0, okJson({ result: "Nothing to correct." }));
      await tick();
      expect(queue.get(silent.id)?.status).toBe("done");

      // ...and one that wrote no report and pushed nothing has not done its job
      const lost = queue.enqueue({ prompt: "check again", imagePath: "C:/u/b-p1.png", kind: "drawing-check", modelPath: "C:/u/b-model.dsl", checkPath: nodePath.join(dir, "never.json") });
      worker.kick();
      await tick();
      spawned[1]!.finish(0, okJson({ result: "I looked at it." }));
      await tick();
      expect(queue.get(lost.id)?.status).toBe("error");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("parseClaudeJson / decideOutcome", () => {
  it("parses a clean document, a document after log noise, and rejects garbage", () => {
    expect(parseClaudeJson(okJson())?.num_turns).toBe(9);
    expect(parseClaudeJson(`warning: something\n${okJson()}\n`)?.session_id).toBe("sess-1");
    expect(parseClaudeJson("")).toBeNull();
    expect(parseClaudeJson("not json at all")).toBeNull();
  });

  const base = { exitCode: 0, timedOut: false, parsed: JSON.parse(okJson()), pushed: true, stderrTail: "", timeoutMs: 60_000 };

  it("is done only when the run succeeded AND a preview reached the backend", () => {
    expect(decideOutcome(base).kind).toBe("done");
    const noPush = decideOutcome({ ...base, pushed: false });
    expect(noPush.kind).toBe("error");
    expect(noPush.error).toMatch(/without pushing a model/);
  });

  it("maps timeouts, non-zero exits and Claude-reported errors to failures", () => {
    expect(decideOutcome({ ...base, timedOut: true }).error).toMatch(/timed out after 1 min/);
    expect(decideOutcome({ ...base, exitCode: 1, parsed: null, stderrTail: "boom" }).error).toMatch(/exited with code 1: boom/);
    expect(decideOutcome({ ...base, parsed: { is_error: true, result: "rate limited" } }).error).toMatch(/Claude Code: rate limited/);
  });

  it("treats 'not logged in' as an auth problem to requeue, not a failed request", () => {
    const o = decideOutcome({ ...base, pushed: false, parsed: { is_error: true, result: "Not logged in · Please run /login" } });
    expect(o.kind).toBe("requeue_auth");
  });
});

describe("ClaudeStreamTracker / describeToolUse", () => {
  const ev = (o: unknown) => JSON.stringify(o) + "\n";
  const toolUse = (name: string, input: Record<string, unknown> = {}) =>
    ev({ type: "assistant", message: { content: [{ type: "text", text: "Working on it." }, { type: "tool_use", name, input }] } });

  it("tracks the latest tool call as a human-readable step and counts calls", () => {
    let t = 100;
    const tr = new ClaudeStreamTracker(() => t);
    tr.feed(ev({ type: "system", subtype: "init" }));
    tr.feed(toolUse("Read", { file_path: "d:\\repo\\references\\INDEX.md" }));
    expect(tr.activity).toMatchObject({ step: "reading INDEX.md", tool: "Read", toolCalls: 1, at: 100 });
    t = 200;
    // Split across chunks mid-line — must still parse.
    const line = toolUse("mcp__bnc-arc-cad__validate_cad", { dsl: "a = box(1,1,1)" });
    tr.feed(line.slice(0, 20)); tr.feed(line.slice(20));
    expect(tr.activity).toMatchObject({ step: "validating parts with the CAD kernel", toolCalls: 2, at: 200 });
    expect(tr.lastText).toBe("Working on it.");
    expect(tr.result).toBeNull();
    tr.feed(ev({ type: "result", is_error: false, result: "done", num_turns: 3, duration_ms: 42, session_id: "s" }));
    expect(tr.result).toMatchObject({ num_turns: 3, session_id: "s" });
  });

  it("accepts a plain json-format document (no type) as the result, and ignores noise", () => {
    const tr = new ClaudeStreamTracker();
    tr.feed("warning: something\n{not json\n");
    tr.feed(JSON.stringify({ is_error: true, result: "Not logged in · Please run /login" })); // no trailing newline
    expect(tr.result).toBeNull();
    tr.end();
    expect(tr.result?.is_error).toBe(true);
  });

  it("describes the tools the worker's Claude actually uses", () => {
    expect(describeToolUse("mcp__bnc-arc-cad__preview_in_browser", {})).toBe("pushing the model to the browser");
    expect(describeToolUse("mcp__bnc-arc-cad__mark_request_done", {})).toBe("marking the request done");
    expect(describeToolUse("Write", { file_path: "/x/y/pizza-makeline.dsl" })).toBe("writing pizza-makeline.dsl");
    expect(describeToolUse("Bash", { command: "npx tsx scripts/occt-check.ts a.dsl", description: "Build the model" })).toBe("running: Build the model");
    expect(describeToolUse("PowerShell", { command: "node push.mjs" })).toBe("running: node push.mjs");
    expect(describeToolUse("Skill", { skill: "create-royal-enfield" })).toBe("using skill create-royal-enfield");
    expect(describeToolUse("mcp__other__thing", {})).toBe("thing");
  });
});

// ── the worker loop with a fake claude ────────────────────────────────────────

describe("McpWorker", () => {
  it("claims the pending request, spawns claude headlessly in the repo root, feeds the prompt on stdin, and marks it done after a push", async () => {
    const h = harness();
    const r = h.queue.enqueue({ prompt: "create a coffee mug", effort: "medium" });
    h.worker.start();
    await tick();
    expect(h.worker.status().enabled).toBe(true);
    expect(h.spawned.length).toBe(1);
    const run = h.spawned[0]!;
    expect(run.bin).toBe("C:/fake/claude.exe");
    expect(run.cwd).toBe("d:/repo");
    expect(run.env.CLAUDECODE).toBeUndefined();
    expect(run.args[run.args.indexOf("--effort") + 1]).toBe("medium");
    expect(run.child.input()).toMatch(/create a coffee mug/);
    expect(h.queue.get(r.id)).toMatchObject({ status: "claimed", claimedBy: "worker", childPid: 1000 });
    expect(h.worker.status().busy).toBe(true);
    expect(h.worker.status().current?.id).toBe(r.id);

    // Live activity from the event stream is exposed on status() and activityFor().
    (run.child.stdout as unknown as { write: (s: string) => void }).write(
      JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "mcp__bnc-arc-cad__validate_cad", input: {} }] } }) + "\n",
    );
    await tick();
    expect(h.worker.status().current?.activity?.step).toBe("validating parts with the CAD kernel");
    expect(h.worker.activityFor(r.id)?.toolCalls).toBe(1);
    expect(h.worker.activityFor("other")).toBeNull();

    h.push();
    run.child.finish(0, okJson());
    await tick();
    expect(h.queue.get(r.id)).toMatchObject({ status: "done", run: { numTurns: 9, durationMs: 12345, sessionId: "sess-1", exitCode: 0, toolCalls: 1 } });
    expect(h.worker.activityFor(r.id)).toBeNull();
    const st = h.worker.status();
    expect(st.busy).toBe(false);
    expect(st.completed).toBe(1);
    expect(st.lastRun).toMatchObject({ id: r.id, status: "done" });
  });

  it("claims SYNCHRONOUSLY inside kick(), so the submit response can already say 'claimed'", async () => {
    // The browser reads the status returned by POST /api/mcp-request to decide
    // between "ARC is claiming…" and "ARC is creating…". That only works if the
    // claim has landed by the time kick() returns — the route calls kick()
    // before it serialises the request.
    const h = harness();
    h.worker.start();
    await tick(); // the login check settles once, long before any prompt arrives
    const r = h.queue.enqueue({ prompt: "create a coffee mug" });
    h.worker.kick(); // exactly what POST /api/mcp-request does before responding
    expect(h.queue.get(r.id)?.status).toBe("claimed");
    expect(r.status).toBe("claimed"); // the very object the route serialises
  });

  it("hands the run the backend's already-decided library verdict", async () => {
    const refs = fs.mkdtempSync(nodePath.join(os.tmpdir(), "arc-worker-refs-"));
    fs.mkdirSync(nodePath.join(refs, "coffee mug", "cad"), { recursive: true });
    fs.writeFileSync(nodePath.join(refs, "coffee mug", "SKILL.md"), "# coffee mug");
    fs.writeFileSync(nodePath.join(refs, "coffee mug", "cad", "coffee-mug.dsl"), "cylinder(40,90)");
    try {
      const h = harness({ referencesDir: refs, repoRoot: refs });
      h.queue.enqueue({ prompt: "create a coffee mug" });
      h.worker.start();
      await tick();
      const stdin = h.spawned[0]!.child.input();
      expect(stdin).toMatch(/folder hit — `coffee mug`/);
      expect(stdin).toMatch(/coffee mug\/cad\/coffee-mug\.dsl/);
      expect(stdin).toMatch(/FIRST ACTION: push/);

      // A prompt for something the library has never seen orders research.
      const h2 = harness({ referencesDir: refs, repoRoot: refs });
      h2.queue.enqueue({ prompt: "create a sugarcane machine" });
      h2.worker.start();
      await tick();
      expect(h2.spawned[0]!.child.input()).toMatch(/no folder hit/);
    } finally {
      fs.rmSync(refs, { recursive: true, force: true });
    }
  });

  it("a new request kills the running build AND drops every other queued one", async () => {
    const h = harness({ preemptOnNewRequest: true });
    const a = h.queue.enqueue({ prompt: "first" });
    h.worker.start();
    await tick();
    expect(h.spawned.length).toBe(1);
    const b = h.queue.enqueue({ prompt: "second" });
    const c = h.queue.enqueue({ prompt: "third" });
    h.worker.kick();
    // Only the NEWEST survives: the run is ended and the middle one goes with it,
    // instead of being built after it once the slot frees.
    expect(h.queue.get(a.id)?.status).toBe("error");
    expect(h.queue.get(b.id)?.status).toBe("error");
    expect(h.queue.get(b.id)?.error).toMatch(/Superseded/);
    expect(h.queue.get(c.id)?.status).toBe("pending");
    await tick();
    expect(h.spawned.length).toBe(2);
    expect(h.spawned[1]!.child.input()).toContain("third");
  });

  it("takes only the newest when a backlog built up with nothing running", async () => {
    const h = harness({ preemptOnNewRequest: true });
    const a = h.queue.enqueue({ prompt: "first" });
    const b = h.queue.enqueue({ prompt: "second" });
    const c = h.queue.enqueue({ prompt: "third" });
    h.worker.start();
    await tick();
    expect(h.queue.get(a.id)?.status).toBe("error");
    expect(h.queue.get(b.id)?.status).toBe("error");
    expect(h.spawned.length).toBe(1);
    expect(h.spawned[0]!.child.input()).toContain("third");
    expect(h.queue.get(c.id)?.status).toBe("claimed");
  });

  it("cancelCurrent ends the run in flight, and abandons it if it will not die", async () => {
    const h = harness({ killGraceMs: 15_000 });
    h.killTree.mockImplementation(() => { /* the child ignores it */ });
    h.queue.enqueue({ prompt: "for a page that has gone away" });
    h.worker.start();
    await tick();
    expect(h.worker.status().busy).toBe(true);

    h.worker.cancelCurrent("cancelled — the browser was refreshed");
    expect(h.killTree).toHaveBeenCalledTimes(1);
    // Idempotent: a second call inside the grace neither re-kills nor re-logs.
    h.worker.cancelCurrent("cancelled — the browser was refreshed");
    expect(h.killTree).toHaveBeenCalledTimes(1);

    h.advance(16_000);
    h.worker.kick();
    expect(h.worker.status().busy).toBe(false);
  });

  it("asks a run to stop ONCE, then abandons it if it ignores the kill", async () => {
    // taskkill can fail outright on Windows: pid 16332 was still validating ten
    // minutes after it was superseded, and the 2 s kick loop re-logged and
    // re-killed it every tick while the next request starved.
    const h = harness({ preemptOnNewRequest: true, killGraceMs: 15_000 });
    h.killTree.mockImplementation(() => { /* the child ignores it */ });
    h.queue.enqueue({ prompt: "stubborn" });
    h.worker.start();
    await tick();
    h.queue.enqueue({ prompt: "newer" });

    h.worker.kick();
    expect(h.killTree).toHaveBeenCalledTimes(1);
    const logged = () => h.logs.filter((l) => /ending it/.test(l)).length;
    expect(logged()).toBe(1);

    // Repeated ticks inside the grace must not re-kill or re-log, and must not
    // start the next run while the old one may still be alive.
    h.worker.kick();
    h.worker.kick();
    expect(h.killTree).toHaveBeenCalledTimes(1);
    expect(logged()).toBe(1);
    expect(h.spawned.length).toBe(1);

    // Past the grace the slot is freed regardless, so the queue moves.
    h.advance(16_000);
    h.worker.kick();
    await tick();
    expect(h.logs.some((l) => /abandoning it so the queue can move/.test(l))).toBe(true);
    expect(h.spawned.length).toBe(2);
    expect(h.spawned[1]!.child.input()).toContain("newer");
  });

  it("runs requests one at a time, in order, and picks up the next one when a run ends", async () => {
    const h = harness();
    const a = h.queue.enqueue({ prompt: "a" });
    const b = h.queue.enqueue({ prompt: "b" });
    h.worker.start();
    await tick();
    expect(h.spawned.length).toBe(1);
    expect(h.queue.get(b.id)?.status).toBe("pending");
    h.worker.kick(); // busy → must not launch a second child
    expect(h.spawned.length).toBe(1);
    h.push();
    h.spawned[0]!.child.finish(0, okJson());
    await tick();
    expect(h.queue.get(a.id)?.status).toBe("done");
    expect(h.spawned.length).toBe(2);
    expect(h.spawned[1]!.child.input()).toMatch(/\nb\n/);
  });

  it("fails a run that exits cleanly without ever pushing a model", async () => {
    const h = harness();
    const r = h.queue.enqueue({ prompt: "x" });
    h.worker.start();
    await tick();
    h.spawned[0]!.child.finish(0, okJson({ result: "I could not find the DSL reference." }));
    await tick();
    expect(h.queue.get(r.id)?.status).toBe("error");
    expect(h.queue.get(r.id)?.error).toMatch(/without pushing a model: I could not find/);
    expect(h.worker.status().failed).toBe(1);
    expect(h.worker.status().lastError).toMatch(/without pushing/);
  });

  it("respects Claude's own mark_request_done verdict over its exit heuristics", async () => {
    const h = harness();
    const r = h.queue.enqueue({ prompt: "x" });
    h.worker.start();
    await tick();
    // Claude reported failure via the MCP tool (backend POST /done) before exiting cleanly with a push.
    h.queue.complete(r.id, "the shape library has no such recipe");
    h.push();
    h.spawned[0]!.child.finish(0, okJson());
    await tick();
    expect(h.queue.get(r.id)).toMatchObject({ status: "error", error: "the shape library has no such recipe" });
  });

  it("hands the request back and stops claiming when Claude Code is not logged in", async () => {
    const h = harness();
    const r = h.queue.enqueue({ prompt: "x" });
    h.worker.start();
    await tick();
    h.spawned[0]!.child.finish(0, JSON.stringify({ is_error: true, result: "Not logged in · Please run /login" }));
    await tick();
    expect(h.queue.get(r.id)?.status).toBe("pending");
    const st = h.worker.status();
    expect(st.enabled).toBe(false);
    expect(st.auth).toBe("not_logged_in");
    expect(st.reason).toMatch(/not logged in/);
    h.worker.kick();
    expect(h.spawned.length).toBe(1); // no further attempts until login is fixed
  });

  it("kills a run that exceeds the hard timeout and records the failure", async () => {
    const h = harness({ timeoutMs: 20 });
    const r = h.queue.enqueue({ prompt: "slow" });
    h.worker.start();
    await new Promise((res) => setTimeout(res, 60));
    expect(h.killTree).toHaveBeenCalledWith(1000);
    expect(h.queue.get(r.id)?.status).toBe("error");
    expect(h.queue.get(r.id)?.error).toMatch(/timed out/);
  });

  it("marks the run delivered once its request has a verdict, so the app can go quiet", async () => {
    const h = harness();
    const a = h.queue.enqueue({ prompt: "bracket" });
    h.worker.start();
    await tick();
    expect(h.worker.status().current?.delivered).toBe(false);
    h.push();
    h.queue.complete(a.id);                       // model on screen, files still being written
    expect(h.worker.status().busy).toBe(true);    // the run is genuinely still alive…
    expect(h.worker.status().current?.delivered).toBe(true);  // …but there is nothing to report
  });

  it("reports the model it runs, so a slow build can be traced to it", () => {
    const h = harness({ model: "claude-sonnet-5" });
    h.worker.start();
    expect(h.worker.status().model).toBe("claude-sonnet-5");
    expect(h.logs.join(" ")).toMatch(/model=claude-sonnet-5/);
    const d = harness();
    d.worker.start();
    expect(d.worker.status().model).toBeUndefined();
    expect(d.logs.join(" ")).toMatch(/model=CLI default/);
  });

  it("reports why it is inactive: disabled, no binary, or paused", () => {
    expect(harness({ enabled: false }).worker.status()).toMatchObject({ enabled: false, reason: expect.stringMatching(/ARC_AUTO_WORKER=0/) });
    expect(harness({ claudeBin: null, binSource: "no Claude Code binary found" }).worker.status().reason).toMatch(/no Claude Code binary/);
    const h = harness();
    h.worker.start();
    h.worker.setEnabled(false);
    expect(h.worker.status()).toMatchObject({ enabled: false, reason: expect.stringMatching(/paused/) });
    h.queue.enqueue({ prompt: "x" });
    h.worker.kick();
    expect(h.spawned.length).toBe(0);
    h.worker.setEnabled(true);
    expect(h.spawned.length).toBe(1);
  });

  it("stop() kills the running child and puts its request back in the queue", async () => {
    const h = harness();
    const r = h.queue.enqueue({ prompt: "x" });
    h.worker.start();
    await tick();
    await h.worker.stop();
    expect(h.killTree).toHaveBeenCalledWith(1000);
    expect(h.queue.get(r.id)?.status).toBe("pending");
  });

  it("frees the slot for a waiting request once the current one is already marked done", async () => {
    let t = 0;
    const queue = new McpQueue({ persistPath: null, now: () => t });
    let pushCount = 0;
    const spawned: FakeChild[] = [];
    const killed: number[] = [];
    const worker = createMcpWorker({
      queue, cfg: cfg({ postDoneGraceMs: 60_000 }), getPushCount: () => pushCount, log: () => {},
      spawnImpl: () => { const c = fakeChild(2000 + spawned.length); spawned.push(c); return c; },
      killTree: (pid) => { killed.push(pid!); spawned.find((s) => s.pid === pid)?.finish(null); },
      timers: false, now: () => t,
    });
    const a = queue.enqueue({ prompt: "first" });
    worker.start();
    await tick();
    expect(spawned.length).toBe(1);

    // The child pushed a model and marked its request done, then carried on
    // with its enhancement pass (it has NOT exited).
    pushCount++;
    queue.complete(a.id);
    expect(worker.status().busy).toBe(true);

    // Nothing waiting: the follow-up work is left alone, however long it runs.
    t = 10 * 60_000;
    worker.kick();
    expect(killed).toEqual([]);
    expect(worker.status().busy).toBe(true);

    // A prompt arrives once the grace has long since elapsed — ended at once
    // and the next request is claimed and launched.
    const b = queue.enqueue({ prompt: "second" });
    worker.kick();
    await tick();
    expect(killed).toEqual([2000]);
    expect(queue.get(a.id)?.status).toBe("done"); // verdict preserved
    expect(queue.get(b.id)?.status).toBe("claimed");
    expect(spawned.length).toBe(2);
    expect(worker.status().current?.id).toBe(b.id);
  });

  it("preempts: a new prompt ends the older run at once and is claimed immediately", async () => {
    const queue = new McpQueue({ persistPath: null });
    const spawned: FakeChild[] = [];
    const killed: number[] = [];
    const worker = createMcpWorker({
      queue, cfg: cfg({ preemptOnNewRequest: true }), getPushCount: () => 0, log: () => {},
      spawnImpl: () => { const c = fakeChild(4000 + spawned.length); spawned.push(c); return c; },
      killTree: (pid) => { killed.push(pid!); spawned.find((s) => s.pid === pid)?.finish(null); },
      timers: false,
    });
    const older = queue.enqueue({ prompt: "create a sugarcane machine" });
    worker.start();
    await tick();
    expect(worker.status().current?.id).toBe(older.id);

    // The user types a second prompt while the first is still building.
    const newer = queue.enqueue({ prompt: "create a coffee mug" });
    worker.kick();
    await tick();

    expect(killed).toEqual([4000]);
    expect(queue.get(older.id)).toMatchObject({ status: "error", error: "Superseded by a newer request." });
    expect(queue.get(newer.id)?.status).toBe("claimed");
    expect(worker.status().current?.id).toBe(newer.id);
    expect(spawned.length).toBe(2);
  });

  it("preempting a run that already delivered its model keeps the done verdict", async () => {
    const queue = new McpQueue({ persistPath: null });
    let pushCount = 0;
    const spawned: FakeChild[] = [];
    const worker = createMcpWorker({
      queue, cfg: cfg({ preemptOnNewRequest: true }), getPushCount: () => pushCount, log: () => {},
      spawnImpl: () => { const c = fakeChild(5000 + spawned.length); spawned.push(c); return c; },
      killTree: (pid) => { spawned.find((s) => s.pid === pid)?.finish(null); },
      timers: false,
    });
    const older = queue.enqueue({ prompt: "first" });
    worker.start();
    await tick();
    pushCount++;
    queue.complete(older.id);          // model delivered; child now enhancing

    const newer = queue.enqueue({ prompt: "second" });
    worker.kick();
    await tick();
    expect(queue.get(older.id)?.status).toBe("done"); // not turned into an error
    expect(queue.get(newer.id)?.status).toBe("claimed");
  });

  it("gives a finished run a grace period to write its files before ending it", async () => {
    let t = 0;
    const queue = new McpQueue({ persistPath: null, now: () => t });
    const spawned: FakeChild[] = [];
    const killed: number[] = [];
    const worker = createMcpWorker({
      queue, cfg: cfg({ postDoneGraceMs: 60_000 }), getPushCount: () => 1, log: () => {},
      spawnImpl: () => { const c = fakeChild(3000 + spawned.length); spawned.push(c); return c; },
      killTree: (pid) => { killed.push(pid!); spawned.find((s) => s.pid === pid)?.finish(null); },
      timers: false, now: () => t,
    });
    const a = queue.enqueue({ prompt: "first" });
    worker.start();
    await tick();
    queue.complete(a.id);              // done at t = 0, child still persisting
    const b = queue.enqueue({ prompt: "second" });

    t = 30_000;                        // inside the grace — let it write its files
    worker.kick();
    expect(killed).toEqual([]);
    expect(queue.get(b.id)?.status).toBe("pending");

    t = 61_000;                        // grace elapsed — hand the slot over
    worker.kick();
    await tick();
    expect(killed).toEqual([3000]);
    expect(queue.get(b.id)?.status).toBe("claimed");
  });

  it("refinement off: a finished run is ended after the grace even with nothing queued, and its pushes are refused", async () => {
    let t = 0;
    const queue = new McpQueue({ persistPath: null, now: () => t });
    const spawned: FakeChild[] = [];
    const killed: number[] = [];
    const worker = createMcpWorker({
      queue, cfg: cfg({ refineAfterDone: false, postDoneGraceMs: 60_000 }), getPushCount: () => 1, log: () => {},
      spawnImpl: () => { const c = fakeChild(5000 + spawned.length); spawned.push(c); return c; },
      killTree: (pid) => { killed.push(pid!); spawned.find((s) => s.pid === pid)?.finish(null); },
      timers: false, now: () => t,
    });
    const a = queue.enqueue({ prompt: "bracket from the drawing" });
    worker.start();
    await tick();
    expect(worker.status().refineAfterDone).toBe(false);
    expect(worker.acceptsPush().ok).toBe(true);            // still building — the one push is welcome

    queue.complete(a.id);                                  // pushed once and marked done at t = 0
    expect(worker.acceptsPush()).toMatchObject({ ok: false, reason: expect.stringMatching(/#\d+ is already done/) });

    t = 30_000;                                            // inside the grace — file writes may finish
    worker.kick();
    expect(killed).toEqual([]);
    expect(worker.status().busy).toBe(true);

    t = 61_000;                                            // grace over, queue empty — ended anyway
    worker.kick();
    await tick();
    expect(killed).toEqual([5000]);
    expect(queue.get(a.id)?.status).toBe("done");          // verdict preserved
    expect(worker.status().busy).toBe(false);
    expect(worker.acceptsPush().ok).toBe(true);            // slot free — a manual session may push
  });

  it("still attributes a push and a target to a run that was cancelled but has not died yet", async () => {
    let t = 0;
    const queue = new McpQueue({ persistPath: null, now: () => t });
    const worker = createMcpWorker({
      queue, cfg: cfg({ postDoneGraceMs: 60_000, killGraceMs: 15_000 }), getPushCount: () => 0, log: () => {},
      spawnImpl: () => fakeChild(8000),
      killTree: () => { /* the child ignores the kill — the case this exists for */ },
      timers: false, now: () => t,
    });
    const a = queue.enqueue({ prompt: "bracket", imagePath: "C:/u/p1.jpg" });
    worker.start();
    await tick();
    expect(worker.attributableRequestId()).toBe(a.id);

    // The browser refreshed: the request is cancelled and the run told to stop.
    worker.cancelCurrent("cancelled — the browser was refreshed");
    t = 20_000;
    worker.kick();                       // kill grace elapsed → slot abandoned
    expect(worker.status().busy).toBe(false);
    // …but the child is alive and still pushes + reports its dimensions.
    expect(worker.attributableRequestId()).toBe(a.id);

    t = 20_000 + 60_000 + 1;             // past the grace — no longer attributable
    expect(worker.attributableRequestId()).toBeUndefined();
  });

  it("reports the final verdict to onFinished once, after the run has ended", async () => {
    const queue = new McpQueue({ persistPath: null });
    let pushCount = 0;
    const finished: Array<[string, string, string | undefined]> = [];
    const spawned: FakeChild[] = [];
    const worker = createMcpWorker({
      queue, cfg: cfg(), getPushCount: () => pushCount, log: () => {},
      spawnImpl: () => { const c = fakeChild(7000 + spawned.length); spawned.push(c); return c; },
      killTree: () => {}, timers: false,
      onFinished: (r, status) => { finished.push([r.id, status, r.imagePath]); },
    });
    const a = queue.enqueue({ prompt: "bracket from the drawing", imagePath: "C:/u/req-1-p1.jpg", imagePaths: ["C:/u/req-1-p1.jpg"] });
    worker.start();
    await tick();
    expect(finished).toEqual([]);              // nothing until the run ends
    pushCount++;
    queue.complete(a.id);                      // pushed once, marked done…
    expect(finished).toEqual([]);              // …still running (writing files) — not yet
    spawned[0]!.finish(0, okJson());           // the run exits
    await tick();
    expect(finished).toEqual([[a.id, "done", "C:/u/req-1-p1.jpg"]]);
    expect(queue.get(a.id)?.imagePaths).toEqual(["C:/u/req-1-p1.jpg"]);
  });

  it("refinement on: a finished run with nothing queued keeps its slot and may keep pushing", async () => {
    let t = 0;
    const queue = new McpQueue({ persistPath: null, now: () => t });
    const killed: number[] = [];
    const worker = createMcpWorker({
      queue, cfg: cfg({ refineAfterDone: true, postDoneGraceMs: 60_000 }), getPushCount: () => 1, log: () => {},
      spawnImpl: () => fakeChild(6000),
      killTree: (pid) => { killed.push(pid!); },
      timers: false, now: () => t,
    });
    const a = queue.enqueue({ prompt: "first" });
    worker.start();
    await tick();
    queue.complete(a.id);
    t = 10 * 60_000;
    worker.kick();
    expect(killed).toEqual([]);
    expect(worker.status().busy).toBe(true);
    expect(worker.acceptsPush().ok).toBe(true);
  });

  it("reap() hands back stale external claims so the worker can take them", async () => {
    let t = 0;
    const queue = new McpQueue({ persistPath: null, now: () => t });
    const spawned: FakeChild[] = [];
    const worker = createMcpWorker({
      queue, cfg: cfg({ claimTtlMs: 1000 }), getPushCount: () => 0, log: () => {},
      spawnImpl: () => { const c = fakeChild(); spawned.push(c); return c; }, killTree: () => {}, timers: false, now: () => t,
    });
    const r = queue.enqueue({ prompt: "x" });
    queue.claimNext("external");
    worker.start();
    await tick();
    expect(spawned.length).toBe(0);
    t = 5000;
    worker.reap();
    expect(queue.get(r.id)).toMatchObject({ status: "claimed", claimedBy: "worker", attempts: 2 });
    expect(spawned.length).toBe(1);
  });
});

describe("the dimension report of a 2D → 3D build", () => {
  const build = (over: Partial<McpRequest> = {}) => req({
    id: "40", imagePath: "C:/u/req-40-p1.png", imagePaths: ["C:/u/req-40-p1.png"], reportPath: "C:/u/req-40-report.json", ...over,
  });

  it("is asked for BEFORE the push: every callout against the model, and how each model value is known", () => {
    const text = composeRequestPrompt(build());
    expect(text).toContain("Dimension report (you write it — step 4a): C:/u/req-40-report.json");
    expect(text.indexOf("  4a. Add --measure")).toBeGreaterThan(text.indexOf("  4. ONE build-cli run"));
    expect(text.indexOf("  4a. Add --measure")).toBeLessThan(text.indexOf("  5. preview_in_browser"));
    expect(text).toContain("ONE entry per callout of the drawing");
    expect(text).toMatch(/"basis": "parameter", "status": "ok"/);
    expect(text).toMatch(/never guess one to make a row\s+"ok"/);
    expect(text).toContain('"at": {"axis": "z", "from": 0, "to": 20}');        // a length says where the solid has it
    expect(text).toContain('{"part": {"name": "Pillar bracket", "w": 120, "d": 40, "h": 60');   // ...and the report names its part
    expect(text).toContain("draft(shape, { angle, direction, neutral })");     // a draft angle on the sheet is built
    expect(text).toMatch(/A row you are about to mark "missing" is a feature you have not built/);
    expect(text).toMatch(/REFUSES the push \(step 5\) while the report lists a missing callout/);
    expect(text).toMatch(/if this call is refused or fails, do NOT\s+try other ways to send it/);
  });

  it("is not asked of a request that has nowhere to write it, nor of a text prompt", () => {
    expect(composeRequestPrompt(build({ reportPath: undefined }))).not.toContain("4a.");
    expect(composeRequestPrompt(req({ reportPath: "C:/u/x-report.json" }))).not.toContain("Dimension report");
  });
});

describe("a drawing check that only compares", () => {
  const compare = req({
    id: "41", kind: "drawing-check", reportOnly: true, prompt: "Compare this model with the drawing and report what differs",
    imagePath: "C:/u/req-41-p1.png", imagePaths: ["C:/u/req-41-p1.png"],
    modelPath: "C:/u/req-41-model.dsl", checkPath: "C:/u/req-41-check.json",
  });

  it("reports what differs and changes nothing: no corrected copy, no push", () => {
    const text = composeRequestPrompt(compare);
    expect(text).toContain("DRAWING CHECK — COMPARE ONLY, FIXED PATH");
    expect(text).toContain("Model script: C:/u/req-41-model.dsl");
    expect(text).toContain("Comparison report (you write it): C:/u/req-41-check.json");
    expect(text).toContain("Change NOTHING and push NOTHING");
    expect(text).toContain("--measure --volume");
    expect(text).toMatch(/"status": "mismatch"/);
    expect(text).toContain('{"axis": "x", "overall": true}');
    expect(text).not.toContain("-corrected.dsl");
    expect(text).not.toContain("  7. If anything was corrected: preview_in_browser");
    expect(text).toContain('mark_request_done with id "41"');
  });

  it("a correcting check is still the correcting check", () => {
    const text = composeRequestPrompt({ ...compare, reportOnly: false });
    expect(text).toContain("DRAWING CHECK — FIXED PATH. This is NOT a 2D → 3D build");
    expect(text).toContain("req-41-model-corrected.dsl");
  });
});

describe("no sharp edges: every part carries a minimum edge radius", () => {
  const build = req({ id: "61", imagePath: "C:/u/req-61-p1.png", imagePaths: ["C:/u/req-61-p1.png"], reportPath: "C:/u/req-61-report.json" });

  it("is a step of every 2D → 3D build, between writing the model and the build that gates it", () => {
    const text = composeRequestPrompt(build);
    expect(text).toContain("  3a. NO SHARP EDGES (the user's rule): every edge the sheet does not dimension carries the MINIMUM EDGE RADIUS");
    expect(text).toContain('RMIN = Param.number("Minimum edge radius 0.5", 0.5, 0.2, 1, 0.05)');
    expect(text).toContain('fillet(part, RMIN, "break")');
    expect(text.indexOf("  3. Write the DSL")).toBeLessThan(text.indexOf("  3a. NO SHARP EDGES"));
    expect(text.indexOf("  3a. NO SHARP EDGES")).toBeLessThan(text.indexOf("  4. ONE build-cli run"));
  });

  it("says the order that works: simple solids first, the hollow as one, small features after, one cut, one last pass", () => {
    const text = composeRequestPrompt(build);
    const at = (s: string) => { const i = text.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i; };
    expect(at("(1) each simple solid's own edges BEFORE it is joined or cut")).toBeLessThan(at("(2) the hollow as ONE solid"));
    expect(at("(2) the hollow as ONE solid")).toBeLessThan(at("(3) features smaller than RMIN are cut into / joined to the outside AFTER"));
    expect(at("(3) features smaller than RMIN")).toBeLessThan(at("(4) ONE subtract(outside, hollow)"));
    expect(text).toContain('(5) fillet(body, RMIN, "break") for the edges that cut made.');
  });

  it("is gated by the same build run as the size and the holes, and has its row in the report", () => {
    const text = composeRequestPrompt(build);
    expect(text).toMatch(/--expect-holes=R3x8,R4x8 --min-radius=<RMIN>/);
    expect(text).toMatch(/--min-radius fails while an edge that\s+has room for a round is still sharp/);
    expect(text).toContain('callout "MIN R0.5 — no sharp edges (standing rule, not on the sheet)"');
  });

  it("a sheet's own note or the user's prompt decides the radius; a callout keeps its edge", () => {
    const text = composeRequestPrompt(build);
    expect(text).toMatch(/general note \("BREAK ALL\s+SHARP EDGES 0\.3", "UNSPECIFIED RADII R1"\) or the user's prompt gives another value → use that/);
    expect(text).toMatch(/An edge WITH a\s+callout keeps its callout/);
  });

  it("holds for a model that is already stored, and is not part of a text prompt's task or of a drawing check", () => {
    expect(composeRequestPrompt(build, "STORED DRAWING MATCH: **this drawing is ALREADY BUILT**")).toMatch(/So is one with no\s+"break" in its script: step 3a applies to it/);
    expect(composeRequestPrompt(req())).not.toContain("3a. NO SHARP EDGES");
    expect(composeRequestPrompt(req({ kind: "drawing-check", imagePath: "C:/u/a-p1.png", modelPath: "C:/u/a-model.dsl", checkPath: "C:/u/a-check.json" }))).not.toContain("NO SHARP EDGES");
  });
});

describe("a plastic or cast part's draft angle", () => {
  const build = req({ id: "52", imagePath: "C:/u/req-52-p1.png", imagePaths: ["C:/u/req-52-p1.png"], reportPath: "C:/u/req-52-report.json" });

  it("is asked of the user when neither the prompt nor the sheet states it - before the model is written", () => {
    const text = composeRequestPrompt(build);
    expect(text).toContain("  2a. PLASTIC OR CAST PART → IT MUST HAVE A DRAFT ANGLE");
    expect(text).toContain('npx tsx reverse-cad/mcp-server/src/ask-cli.ts 52 "<your question>" --suggest=1,1.5,2');
    expect(text.indexOf("(1) the user's prompt gives one")).toBeLessThan(text.indexOf("(2) the sheet states one"));
    expect(text.indexOf("(2) the sheet states one")).toBeLessThan(text.indexOf("(3) otherwise ASK THE USER, BEFORE you write the model"));
    expect(text.indexOf("  2a. PLASTIC OR CAST")).toBeLessThan(text.indexOf("  3. Write the DSL"));
    expect(text).toMatch(/ANSWER: <what they typed>\s+→ build with THAT angle/);
    expect(text).toMatch(/GIVE UP: …\s+→ build with 1° \(plastic\) or 2° \(casting\)/);
    expect(text).toContain("A machined, turned, sheet-metal or printed part gets no draft and no question.");
  });

  it("holds for a model that is already stored, too", () => {
    const text = composeRequestPrompt(build, "STORED DRAWING MATCH: **this drawing is ALREADY BUILT**");
    expect(text).toMatch(/A stored model of a plastic or cast part\s+with no draft\( in its script is NOT finished: step 2a applies/);
  });

  it("is not part of a text prompt's task or of a drawing check", () => {
    expect(composeRequestPrompt(req())).not.toContain("ask-cli");
    expect(composeRequestPrompt(req({ kind: "drawing-check", imagePath: "C:/u/a-p1.png", modelPath: "C:/u/a-model.dsl", checkPath: "C:/u/a-check.json" }))).not.toContain("ask-cli");
  });

  it("while it waits, the step shown is the question - not a shell command", () => {
    expect(describeToolUse("Bash", { command: 'npx tsx reverse-cad/mcp-server/src/ask-cli.ts 52 "What draft angle?" --suggest=1,1.5,2', description: "Ask" }))
      .toBe("asking you a question in the chat — waiting for your answer");
    expect(describeToolUse("PowerShell", { command: "npx tsx reverse-cad/mcp-server/src/build-cli.ts a.dsl", description: "Build" })).toBe("running: Build");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Authenticating the engine with an API key instead of the subscription.
//
// Verified against the real CLI on 2026-12-01: an ANTHROPIC_API_KEY takes
// precedence over a stored claude.ai login (the CLI says so itself), and an
// invalid key fails the run with "Invalid API key" even on a logged-in
// machine. So ARC_WORKER_USE_API_KEY=1 genuinely moves billing onto the key.
//
// The failure mode these cover: without the flag the key is stripped from the
// child, so a host given ONLY a key gets an engine that refuses every job and
// blames "not logged in" with nothing pointing at the discarded key.
// ─────────────────────────────────────────────────────────────────────────────
describe("engine auth via ANTHROPIC_API_KEY", () => {
  const saved = { ...process.env };
  afterEach(() => {
    for (const k of ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"]) delete process.env[k];
    Object.assign(process.env, saved);
  });

  it("passApiKey keeps the key in the child; without it the key is removed", () => {
    expect(buildChildEnv({ ANTHROPIC_API_KEY: "sk-live" }, cfg({ passApiKey: true })).ANTHROPIC_API_KEY).toBe("sk-live");
    expect(buildChildEnv({ ANTHROPIC_API_KEY: "sk-live" }, cfg({ passApiKey: false })).ANTHROPIC_API_KEY).toBeUndefined();
  });

  it("warns at startup when only a key is configured and the flag is missing", () => {
    process.env.ANTHROPIC_API_KEY = "sk-live";
    delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
    const h = harness({ passApiKey: false });
    h.worker.start();
    const note = h.logs.find((l) => /ANTHROPIC_API_KEY is set but ARC_WORKER_USE_API_KEY is not/.test(l));
    expect(note).toBeDefined();
    expect(note).toMatch(/ARC_WORKER_USE_API_KEY=1/);
    h.worker.stop();
  });

  it("does not warn once the flag is set", () => {
    process.env.ANTHROPIC_API_KEY = "sk-live";
    const h = harness({ passApiKey: true });
    h.worker.start();
    expect(h.logs.find((l) => /ARC_WORKER_USE_API_KEY is not/.test(l))).toBeUndefined();
    h.worker.stop();
  });

  it("does not warn when a token is present, since the engine can authenticate", () => {
    process.env.ANTHROPIC_API_KEY = "sk-live";
    process.env.CLAUDE_CODE_OAUTH_TOKEN = "tok";
    const h = harness({ passApiKey: false });
    h.worker.start();
    expect(h.logs.find((l) => /ARC_WORKER_USE_API_KEY is not/.test(l))).toBeUndefined();
    h.worker.stop();
  });
});

// ── transport: which engine runs a request ────────────────────────────────────
//
// The app's AI / ARC switch rides on the request. These pin down that the
// switch is honoured, and that a request asking for an engine the server
// cannot provide still runs on the other one rather than stalling.

describe("McpWorker — transportFor", () => {
  const req = (transport?: "cli" | "api") => {
    const h = harness();
    const r = h.queue.enqueue({ prompt: "a mug", ...(transport ? { transport } : {}) });
    return r;
  };

  it("honours the transport the request asked for", () => {
    const h = harness({ claudeBin: "C:/fake/claude.exe", apiKey: "sk-ant-x", engineTransport: "cli" });
    expect(h.worker.transportFor(req("api"))).toBe("api");
    expect(h.worker.transportFor(req("cli"))).toBe("cli");
  });

  it("falls back to the server's setting when the request does not say", () => {
    const cliBox = harness({ claudeBin: "C:/fake/claude.exe", apiKey: "sk-ant-x", engineTransport: "cli" });
    expect(cliBox.worker.transportFor(req())).toBe("cli");
    const apiBox = harness({ claudeBin: "C:/fake/claude.exe", apiKey: "sk-ant-x", engineTransport: "api" });
    expect(apiBox.worker.transportFor(req())).toBe("api");
  });

  it("runs an AI request on the CLI when the server has no key, rather than stalling it", () => {
    const h = harness({ claudeBin: "C:/fake/claude.exe", apiKey: undefined, engineTransport: "cli" });
    expect(h.worker.transportFor(req("api"))).toBe("cli");
  });

  it("runs an ARC request on the API when the box has no binary — the deployed case", () => {
    const h = harness({ claudeBin: null, apiKey: "sk-ant-x", engineTransport: "api" });
    expect(h.worker.transportFor(req("cli"))).toBe("api");
  });

  it("leaves an ARC request on the CLI when there is neither, so the reason names the binary", () => {
    const h = harness({ claudeBin: null, apiKey: undefined, engineTransport: "cli" });
    expect(h.worker.transportFor(req("cli"))).toBe("cli");
  });
});

describe("McpWorker — active when EITHER engine can run", () => {
  it("is active on a key alone, with no binary and no login", () => {
    const h = harness({ claudeBin: null, apiKey: "sk-ant-x", engineTransport: "api" });
    expect(h.worker.isActive()).toBe(true);
    expect(h.worker.inactiveReason()).toBeUndefined();
  });

  it("is inactive with neither, and the reason names both halves", () => {
    const h = harness({ claudeBin: null, binSource: "no Claude Code binary found", apiKey: undefined });
    expect(h.worker.isActive()).toBe(false);
    expect(h.worker.inactiveReason()).toContain("no Claude Code binary found");
    expect(h.worker.inactiveReason()).toContain("ANTHROPIC_API_KEY");
  });
});
