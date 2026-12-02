/**
 * ARC auto worker — turns a queued browser prompt into a model with no human
 * in the loop.
 *
 * For each pending request it claims the entry, spawns the Claude Code CLI
 * headlessly (`claude -p`) with cwd = repo root so the project's .mcp.json
 * (bnc-arc-cad tools), .claude/skills and auto-memory load exactly as they do
 * for an interactive session, hands the per-request prompt over stdin, and
 * supervises the child: hard timeout, JSON result parsing, and a decisive
 * done/error outcome even when Claude forgets to call mark_request_done.
 *
 * Nothing here talks to the Anthropic API directly — the Claude Code login
 * (subscription) is what fulfils the request. If the CLI is not logged in the
 * worker holds requests (they stay pending for a manual session) and reports
 * why through /api/worker/status so the badge can say so.
 */
import { spawn as nodeSpawn, execFile, type ChildProcess } from "child_process";
import * as fs from "fs";
import * as path from "path";
import type { McpQueue, McpRequest, McpRunInfo } from "./mcp-queue";
import { briefLibrary } from "./reference-folders";
import { runArcApiAgent } from "./llm/arc-api-agent";

// ── Configuration ─────────────────────────────────────────────────────────────

export type PermissionMode = "acceptEdits" | "bypassPermissions";

export type WorkerConfig = {
  /** ARC_AUTO_WORKER !== "0" */
  enabled: boolean;
  claudeBin: string | null;
  /** Where the binary came from (or why none was found) — shown in status. */
  binSource: string;
  /** cwd for the headless run; must be the folder holding .mcp.json. */
  repoRoot: string;
  /** Passed to the child as BNC_ARC_BACKEND_URL so its MCP server pushes to THIS backend. */
  backendUrl: string;
  /** Standing instructions appended to the system prompt (re-read per run). */
  promptFile: string;
  /** Folder of attached reference images — granted via --add-dir. */
  uploadDir: string;
  /** Reference library (assets/references) — scanned to decide folder-hit vs fresh build. */
  referencesDir: string;
  maxTurns: number;
  timeoutMs: number;
  model?: string;
  permissionMode: PermissionMode;
  allowedTools: string[];
  disallowedTools: string[];
  /** Forward ANTHROPIC_API_KEY to the child (default: stripped, so runs bill the subscription). */
  passApiKey: boolean;
  /** External (manual-session) claims older than this are handed back. */
  claimTtlMs: number;
  /**
   * Grace given to a child that has ALREADY marked its request done but is
   * still doing follow-up work (enhancing, verifying, persisting). Once other
   * prompts are waiting, that follow-up must not hold the worker slot — after
   * this long it is ended so the queue moves. With nothing waiting the child
   * runs to the full timeout and finishes its work properly.
   */
  postDoneGraceMs: number;
  /**
   * Newest prompt wins: when a request is waiting and an older one is still
   * running, end the old run at once and take the new one. This is a
   * single-user design tool — the prompt just typed is what the user wants on
   * screen, and an older build is stale work holding the only worker slot.
   * `ARC_PREEMPT=0` turns it off and makes the queue strictly first-in-first-out.
   */
  preemptOnNewRequest: boolean;
  /**
   * How long a child gets to exit after being told to stop before the worker
   * stops waiting on it and frees the slot. Without this a child that ignores
   * the kill (taskkill can fail outright on Windows) holds the only worker slot
   * for ever, and every queued prompt starves behind a request already marked
   * done — observed with pid 16332 still validating 10 minutes after it was
   * superseded, while the next request sat pending.
   */
  killGraceMs: number;
  /**
   * May a run keep changing the model after it has called `mark_request_done`?
   * Off by default — the user's rule (2026-09-04): "don't refine once created,
   * leave it." The model on screen at `done` is final: the backend refuses
   * further /api/preview pushes from that run (see acceptsPush) and ends the
   * run `postDoneGraceMs` after done whether or not anything is queued, once
   * its reference-folder writes have had time to land.
   * `ARC_REFINE_AFTER_DONE=1` restores the old push-early-then-enhance flow.
   */
  refineAfterDone: boolean;
  /** Run a 1-turn login check before claiming anything. */
  preflight: boolean;
  /**
   * What actually runs a job.
   *
   *   "cli" — the installed Claude Code binary with the MCP CAD tools. What ARC
   *           has always used; needs the binary and a login (or an API key with
   *           passApiKey).
   *   "api" — the same method over the Claude API (llm/arc-api-agent.ts). Needs
   *           nothing but ANTHROPIC_API_KEY: no binary, no login, no shell. This
   *           is what makes a deployment with only a key work.
   *
   * ARC_ENGINE_TRANSPORT forces one. Left unset it picks "api" when there is a
   * key but no usable binary, and "cli" otherwise — so an existing machine keeps
   * behaving exactly as it did, and a bare server still runs.
   */
  engineTransport: "cli" | "api";
  /** The key the API transport authenticates with (never logged). */
  apiKey?: string;
  /** Model for the API transport. */
  apiModel: string;
};

export const DEFAULT_ALLOWED_TOOLS = [
  "mcp__bnc-arc-cad__get_dsl_reference",
  "mcp__bnc-arc-cad__validate_cad",
  "mcp__bnc-arc-cad__preview_in_browser",
  "mcp__bnc-arc-cad__mark_request_claimed",
  "mcp__bnc-arc-cad__mark_request_done",
  "mcp__bnc-arc-cad__export_fcstd",
  "Read", "Glob", "Grep", "Write", "Edit", "MultiEdit", "Skill", "TodoWrite", "WebSearch", "WebFetch",
  "Bash(node *)", "Bash(npx tsx *)", "Bash(npm run *)", "Bash(curl *)", "Bash(ls *)", "Bash(cat *)",
  "PowerShell(node *)", "PowerShell(npx tsx *)", "PowerShell(Invoke-RestMethod *)",
  "PowerShell(Get-ChildItem *)", "PowerShell(Test-Path *)",
];

export const DEFAULT_DISALLOWED_TOOLS = [
  // The worker already claimed the request — a second claim would steal the next user's prompt.
  "mcp__bnc-arc-cad__get_pending_request",
  // Nobody is there to answer.
  "AskUserQuestion",
  "EnterPlanMode",
];

export const FALLBACK_SYSTEM_PROMPT =
  "You are the BNC ARC auto worker running unattended. The request on stdin is already claimed: " +
  "never call get_pending_request, never ask questions. Build the model, make it visible with " +
  "preview_in_browser, then call mark_request_done with the request id (pass `error` if you failed).";

export type BinProbe = {
  exists: (p: string) => boolean;
  listDir: (d: string) => string[];
  platform: NodeJS.Platform;
  home: string;
};

function realProbe(): BinProbe {
  return {
    exists: (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } },
    listDir: (d) => { try { return fs.readdirSync(d); } catch { return []; } },
    platform: process.platform,
    home: process.env.USERPROFILE ?? process.env.HOME ?? "",
  };
}

function versionKey(dirName: string): number[] {
  const m = /(\d+(?:\.\d+)*)/.exec(dirName);
  return m ? m[1]!.split(".").map(Number) : [0];
}

function compareVersionDirs(a: string, b: string): number {
  const va = versionKey(a), vb = versionKey(b);
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const d = (va[i] ?? 0) - (vb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Locate a Claude Code binary. Order: ARC_CLAUDE_BIN → native installer
 * (~/.local/bin) → PATH → the VS Code extension's bundled binary (highest
 * version wins; its path changes on every extension update, hence the glob).
 */
export function resolveClaudeBin(env: NodeJS.ProcessEnv, probe: BinProbe = realProbe()): { bin: string | null; source: string } {
  const exe = probe.platform === "win32" ? "claude.exe" : "claude";
  if (env.ARC_CLAUDE_BIN) {
    return probe.exists(env.ARC_CLAUDE_BIN)
      ? { bin: env.ARC_CLAUDE_BIN, source: "ARC_CLAUDE_BIN" }
      : { bin: null, source: `ARC_CLAUDE_BIN points to a missing file: ${env.ARC_CLAUDE_BIN}` };
  }
  const local = path.join(probe.home, ".local", "bin", exe);
  if (probe.exists(local)) return { bin: local, source: "~/.local/bin (native installer)" };
  for (const dir of (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean)) {
    const p = path.join(dir, exe);
    if (probe.exists(p)) return { bin: p, source: "PATH" };
  }
  if (probe.platform === "win32") {
    const extRoot = path.join(probe.home, ".vscode", "extensions");
    const dirs = probe.listDir(extRoot).filter((n) => /^anthropic\.claude-code-\d/.test(n)).sort(compareVersionDirs).reverse();
    for (const d of dirs) {
      const p = path.join(extRoot, d, "resources", "native-binary", "claude.exe");
      if (probe.exists(p)) return { bin: p, source: `VS Code extension ${d}` };
    }
  }
  return { bin: null, source: "no Claude Code binary found (install it, or set ARC_CLAUDE_BIN)" };
}

function numEnv(v: string | undefined, dflt: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : dflt;
}

function listEnv(v: string | undefined, dflt: string[]): string[] {
  return v === undefined ? dflt : v.split(",").map((s) => s.trim()).filter(Boolean);
}

export function loadWorkerConfig(
  env: NodeJS.ProcessEnv,
  opts: { port: number; uploadDir: string; referencesDir?: string; repoRoot?: string; promptFile?: string; probe?: BinProbe },
): WorkerConfig {
  const { bin, source } = resolveClaudeBin(env, opts.probe);
  return {
    enabled: env.ARC_AUTO_WORKER !== "0",
    claudeBin: bin,
    binSource: source,
    // backend/src (tsx) or backend/dist (compiled) → ../../.. = repo root, where .mcp.json lives.
    repoRoot: opts.repoRoot ?? env.ARC_WORKER_CWD ?? path.resolve(__dirname, "..", "..", ".."),
    backendUrl: env.ARC_WORKER_BACKEND_URL ?? `http://localhost:${opts.port}`,
    promptFile: opts.promptFile ?? env.ARC_WORKER_PROMPT_FILE ?? path.resolve(__dirname, "..", "worker", "ARC_WORKER_PROMPT.md"),
    uploadDir: opts.uploadDir,
    referencesDir: opts.referencesDir ?? env.ARC_REFERENCES_DIR ?? path.resolve(__dirname, "..", "assets", "references"),
    maxTurns: numEnv(env.ARC_WORKER_MAX_TURNS, 150),
    timeoutMs: numEnv(env.ARC_WORKER_TIMEOUT_MS, 30 * 60_000),
    model: env.ARC_WORKER_MODEL || undefined,
    permissionMode: env.ARC_WORKER_BYPASS === "1" ? "bypassPermissions" : "acceptEdits",
    allowedTools: listEnv(env.ARC_WORKER_ALLOWED_TOOLS, DEFAULT_ALLOWED_TOOLS),
    disallowedTools: listEnv(env.ARC_WORKER_DISALLOWED_TOOLS, DEFAULT_DISALLOWED_TOOLS),
    passApiKey: env.ARC_WORKER_USE_API_KEY === "1",
    claimTtlMs: numEnv(env.ARC_CLAIM_TTL_MS, 35 * 60_000),
    postDoneGraceMs: numEnv(env.ARC_POST_DONE_GRACE_MS, 60_000),
    preemptOnNewRequest: env.ARC_PREEMPT !== "0",
    killGraceMs: numEnv(env.ARC_KILL_GRACE_MS, 15_000),
    refineAfterDone: env.ARC_REFINE_AFTER_DONE === "1",
    preflight: env.ARC_WORKER_PREFLIGHT !== "0",
    engineTransport: resolveEngineTransport(env, bin),
    apiKey: env.ANTHROPIC_API_KEY,
    apiModel: env.ARC_API_MODEL ?? env.LLM_MODEL ?? "claude-opus-5-5",
  };
}

/**
 * Which transport runs a job. Explicit setting wins; otherwise a key with no
 * binary means the API (the deployed case), and anything else means the CLI
 * (every machine that has Claude Code installed, which is how ARC has always
 * run and must keep running).
 */
export function resolveEngineTransport(
  env: NodeJS.ProcessEnv,
  bin: string | null,
): "cli" | "api" {
  const forced = env.ARC_ENGINE_TRANSPORT?.trim().toLowerCase();
  if (forced === "api" || forced === "cli") return forced;
  return !bin && env.ANTHROPIC_API_KEY ? "api" : "cli";
}

// ── Pure helpers (unit-tested) ────────────────────────────────────────────────

export function buildClaudeArgs(
  req: McpRequest,
  cfg: WorkerConfig,
  systemPrompt: string,
  systemPromptFile?: string,
): string[] {
  const args = [
    "-p",
    // stream-json (which needs --verbose in print mode) gives one JSON event per
    // line as the run progresses, so the worker can report WHAT Claude is doing
    // — "validating parts", "pushing the model" — instead of a bare timer. The
    // final line is the same result object the plain json format prints.
    "--output-format", "stream-json", "--verbose",
    "--permission-mode", cfg.permissionMode,
    "--max-turns", String(cfg.maxTurns),
    "--effort", req.effort,
  ];
  if (cfg.model) args.push("--model", cfg.model);
  // Prefer the FILE form. Windows caps a command line at 32 767 characters and
  // this prompt is ~32 KB on its own, so passing it inline made every spawn fail
  // with ENAMETOOLONG and no worker started at all (2026-09-21) — the failure is
  // in the spawn, so nothing reaches a log the user sees. The path keeps argv short
  // no matter how much the prompt grows.
  if (systemPromptFile) args.push("--append-system-prompt-file", systemPromptFile);
  else if (systemPrompt) args.push("--append-system-prompt", systemPrompt);
  if (cfg.uploadDir) args.push("--add-dir", cfg.uploadDir);
  // Variadic flags go last so they can't swallow anything that follows.
  if (cfg.allowedTools.length) args.push("--allowedTools", ...cfg.allowedTools);
  if (cfg.disallowedTools.length) args.push("--disallowedTools", ...cfg.disallowedTools);
  return args;
}

/**
 * The per-request task, written to the child's stdin (no argv quoting or length
 * limits).
 *
 * `libraryBriefing` is the backend's already-decided answer to "is this object
 * in the reference folder?" (see reference-folders.ts). Handing the verdict
 * over rather than making the run discover it saves the several turns of
 * INDEX.md reading and globbing that used to precede the first push.
 */
export function composeRequestPrompt(
  req: McpRequest,
  libraryBriefing?: string | null,
  opts: { refineAfterDone?: boolean; standardsPath?: string | null } = {},
): string {
  const refine = opts.refineAfterDone === true;
  // The team's modelling standard, when one has been loaded in the app (standards.ts).
  const standards = opts.standardsPath
    ? [`Modelling standard (the team's skill file — Read it; its "How we model" rules and its parameter labels bind whatever you write): ${opts.standardsPath}`]
    : [];
  if (req.kind === "drawing-check") return composeDrawingCheckPrompt(req, standards);
  // An image build normally forbids opening a reference folder. When the
  // briefing says this exact drawing is already stored, that ban would force a
  // rebuild of a model that exists — so the fixed path gains a step and the ban
  // is narrowed to every folder EXCEPT the matched one.
  const storedMatch = !!req.imagePath && !!libraryBriefing;
  const sheet = req.modelType === "sheet";
  const stepFour = [
    "  4. ONE build-cli run, WITH the drawing's numbers: build-cli.ts <your.dsl> --expect=<W>x<D>x<H>",
    "     --expect-holes=R3x8,R4x8 --min-radius=<RMIN>  (size in mm, W=X D=Y H=Z, 0 for an axis the drawing omits;",
    "     holes as radius x count, one entry per callout — a Ø22 hole is R11x1, a drafted (cored) hole counts at its",
    "     mouth; --min-radius fails while an edge that has room for a round is still sharp). It exits non-zero and",
    "     names what is wrong. Overall",
  ];
  return [
    `ARC web-app request #${req.id} — ALREADY CLAIMED for you. Do NOT call get_pending_request.`,
    `Effort: ${req.effort}`,
    ...MODEL_TYPE_RULES[req.modelType ?? "part"],
    `Reference image: ${req.imagePath ?? "none"}`,
    ...((req.imagePaths?.length ?? 0) > 1
      ? [`Additional reference images (${req.imagePaths!.length - 1} — the same upload: a PDF's pages / more views; Read EVERY one): ${req.imagePaths!.slice(1).join(", ")}`]
      : []),
    ...(req.textPaths?.length
      ? [`Drawing text layer (the vector PDF's or SVG's own text — every dimension string exactly as written; trust these numbers over what you read off the pixels): ${req.textPaths.join(", ")}`]
      : []),
    `Attempt: ${req.attempts}`,
    ...(req.imagePath && req.reportPath ? [`Dimension report (you write it — step 4a): ${req.reportPath}`] : []),
    ...standards,
    ...(req.imagePath
      ? [
        "2D → 3D BUILD — FIXED PATH. The attached reference IS the spec. Getting the dimensions right beats being",
        "quick (the user's decision, 2026-09-04): there is no time limit on matching the drawing. Do these steps,",
        "and nothing else — the path is short because detours never helped, not to save seconds:",
        "  1. mark_request_claimed",
        ...(storedMatch
          ? ["  1a. READ THE STORED MODEL named in the STORED DRAWING MATCH below and start from it. The",
             "      drawing is already built, so steps 2-4 become checking and improving THAT model",
             "      against the reference — not writing a new one.",
             ...(sheet
               ? ["      (The type is SHEET METAL: a stored model not built with sheet() must be REBUILT as sheet metal.)"]
               : ["      (A stored model of a plastic or cast part with no draft( in its script is NOT finished: step 2a applies to it.",
                  "      So is one with no \"break\" in its script: step 3a applies to it.)"])]
          : []),
        "  2. Read the reference image(s) and any text-layer .txt above. Take every dimension off them in ONE pass —",
        "     bracketed ones, angles and the title block (material, mass) included. A DRAFT / TAPER angle on a wall, e.g.",
        "     \"(1.5°)\", is geometry: build it with draft(shape, { angle, direction, neutral }) on the outside AND on the",
        "     hollow (same angle, same neutral plane = where the sheet's size holds). Count repeated features (grooves,",
        "     ribs, holes) in every view that shows them.",
        ...(sheet ? [] : DRAFT_QUESTION_STEP(req.id)),
        ...(sheet ? SHEET_METAL_STEP : [
          "  3. Write the DSL to a scratch .dsl file (Param.number per called-out dimension). For an outline with R",
          "     callouts use sk.roundedPoly([[x, y, r], ...]) — corner points plus each corner's R, tangent arcs solved",
          "     exactly (concave corners included) — then loft() it. Do NOT hand-derive arc centres with sk.arc(), and do",
          "     not use polygon()/spline(): straight lines and fitted curves both discard the drawing's radii.",
        ]),
        ...(sheet ? [] : NO_SHARP_EDGES_STEP),
        ...(sheet
          ? [
            "  4. ONE build-cli run, WITH the drawing's numbers: build-cli.ts <your.dsl> --expect=<W>x<D>x<H>",
            "     --expect-holes=R3x8,R4x8  (NO --min-radius: sheet metal is not rounded; size in mm, W=X D=Y H=Z, 0 for an",
            "     axis the drawing omits; holes as radius x count, one entry per callout — a Ø22 hole is R11x1). Read its",
            "     SHEET METAL line: the flat size and every bend, \"unfoldable\" — or why not. It exits non-zero and names what is wrong. Overall",
          ]
          : stepFour),
        "     size CANNOT see a missing hole, so --expect-holes is required whenever the drawing shows any. Also need:",
        "     right body count, nothing EMPTY/FAILED/FLOATING, and every R callout present as a radius in your DSL → go.",
        ...(req.reportPath ? DIMENSION_REPORT_STEP : []),
        "  5. preview_in_browser (once).",
        "  6. POST /api/preview/target with the part's \"name\" (title block, else a short descriptive name) and its",
        "     overall w/d/h in mm (+ massG, material). The backend saves the model to assets/references/<name>/ from this.",
        ...(req.reportPath
          ? ["     (Your report's \"part\" block already told the backend the same: if this call is refused or fails, do NOT",
             "     try other ways to send it — go on to step 7.)"]
          : []),
        "  7. mark_request_done. Stop. Do not write anything under assets/references/ yourself.",
        "DO NOT, on this path: read this project's source code (backend/, frontend/, mcp-server/ — nothing there is the",
        storedMatch
          ? "spec); read the shape library, INDEX.md or any reference folder OTHER than the matched one below;"
            + " WebSearch (unless the reference is a photo, not"
          : "spec); read the shape library, INDEX.md or any reference folder; WebSearch (unless the reference is a photo, not",
        "a drawing); TodoWrite; run occt-check; write probe scripts. Not one of those has ever improved a model, and each",
        storedMatch
          ? "has cost a whole build. Roughly a dozen tool calls is the path with a stored model to start from."
          : "has cost a whole build. Roughly ten tool calls is the path; past fifteen you are somewhere you should not be.",
      ]
      : []),
    `Refinement after done: ${refine
      ? "ALLOWED — further pushes keep updating the viewport."
      : "OFF — ONE push, then mark_request_done, then only file writes. Any later push is refused (HTTP 409)."}`,
    "",
    "User prompt:",
    req.prompt,
    "",
    ...(libraryBriefing ? [libraryBriefing, ""] : []),
    `Call mark_request_claimed with id "${req.id}" FIRST — that is what tells the user their request was accepted.`,
    ...(refine ? [] : [
      "Verify BEFORE the push, not after: validate_cad the snippet, confirm the solid count, and — when the",
      "reference is a dimensioned drawing or PDF — check that the bounding box and every called-out",
      "dimension equal the drawing's values (within 0.5 mm) before you push.",
    ]),
    `When the model is visible in the browser (preview_in_browser succeeded), call mark_request_done with id "${req.id}".`,
    `If you cannot build it, call mark_request_done with id "${req.id}" and a short error message.`,
  ].join("\n");
}

/**
 * What kind of object to make — the user's choice in the app's top bar (Type), sent with the request
 * (2026-10-21: "if I click part design it should create an object based on the part design concept …
 * sheet metal … should be unfoldable … sheet metal forming object should not be unfoldable … in sheet
 * metal there should not fillet … assembly …").
 */
const MODEL_TYPE_RULES: Record<"part" | "sheet" | "assembly", string[]> = {
  part: [
    "Model type: PART DESIGN (the user's choice in the app). One solid part built from features — extrude / revolve / loft,",
    "holes, pockets, fillets and chamfers — under every rule below.",
  ],
  sheet: [
    "Model type: SHEET METAL (the user's choice in the app). Build it with sheet(thickness, bendRadius, kFactor) — see",
    "\"MODEL TYPES\" in your standing instructions and the SHEET METAL section of get_dsl_reference:",
    "  - ONE thickness everywhere. A bent part is sm.profile([[x, z], ...], width, side) — the virtual-sharp corners of ONE",
    "    face, every corner a bend of inside radius R; a tray is sm.base(L, W) + sm.flange(edge, H). Holes, slots and cut-outs",
    "    with sm.hole / sm.slot / sm.cutout on their face; sm.name(\"<part name>\"); the model is sm.solid().",
    "  - NO fillet() and NO chamfer() — not on the sheet part, not \"break\": sheet metal has no fillets (the user's rule). The",
    "    bends carry the radius; the cut edges stay as cut. The minimum-edge-radius rule and the draft question do NOT apply.",
    "  - It MUST UNFOLD: plain walls, bends, holes and cut-outs only — build-cli prints its flat pattern. Only a part the",
    "    drawing shows FORMED (an emboss, a louver, a bead, a drawn or stamped shape) is made with sm.emboss / sm.louver /",
    "    sm.formed(\"why\") or formedSheet(shape, T): it is then sheet metal that CANNOT be unfolded — say so in your report.",
    "  - The app unfolds by the CLASS read from the SOLID (later cuts and union-ed ears included). build-cli prints",
    "    \"SHEET CLASS (from the solid): …\"; a plain part must read Bent sheet metal (or Flat sheet) with no WARNING. Not sheet",
    "    metal = the thickness is not one value; Formed = a doubly curved face. Fix the model before pushing.",
    "  - Inside bend radius and K-factor from the drawing (a note, a bend table, a flat-pattern view). Otherwise R = thickness",
    "    (or the material's minimum radius if larger) and K from the R/T table (R = T: 0.41). Pass both to sheet(T, R, K) and",
    "    say they were assumed. A flat-pattern length on the drawing is checked against build-cli's.",
    "  - READ reverse-cad/backend/worker/SHEET_METAL_FORMING.md first: gauge → mm, the minimum radius by material, the K",
    "    table, the blank of a drawn part, hole-flange pre-holes, punch and die sizes. The drawing wins; a value from there",
    "    fills a gap only and is reported as assumed with its source. Do not change a drawn value or add process advice.",
    "  - UNLESS the drawing is plainly not sheet metal (the Type stays set between requests): a moulding or casting (rubber,",
    "    plastic, cast metal in the title block), a solid block whose thickness is not one value, draft or fillet callouts, no",
    "    bends. Build that as PART DESIGN — draft from the drawing, fillet(part, RMIN, \"break\"), the --min-radius gate — and",
    "    say so in the first line of your final message and of the report's summary. Never drop a callout to fit the type",
    "    (cell base rubber, 2026-10-29: an EPDM pad built with sheet() lost its draft and every round).",
  ],
  assembly: [
    "Model type: ASSEMBLY (the user's choice in the app). Every component is its OWN part:",
    "  - return assembly(body(\"Part name\", shape, \"#colour\"), body(…), …) — never union two parts into one; each body is",
    "    placed where it sits in the assembled product (no exploding, no gaps that are not in the drawing);",
    "  - the part names are the drawing's part list / balloons when it has them (item names, not \"Part 1\"); identical parts",
    "    (bolts, washers, pins) carry the SAME name — that is how the app's parts list counts them;",
    "  - each part follows its own kind's rules: a machined or moulded part as part design (draft, minimum edge radius), a",
    "    sheet-metal part built with sheet() (no fillets);",
    "  - build-cli checks the overall size of the whole assembly; also check every part is there and none is empty.",
  ],
};

/** Step 3 of a 2D → 3D build when the type is sheet metal. */
const SHEET_METAL_STEP = [
  "  3. SHEET METAL: write the DSL to a scratch .dsl file (Param.number per called-out dimension) with sheet(T, R, K):",
  "     a bent part = sm.profile([[x, z], ...], width, \"left\"|\"right\") — the drawing's outside (or inside) face through",
  "     its virtual-sharp corners, the metal on the given side as you walk it; a tray = sm.base(L, W) + sm.flange(…).",
  "     Every hole, slot and cut-out on the face it is on: sm.hole(seg, u, y, dia) — seg = the profile segment, u = the",
  "     distance along it from its first corner, y = across the width. NO fillet / chamfer anywhere on it. The model is",
  "     sm.solid(). Plain sheet metal must unfold; only formed features (sm.emboss, sm.louver) make a formed part.",
];

/**
 * Step 2a of a 2D → 3D build — the user's rule of 2026-10-12: "plastic parts, and casting
 * parts, must have draft angle — ask what the draft angle is; the user will give it; create
 * the model based on it." A sheet that states the angle has answered already; one that does
 * not leaves nothing to read it from, so the run asks in the app's chat (ask.ts, ask-cli.ts)
 * and waits. This is the ONE question an unattended run may ask.
 */
const DRAFT_QUESTION_STEP = (id: string): string[] => [
  "  2a. PLASTIC OR CAST PART → IT MUST HAVE A DRAFT ANGLE (the user's rule). Plastic: the material is ABS, PP, PA /",
  "     nylon, PC, POM, PBT, PE, PVC, TPU …, or the sheet carries a note or tolerance table for moulded parts.",
  "     Casting: die-cast or sand-cast aluminium, zinc, magnesium or iron (ADC12, LM6, A380, ZAMAK, FG / SG iron),",
  "     \"CASTING\", \"AS CAST\". Which angle — in this order:",
  "       (1) the user's prompt gives one → use it;",
  "       (2) the sheet states one (\"(1.5°)\", \"DRAFT 2°\") → use the sheet's;",
  "       (3) otherwise ASK THE USER, BEFORE you write the model. It is the one question you may ask:",
  `             npx tsx reverse-cad/mcp-server/src/ask-cli.ts ${id} "<your question>" --suggest=1,1.5,2 --unit=deg`,
  "           The question appears in the user's chat with those answers as buttons. Say what you found and what you",
  "           need, in one or two plain sentences, e.g. \"This is an injection-moulded ABS part and the drawing gives",
  "           no draft angle. What draft angle should its walls have, in degrees?\" The command prints one line:",
  "             ANSWER: <what they typed>   → build with THAT angle (\"0\" or \"no draft\" = vertical walls);",
  "             NO ANSWER YET …             → run the SAME command again; the question stays in the chat;",
  "             GIVE UP: …                  → build with 1° (plastic) or 2° (casting), and say in the report row and",
  "                                           in your final message that the angle was ASSUMED, not given;",
  "             CLOSED: …                   → the request is over: stop.",
  "     Build it on EVERY wall along the pull direction, outside and hollow: draft(shape, { angle, direction, neutral }).",
  "     Dimension-report row: callout \"DRAFT 1.5° (given by the user)\" (or \"… (assumed)\"), drawing = model = the angle.",
  "     A machined, turned, sheet-metal or printed part gets no draft and no question.",
];

/**
 * Step 3a of a 2D → 3D build — the user's rule of 2026-10-12: "don't maintain sharp edges, add
 * minimum radius for all the parts." A part straight out of booleans measures exactly right
 * with every edge at a knife's angle, so the rule needs its own step and its own gate
 * (build-cli --min-radius, step 4): size, holes and volume cannot see it.
 */
const NO_SHARP_EDGES_STEP = [
  "  3a. NO SHARP EDGES (the user's rule): every edge the sheet does not dimension carries the MINIMUM EDGE RADIUS —",
  "     RMIN = Param.number(\"Minimum edge radius 0.5\", 0.5, 0.2, 1, 0.05). The sheet's general note (\"BREAK ALL",
  "     SHARP EDGES 0.3\", \"UNSPECIFIED RADII R1\") or the user's prompt gives another value → use that. An edge WITH a",
  "     callout keeps its callout. fillet(part, RMIN, \"break\") rounds every sharp edge that has room for it (at RMIN,",
  "     at RMIN/2 where the faces beside it are narrow, not at all on a step smaller than that — a 0.2 deep groove,",
  "     raised lettering). In this order:",
  "       (1) each simple solid's own edges BEFORE it is joined or cut (the outside block, a lip or flange — a break",
  "           in a lip is cut from the lip while it is a plain block);",
  "       (2) the hollow as ONE solid — cavity minus ribs, bosses (holes already in them) and webs, plus a slab under",
  "           the open face — then ONE fillet(hollow, RMIN, \"break\");",
  "       (3) features smaller than RMIN are cut into / joined to the outside AFTER its edges are round;",
  "       (4) ONE subtract(outside, hollow);  (5) fillet(body, RMIN, \"break\") for the edges that cut made.",
  "     Dimension-report row: callout \"MIN R0.5 — no sharp edges (standing rule, not on the sheet)\", drawing = model =",
  "     RMIN, and in \"what\" the features left sharp because they are smaller than the radius.",
];

/**
 * Step 4a of a 2D → 3D build: the run accounts for every callout of the drawing against the
 * model it is about to push. The table lands in the app's Report window (it travels with the
 * push — POST /api/preview attaches it) next to what the app measures on the built solid
 * itself, so a row is only as good as where its model value came from: hence `basis`.
 */
const DIMENSION_REPORT_STEP = [
  "  4a. Add --measure to that run: it prints what the BUILT SOLID has — the radius of every round face and circular",
  "      edge, and where its flat faces lie along X, Y and Z. Then write the DIMENSION REPORT to the path above, BEFORE",
  "      the push (the app shows it under its Report button, beside what it measures itself). JSON of exactly this shape:",
  '      {"part": {"name": "Pillar bracket", "w": 120, "d": 40, "h": 60, "massG": 185, "material": "Aluminium 6061"},',
  '       "summary": "<one sentence>", "callouts": [{"callout": "2X R4.00", "what": "ridge top edges, both sides",',
  '        "drawing": 4, "model": 4, "parameter": "Outside fillets R4", "basis": "parameter", "status": "ok"}]}',
  '      "part" is the part\'s name (title block, else a short descriptive name) and its overall w/d/h in mm (+ massG and',
  "      material when the sheet gives them) — the same name and numbers as step 6; the backend names the model from it.",
  "      ONE entry per callout of the drawing — every length, Ø, R, angle, count and note that states a size — overall",
  '      sizes first. "drawing" is the value on the sheet; "model" is what your model has for it; "parameter" is the label',
  '      of the Param.number that says it (null if none). "basis" is how you know the model\'s value: "measured" (this',
  '      build printed it: ROOT SIZE, HOLE CHECK, a line of MEASURED), "parameter" (a Param.number sets it) or "derived"',
  '      (it follows from the script — say how in "what"). For a LENGTH, say where the solid has it, so that the app can',
  '      measure the row itself: "at": {"axis": "z", "from": 0, "to": 20} when two flat faces of the solid bound it (their',
  '      positions exactly as --measure printed them — a step, a thickness, a slot width), or "at": {"axis": "x", "overall":',
  '      true} when it is the solid\'s whole extent along that axis. Leave "at" out where no two flat faces bound the',
  '      length. status: "ok" when the two agree within 0.05 mm or the drawing\'s',
  '      own tolerance; "mismatch" when the model differs and you could not make it agree (say why in "what"); "missing"',
  '      when the model does not have the feature; "unclear" when the callout cannot be read or contradicts another.',
  '      Never write a model value you did not get from the script or from this build, and never guess one to make a row',
  '      "ok": this table is what the user reads as checked.',
  '      A row you are about to mark "missing" is a feature you have not built: go back and build it, then build-cli again.',
  "      The backend REFUSES the push (step 5) while the report lists a missing callout, or is not written; only what the",
  '      kernel truly cannot build is pushed without, as "mismatch" with the exact reason.',
];

/**
 * The task of a DRAWING CHECK: a model exists, a drawing says what it should be, and the two
 * are compared callout by callout. Only what the drawing contradicts is changed — this is how
 * a model that came in as a STEP (now an editable script, see /api/import/step-script) or a
 * 2D → 3D build that turned out wrong is put right without building it again.
 *
 * What was found is written to `req.checkPath` as JSON; the app shows it in the chat. A check
 * that finds nothing to correct pushes nothing, and is still a finished request.
 */
function composeDrawingCheckPrompt(req: McpRequest, standards: string[]): string {
  if (req.reportOnly) return composeDrawingComparePrompt(req, standards);
  const stem = (req.modelPath ?? "model.dsl").replace(/\.dsl$/i, "");
  return [
    `ARC web-app request #${req.id} — ALREADY CLAIMED for you. Do NOT call get_pending_request.`,
    `Effort: ${req.effort}`,
    `Drawing: ${req.imagePath ?? "none"}`,
    ...((req.imagePaths?.length ?? 0) > 1
      ? [`More pages / views of the same drawing (Read EVERY one): ${req.imagePaths!.slice(1).join(", ")}`]
      : []),
    ...(req.textPaths?.length
      ? [`Drawing text layer (the vector PDF's or SVG's own text — every dimension string exactly as written; trust these numbers over what you read off the pixels): ${req.textPaths.join(", ")}`]
      : []),
    `Model script: ${req.modelPath ?? "none"}`,
    `Comparison report (you write it): ${req.checkPath ?? "none"}`,
    `Attempt: ${req.attempts}`,
    ...standards,
    "DRAWING CHECK — FIXED PATH. This is NOT a 2D → 3D build: a model of this part already exists (the script above),",
    "and section 0 of your standing instructions (\"build from the reference alone\") does not apply. The drawing IS the",
    "spec. Find where the model differs from it and correct ONLY that. Do these steps, and nothing else:",
    "  1. mark_request_claimed",
    "  2. Read the drawing image(s) and any text-layer .txt above. List EVERY callout once: overall sizes, steps, Ø, R,",
    "     angles, chamfers, counts (\"4x\"), hole and thread notes. Note what each one's extension lines span — a number",
    "     may be a chain dimension, not an overall size.",
    "  3. Read the model script. Its Param.number lines are the model's dimensions (label, value); the lines after them",
    "     say where each one is used. Build it once as it is — build-cli.ts <model script> --volume — so you know its",
    "     overall size and volume before you change anything.",
    "  4. Compare callout by callout: which parameter (or plain coordinate) of the script says it, the model's value, the",
    "     drawing's value. Equal within 0.05 mm, or within the drawing's own tolerance, is \"ok\". A callout nothing in the",
    "     script says is a missing or wrongly shaped feature. A dimension of the model that the drawing does not give is",
    "     left exactly as it is.",
    `  5. Correct a COPY of the script (${stem}-corrected.dsl): set the default of each Param.number concerned to the`,
    "     drawing's value — keep the variable name, rewrite the label where the label carries the value, keep min and max",
    "     around the new value — and add, remove or reshape a feature only where a callout requires it. A plain number",
    "     that the drawing calls out becomes a Param.number. Nothing else changes: not the order of the lines, not the",
    "     features the drawing agrees with.",
    "     A piece kept from an imported STEP file - a line box(w, d, h, \"imported:<key>\") - has no parameter and is never",
    "     re-typed: what the drawing says differently about IT is corrected by a DIRECT EDIT after the script's last line",
    "     (offset(part, d, \"z\", at) moves the flat faces at that position; offset(part, d, \"x\", at, \"above\") lengthens or",
    "     shortens the part there; offset(part, d, \"r\", radius) resizes its full round faces) - your standing instructions",
    "     say how, under \"box(w, d, h, \"imported:<key>\") is NOT a block\". What no direct edit can answer stays a mismatch,",
    "     with the reason.",
    "  6. ONE build-cli run on the corrected script WITH the drawing's numbers: --expect=<W>x<D>x<H> (0 for an axis the",
    "     drawing omits) and --expect-holes=R3x8,R4x8 whenever the drawing shows holes, and --measure (where the corrected",
    "     solid's flat faces lie, the radii it has: what the report's rows are checked against). It must pass before any push.",
    "  7. If anything was corrected: preview_in_browser (once) with the corrected script, then POST /api/preview/target",
    "     with the part's name and overall w/d/h in mm. If the model already agreed with every callout: push NOTHING.",
    "  8. Write the comparison report to the path above, as JSON of exactly this shape:",
    '     {"changed": true, "summary": "<one sentence>", "callouts": [{"callout": "Ø22", "what": "bore diameter",',
    '       "parameter": "Hole diameter 21.5", "model": 21.5, "drawing": 22, "status": "corrected"}]}',
    '     One entry per callout of the drawing. status is "ok", "corrected", "added", "removed", "mismatch" or "unclear";',
    '     "parameter" is the label of the Param.number that says the callout (null if none); "mismatch" is for a callout the',
    '     model still differs from because nothing you may do here corrects it — say why in "what"; "unclear" is for a',
    '     callout that cannot be read or that contradicts another — say which in "what". For a corrected row "model" is the',
    '     value BEFORE the correction. For a LENGTH, say where the CORRECTED solid has it, so that the app can measure the',
    '     row itself: "at": {"axis": "z", "from": 0, "to": 20} when two flat faces bound it (their positions exactly as',
    '     --measure prints them for the corrected script), or "at": {"axis": "x", "overall": true} for the whole extent',
    '     along an axis; leave "at" out where no two flat faces bound it. Never guess a value to make a row "ok".',
    "  9. mark_request_done. Stop.",
    "DO NOT, on this path: rebuild the model from the drawing; re-order, rename or restyle what is already right; read this",
    "project's source code, the shape library or any reference folder; WebSearch; write anything under assets/references/.",
    "",
    "User prompt:",
    req.prompt,
    "",
    `Call mark_request_claimed with id "${req.id}" FIRST — that is what tells the user their request was accepted.`,
    `When the report is written (and the corrected model, if any, is visible in the browser), call mark_request_done with id "${req.id}".`,
    `If you cannot do the check, call mark_request_done with id "${req.id}" and a short error message.`,
  ].join("\n");
}

/**
 * A drawing check that only COMPARES ("compare with the drawing" in the app's Report window):
 * the same accounting of every callout, but the script is not touched and nothing is pushed.
 * A build-cli check that fails here is the finding, not something to repair.
 */
function composeDrawingComparePrompt(req: McpRequest, standards: string[]): string {
  return [
    `ARC web-app request #${req.id} — ALREADY CLAIMED for you. Do NOT call get_pending_request.`,
    `Effort: ${req.effort}`,
    `Drawing: ${req.imagePath ?? "none"}`,
    ...((req.imagePaths?.length ?? 0) > 1
      ? [`More pages / views of the same drawing (Read EVERY one): ${req.imagePaths!.slice(1).join(", ")}`]
      : []),
    ...(req.textPaths?.length
      ? [`Drawing text layer (the vector PDF's or SVG's own text — every dimension string exactly as written; trust these numbers over what you read off the pixels): ${req.textPaths.join(", ")}`]
      : []),
    `Model script: ${req.modelPath ?? "none"}`,
    `Comparison report (you write it): ${req.checkPath ?? "none"}`,
    `Attempt: ${req.attempts}`,
    ...standards,
    "DRAWING CHECK — COMPARE ONLY, FIXED PATH. This is NOT a 2D → 3D build and NOT a correction: a model of this part",
    "already exists (the script above), and section 0 of your standing instructions (\"build from the reference alone\")",
    "does not apply. Say where the model differs from the drawing. Change NOTHING and push NOTHING. Do these steps, and",
    "nothing else:",
    "  1. mark_request_claimed",
    "  2. Read the drawing image(s) and any text-layer .txt above. List EVERY callout once: overall sizes, steps, Ø, R,",
    "     angles, chamfers, counts (\"4x\"), hole and thread notes. Note what each one's extension lines span — a number",
    "     may be a chain dimension, not an overall size.",
    "  3. Read the model script. Its Param.number lines are the model's dimensions (label, value); the lines after them",
    "     say where each one is used.",
    "  4. ONE build-cli run on the script exactly as it is, WITH the drawing's numbers: build-cli.ts <model script>",
    "     --expect=<W>x<D>x<H> (0 for an axis the drawing omits), --expect-holes=R3x8,R4x8 whenever the drawing shows",
    "     holes, and --measure --volume. --measure prints what the BUILT SOLID has: the radius of every round face and",
    "     circular edge, and where its flat faces lie along X, Y and Z. A check that FAILS here is a finding for the",
    "     report — do not repair the script.",
    "  5. Compare callout by callout: which parameter (or plain coordinate) of the script says it, the model's value, the",
    "     drawing's value. Equal within 0.05 mm, or within the drawing's own tolerance, is \"ok\".",
    "  6. Write the comparison report to the path above, as JSON of exactly this shape:",
    '     {"changed": false, "summary": "<one sentence>", "callouts": [{"callout": "Ø22", "what": "bore diameter",',
    '       "parameter": "Hole diameter 21.5", "model": 21.5, "drawing": 22, "basis": "parameter", "status": "mismatch"}]}',
    '     One entry per callout of the drawing, overall sizes first. status is "ok", "mismatch" (the model has the feature',
    '     at another value), "missing" (the model does not have the feature) or "unclear" (the callout cannot be read or',
    '     contradicts another — say which in "what"). "parameter" is the label of the Param.number that says the callout',
    '     (null if none). "basis" is how you know the model\'s value: "measured" (the build printed it: ROOT SIZE, HOLE',
    '     CHECK, a line of MEASURED), "parameter" (a Param.number sets it) or "derived" (it follows from the script — say',
    '     how in "what"). For a LENGTH, say where the solid has it, so that the app can measure the row itself: "at":',
    '     {"axis": "z", "from": 0, "to": 20} when two flat faces of the solid bound it (their positions exactly as --measure',
    '     printed them), or "at": {"axis": "x", "overall": true} when it is the solid\'s whole extent along that axis; leave',
    '     "at" out where no two flat faces bound it. Never write a model value you did not get from the script or the build, and never guess one to',
    '     make a row "ok".',
    "  7. mark_request_done. Stop.",
    "DO NOT, on this path: edit, copy or rewrite the script; call preview_in_browser or POST /api/preview/target; read this",
    "project's source code, the shape library or any reference folder; WebSearch; write anything under assets/references/.",
    "",
    "User prompt:",
    req.prompt,
    "",
    `Call mark_request_claimed with id "${req.id}" FIRST — that is what tells the user their request was accepted.`,
    `When the report is written, call mark_request_done with id "${req.id}".`,
    `If you cannot do the comparison, call mark_request_done with id "${req.id}" and a short error message.`,
  ].join("\n");
}

/**
 * Child environment: strip Claude Code's nested-session guard (the backend is
 * often started from a Claude-managed terminal, and a child that inherits
 * CLAUDECODE=1 refuses to start), point the child's MCP server at this
 * backend, and keep the run on the subscription rather than the API key the
 * backend may hold for its own "AI" engine.
 */
export function buildChildEnv(env: NodeJS.ProcessEnv, cfg: WorkerConfig): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = { ...env };
  for (const k of ["CLAUDECODE", "CLAUDE_CODE_CHILD_SESSION", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SSE_PORT"]) delete out[k];
  if (!cfg.passApiKey) delete out.ANTHROPIC_API_KEY;
  out.BNC_ARC_BACKEND_URL = cfg.backendUrl;
  return out;
}

export type ClaudeResult = {
  is_error?: boolean;
  result?: string;
  num_turns?: number;
  duration_ms?: number;
  session_id?: string;
};

/** `claude -p --output-format json` prints one JSON document; tolerate noise around it. */
export function parseClaudeJson(stdout: string): ClaudeResult | null {
  const text = stdout.trim();
  if (!text) return null;
  try { return JSON.parse(text) as ClaudeResult; } catch { /* fall through */ }
  const lines = text.split(/\r?\n/).reverse();
  for (const line of lines) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    try { return JSON.parse(t) as ClaudeResult; } catch { /* keep looking */ }
  }
  return null;
}

// ── Live activity from the stream-json event stream ───────────────────────────

export type WorkerActivity = { step: string; tool?: string; at: number; toolCalls: number };

function baseName(p: unknown): string {
  return typeof p === "string" ? (p.split(/[\\/]/).pop() ?? p) : "";
}

/** One human-readable line per tool call — what the browser pill shows while it waits. */
export function describeToolUse(name: string, input: Record<string, unknown> | undefined): string {
  const inp = input ?? {};
  switch (name) {
    case "mcp__bnc-arc-cad__validate_cad": return "validating parts with the CAD kernel";
    case "mcp__bnc-arc-cad__preview_in_browser": return "pushing the model to the browser";
    case "mcp__bnc-arc-cad__mark_request_done": return "marking the request done";
    case "mcp__bnc-arc-cad__get_dsl_reference": return "reading the DSL reference";
    case "mcp__bnc-arc-cad__export_fcstd": return "exporting FCStd";
    case "Read": return `reading ${baseName(inp.file_path)}`.trim();
    case "Glob": case "Grep": return "searching the reference library";
    case "Write": case "Edit": case "MultiEdit": return `writing ${baseName(inp.file_path)}`.trim();
    case "Bash": case "PowerShell": {
      if (/ask-cli\.ts/.test(String(inp.command ?? ""))) return "asking you a question in the chat — waiting for your answer";
      const d = typeof inp.description === "string" && inp.description ? inp.description : String(inp.command ?? "").slice(0, 60);
      return `running: ${d}`;
    }
    case "WebSearch": case "WebFetch": return "researching online";
    case "Skill": return `using skill ${String(inp.skill ?? "")}`.trim();
    case "TodoWrite": return "planning the build";
    case "Agent": return "delegating to a sub-agent";
    default: return name.replace(/^mcp__[^_]+__/, "");
  }
}

/**
 * Incremental parser for `--output-format stream-json`: tracks the current
 * step (latest tool_use) and captures the final `result` event, without
 * holding the whole stream in memory. A plain json-format document (no
 * `type`) is accepted as the result too.
 */
export class ClaudeStreamTracker {
  private buf = "";
  activity?: WorkerActivity;
  toolCalls = 0;
  lastText?: string;
  result: ClaudeResult | null = null;

  constructor(private readonly now: () => number = Date.now) {}

  feed(chunk: string): void {
    this.buf += chunk;
    let nl: number;
    while ((nl = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, nl).trim();
      this.buf = this.buf.slice(nl + 1);
      if (line) this.line(line);
    }
    // A runaway partial line must not eat memory.
    if (this.buf.length > 4_000_000) this.buf = this.buf.slice(-1_000_000);
  }

  end(): void {
    const rest = this.buf.trim();
    this.buf = "";
    if (rest) this.line(rest);
  }

  private line(line: string): void {
    if (!line.startsWith("{")) return;
    let obj: { type?: string; message?: { content?: unknown }; is_error?: boolean; result?: string };
    try { obj = JSON.parse(line); } catch { return; }
    if (obj.type === "result" || (obj.type === undefined && ("is_error" in obj || "result" in obj))) {
      this.result = obj as ClaudeResult;
      return;
    }
    if (obj.type !== "assistant") return;
    const content = obj.message?.content;
    if (!Array.isArray(content)) return;
    for (const b of content as Array<{ type?: string; name?: unknown; input?: Record<string, unknown>; text?: unknown }>) {
      if (b?.type === "tool_use") {
        this.toolCalls++;
        this.activity = { step: describeToolUse(String(b.name), b.input), tool: String(b.name), at: this.now(), toolCalls: this.toolCalls };
      } else if (b?.type === "text" && typeof b.text === "string" && b.text.trim()) {
        this.lastText = b.text.trim().slice(0, 200);
      }
    }
  }
}

export type RunEnd = {
  exitCode: number | null;
  timedOut: boolean;
  parsed: ClaudeResult | null;
  /** Did a preview reach the backend during the run? That IS the model being created. */
  pushed: boolean;
  stderrTail: string;
  timeoutMs: number;
};

export type Outcome = { kind: "done" | "error" | "requeue_auth"; error?: string; summary?: string };

export function decideOutcome(end: RunEnd): Outcome {
  const summary = (end.parsed?.result ?? "").trim().slice(0, 400) || undefined;
  if (end.timedOut) {
    return { kind: "error", error: `ARC worker timed out after ${Math.round(end.timeoutMs / 60_000)} min`, summary };
  }
  if (end.parsed?.is_error) {
    const msg = (end.parsed.result ?? "unknown error").trim();
    if (/not logged in/i.test(msg)) return { kind: "requeue_auth", error: msg, summary };
    return { kind: "error", error: `Claude Code: ${msg.slice(0, 300)}`, summary };
  }
  if (end.exitCode !== 0) {
    return { kind: "error", error: `Claude Code exited with code ${end.exitCode}${end.stderrTail ? `: ${end.stderrTail}` : ""}`, summary };
  }
  if (end.pushed) return { kind: "done", summary };
  return { kind: "error", error: `ARC worker finished without pushing a model${summary ? `: ${summary}` : ""}`, summary };
}

// ── The worker ────────────────────────────────────────────────────────────────

export type AuthState = "unknown" | "ok" | "not_logged_in" | "error";

export type SpawnOpts = { cwd: string; env: NodeJS.ProcessEnv };
export type SpawnFn = (bin: string, args: string[], opts: SpawnOpts) => ChildProcess;

export type WorkerDeps = {
  queue: McpQueue;
  cfg: WorkerConfig;
  /** Monotonic count of /api/preview pushes — how the worker knows a model reached the browser. */
  getPushCount: () => number;
  log?: (msg: string) => void;
  spawnImpl?: SpawnFn;
  killTree?: (pid: number | undefined) => void;
  isPidAlive?: (pid: number) => boolean;
  now?: () => number;
  /** false = no background intervals (tests drive kick()/reap() by hand). */
  timers?: boolean;
  adoptPollMs?: number;
  /**
   * Called once when a run has ended and its request's verdict is final. The
   * backend saves image-driven models to the reference library here — after
   * the run has sent everything it was going to (its push, the part's name).
   */
  onFinished?: (req: McpRequest, status: "done" | "error") => void;
  /** Where the team's modelling standard lies, when one has been loaded in the app (else null). */
  getStandardsPath?: () => string | null;
};

export type WorkerStatus = {
  /** true = actively claiming requests right now. */
  enabled: boolean;
  /** Why not, when enabled is false. */
  reason?: string;
  bin: string | null;
  binSource: string;
  auth: AuthState;
  /** Model the worker runs Claude Code with; undefined = the CLI's own default. */
  model?: string;
  permissionMode: PermissionMode;
  /** false = the model on screen at `done` is final; later pushes from that run are refused. */
  refineAfterDone: boolean;
  busy: boolean;
  current?: {
    id: string; prompt: string; startedAt: number; pid?: number; adopted?: boolean;
    /**
     * The request already has its verdict — the model is on screen and only
     * reference-file writes remain. The app stops reporting activity at this
     * point: persisting is a backend chore, and showing it left a finished
     * model captioned "ARC is saving this model…" long after it was done.
     */
    delivered?: boolean;
    /** Latest step from Claude's event stream — what the pill and badge show. */
    activity?: WorkerActivity;
    lastText?: string;
  };
  pending: number;
  completed: number;
  failed: number;
  lastError?: string;
  lastFinishedAt?: number;
  lastRun?: { id: string; status: "done" | "error"; numTurns?: number; durationMs?: number };
};

type Current = {
  req: McpRequest;
  child?: ChildProcess;
  startedAt: number;
  pushCountAtStart: number;
  timer?: NodeJS.Timeout;
  /** When the timer fires, and what it does — kept so the limit can be moved out (extendRun). */
  deadline?: number;
  onTimeout?: () => void;
  timedOut: boolean;
  adopted?: boolean;
  tracker?: ClaudeStreamTracker;
  /**
   * The API engine's live step. The CLI path reads this off its stream-json
   * events via ClaudeStreamTracker; the API agent has no such stream, so it
   * reports each tool call here instead. Without it an AI run shows "creating…"
   * for its whole duration and never reaches "almost done".
   */
  apiActivity?: WorkerActivity;
  /** When we first asked this run to stop; set once, so we neither re-log nor re-kill. */
  ending?: number;
};

function defaultSpawn(bin: string, args: string[], opts: SpawnOpts): ChildProcess {
  return nodeSpawn(bin, args, { cwd: opts.cwd, env: opts.env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
}

/**
 * Windows has no process groups, so killing the CLI and everything it spawned
 * means shelling out to taskkill — and taskkill can simply FAIL (access denied,
 * or the pid already reaped). That failure used to be swallowed whole, which is
 * how a superseded run kept the worker slot for ten minutes with nothing in the
 * log to say why. Report it, and try a direct kill as a second chance.
 */
function defaultKillTree(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform === "win32") {
    execFile("taskkill", ["/PID", String(pid), "/T", "/F"], (err) => {
      if (!err) return;
      // "not found" just means it had already exited — that is a success.
      const msg = String(err.message ?? err);
      if (/not found|no running instance/i.test(msg)) return;
      console.warn(`[worker] taskkill failed for pid ${pid}: ${msg.trim()} — trying a direct kill`);
      try { process.kill(pid); } catch (e) {
        console.warn(`[worker] direct kill of pid ${pid} also failed: ${(e as Error).message}`);
      }
    });
  } else {
    try { process.kill(pid, "SIGTERM"); } catch { /* already gone */ }
  }
}

function defaultIsPidAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; }
  catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
}

export class McpWorker {
  private readonly queue: McpQueue;
  private readonly cfg: WorkerConfig;
  private readonly log: (msg: string) => void;
  private readonly spawn: SpawnFn;
  private readonly killTree: (pid: number | undefined) => void;
  private readonly isPidAlive: (pid: number) => boolean;
  private readonly now: () => number;
  private readonly useTimers: boolean;
  private readonly adoptPollMs: number;
  private readonly getPushCount: () => number;
  private readonly onFinished?: WorkerDeps["onFinished"];
  private readonly getStandardsPath?: WorkerDeps["getStandardsPath"];

  private paused = false;
  private stopped = false;
  /** The run whose slot was cleared last, and when — see attributableRequestId(). */
  private lastCurrentId?: string;
  private lastCurrentAt = 0;
  private auth: AuthState = "unknown";
  private authDetail?: string;
  private preflightInFlight = false;
  private current?: Current;
  private completed = 0;
  private failed = 0;
  private lastError?: string;
  private lastFinishedAt?: number;
  private lastRun?: WorkerStatus["lastRun"];
  private kickTimer?: NodeJS.Timeout;
  private reapTimer?: NodeJS.Timeout;
  private preflightTimer?: NodeJS.Timeout;

  constructor(deps: WorkerDeps) {
    this.queue = deps.queue;
    this.cfg = deps.cfg;
    this.log = deps.log ?? ((m) => console.log(`[worker] ${m}`));
    this.spawn = deps.spawnImpl ?? defaultSpawn;
    this.killTree = deps.killTree ?? defaultKillTree;
    this.isPidAlive = deps.isPidAlive ?? defaultIsPidAlive;
    this.now = deps.now ?? Date.now;
    this.useTimers = deps.timers !== false;
    this.adoptPollMs = deps.adoptPollMs ?? 5000;
    this.getPushCount = deps.getPushCount;
    this.onFinished = deps.onFinished;
    this.getStandardsPath = deps.getStandardsPath;
  }

  /** Start supervising. `adoptable` = worker claims restored from disk whose child may still be running. */
  start(adoptable: McpRequest[] = []): void {
    for (const r of adoptable) {
      if (!this.current && r.childPid && this.isPidAlive(r.childPid)) this.adopt(r);
      else this.queue.requeue(r.id, "worker child lost across a backend restart", { interrupted: true });
    }
    if (!this.cfg.enabled) this.log("disabled via ARC_AUTO_WORKER=0 — browser prompts wait for a Claude Code session");
    // The API transport answers before the binary is considered at all: on a
    // host with no Claude Code, "disabled — no binary" would be flatly wrong,
    // since that is the very case this transport exists to serve.
    else if (this.cfg.engineTransport === "api") {
      this.log(this.cfg.apiKey
        ? `transport=api · model=${this.cfg.apiModel} · maxTurns=${this.cfg.maxTurns} · timeout=${Math.round(this.cfg.timeoutMs / 60_000)}min — no Claude Code binary needed`
        : "transport=api but ANTHROPIC_API_KEY is not set — the engine will refuse every job until it is");
    }
    else if (!this.cfg.claudeBin) this.log(`disabled — ${this.cfg.binSource}`);
    // The model is logged because it is the dominant term in how long a build
    // takes — wall time is per-turn latency x turns, and the CLI default was
    // measured at ~28 s/turn. Without it in the log there is no way to tell
    // which model a slow run actually used.
    else this.log(`bin=${this.cfg.claudeBin} (${this.cfg.binSource}) · model=${this.cfg.model ?? "CLI default"} · mode=${this.cfg.permissionMode} · maxTurns=${this.cfg.maxTurns} · timeout=${Math.round(this.cfg.timeoutMs / 60_000)}min`);
    // A deployment given ONLY an API key is the easiest way to end up with an
    // engine that refuses every job: the key is stripped from the child unless
    // passApiKey is set, so it falls back to a claude.ai login that a server
    // does not have. Say so at startup rather than leaving it to whoever
    // thinks to read /api/worker/status.
    if (this.cfg.enabled && this.cfg.claudeBin && !this.cfg.passApiKey
        && process.env.ANTHROPIC_API_KEY && !process.env.CLAUDE_CODE_OAUTH_TOKEN) {
      this.log("note: ANTHROPIC_API_KEY is set but ARC_WORKER_USE_API_KEY is not — the engine will NOT use that key "
        + "(it is removed from the child) and needs a claude.ai login or CLAUDE_CODE_OAUTH_TOKEN instead. "
        + "Set ARC_WORKER_USE_API_KEY=1 to run the engine on the key.");
    }
    if (this.useTimers) {
      this.kickTimer = setInterval(() => this.kick(), 2000);
      this.kickTimer.unref();
      this.reapTimer = setInterval(() => this.reap(), 60_000);
      this.reapTimer.unref();
    }
    void this.ensureAuth().then(() => this.kick());
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.kickTimer) clearInterval(this.kickTimer);
    if (this.reapTimer) clearInterval(this.reapTimer);
    if (this.preflightTimer) clearTimeout(this.preflightTimer);
    const cur = this.current;
    if (cur?.child?.pid) {
      this.log(`stopping — killing claude pid ${cur.child.pid} (#${cur.req.id})`);
      if (cur.timer) clearTimeout(cur.timer);
      this.killTree(cur.child.pid);
      this.queue.requeue(cur.req.id, "backend stopped mid-run", { interrupted: true });
      this.clearCurrent();
    }
  }

  setEnabled(on: boolean): void {
    this.paused = !on;
    if (on) this.kick();
  }

  /** Claim + launch the next pending request if idle and able. Safe to call any time. */
  kick(): void {
    if (this.stopped) return;
    // A run already told to stop is re-checked on EVERY tick, so its grace can
    // expire even with nothing queued behind it — a cancelled run with an empty
    // queue would otherwise hold the slot for ever.
    this.abandonIfUnresponsive();
    if (!this.preemptForNewRequest()) this.releaseFinishedSlot();
    if (this.current || !this.isActive()) return;
    // Newest wins even with nothing running: a backlog that built up while the
    // worker was starting (or between runs) must not be worked through one at a
    // time — only the last prompt the user typed is still wanted.
    if (this.cfg.preemptOnNewRequest) {
      for (const r of this.queue.supersedeOlderPending("Superseded by a newer request.")) {
        this.log(`#${r.id} dropped from the queue — a newer request replaced it`);
      }
    }
    const req = this.queue.claimNext("worker");
    if (req) this.launch(req);
  }

  /**
   * Newest prompt wins. A new request must never wait behind an older run: the
   * old one is ended immediately and its request is closed as superseded
   * (unless it already delivered a model, in which case that verdict stands
   * and only its follow-up work is cut short). Returns true if it acted.
   *
   * The child's exit handler clears the slot and calls kick() again, which is
   * what actually claims and launches the waiting request.
   */
  private preemptForNewRequest(): boolean {
    if (!this.cfg.preemptOnNewRequest) return false;
    const cur = this.current;
    if (!cur || cur.adopted) return false;
    if (this.queue.counts().pending === 0) return false;
    // The newest prompt is the only one that matters: anything ELSE still
    // queued is stale too, so it goes with the run being replaced rather than
    // being built one after another once the slot frees.
    for (const r of this.queue.supersedeOlderPending("Superseded by a newer request.")) {
      this.log(`#${r.id} dropped from the queue — a newer request replaced it`);
    }
    const req = this.queue.get(cur.req.id);
    const delivered = req?.status === "done" || req?.status === "error";
    if (req && !delivered) {
      this.queue.complete(req.id, "Superseded by a newer request.");
    }
    this.endCurrent(
      delivered
        ? "already finished — ending its follow-up work for the newer request"
        : "superseded by a newer request — ending it",
    );
    return true;
  }

  /**
   * Ask the current run to stop, once — and if it does not, stop waiting on it.
   *
   * Called from the 2 s kick loop, so it must be idempotent: the old code
   * re-logged and re-killed on every tick, which is what filled the console
   * with the same line ten times over while the queue stayed frozen.
   */
  private endCurrent(reason: string): void {
    const cur = this.current;
    if (!cur) return;
    if (cur.ending === undefined) {
      cur.ending = this.now();
      this.log(`#${cur.req.id} ${reason}`);
      if (cur.timer) clearTimeout(cur.timer);
      this.killTree(cur.child?.pid);
      return;
    }
    this.abandonIfUnresponsive();
  }

  /**
   * A run that was told to stop and did not. Let it go: the slot is what the
   * next request needs, its verdict is already recorded, and an orphan that
   * keeps running can at worst push a model the user did ask for.
   */
  private abandonIfUnresponsive(): void {
    const cur = this.current;
    if (!cur || cur.ending === undefined) return;
    if (this.now() - cur.ending < this.cfg.killGraceMs) return;
    this.log(
      `#${cur.req.id} did not exit ${Math.round((this.now() - cur.ending) / 1000)}s after being ended ` +
      `(pid ${cur.child?.pid ?? "?"}) — abandoning it so the queue can move`,
    );
    if (cur.timer) clearTimeout(cur.timer);
    this.clearCurrent();
  }

  /**
   * A child that has already called `mark_request_done` has delivered its model
   * — the user's chat bubble is closed and everything after that (persisting
   * the reference folder, and with refinement on, the enhancement pass) is
   * follow-up work. That work must never keep the next prompt waiting: it once
   * held the slot for 8 minutes while three new requests sat unclaimed.
   *
   * Refinement ON: nothing queued → let it finish properly. Something queued →
   * give it a short grace to wrap up its file writes, then end it and take the
   * next request.
   *
   * Refinement OFF (default): the model at `done` is final and the run can no
   * longer push (acceptsPush), so all it has left is file writes — it gets the
   * same grace for those and is then ended, queue or no queue. Otherwise a
   * finished run sits "busy" for its full timeout and the app shows a model
   * that is done as still being worked on.
   *
   * The child's exit handler leaves the already-recorded done/error verdict
   * untouched either way.
   */
  private releaseFinishedSlot(): void {
    const cur = this.current;
    if (!cur || cur.adopted) return;
    const req = this.queue.get(cur.req.id);
    if (!req || (req.status !== "done" && req.status !== "error")) return;
    const pending = this.queue.counts().pending;
    if (this.cfg.refineAfterDone && pending === 0) return;
    const waited = this.now() - (req.doneAt ?? this.now());
    if (waited < this.cfg.postDoneGraceMs) return;
    this.endCurrent(
      pending > 0
        ? `is already ${req.status} — ending its follow-up work so ${pending} waiting request${pending === 1 ? "" : "s"} can start`
        : `is already ${req.status} — refinement after done is off, ending the run now that its file writes have had ${Math.round(this.cfg.postDoneGraceMs / 1000)} s`,
    );
  }

  /**
   * Gate for POST /api/preview. With refinement off, a run that has already
   * marked its request done must not change the model on screen — the push
   * the user saw at `done` is the model they asked for. Pushes from anything
   * else (a run still building, a manual Claude Code session with the slot
   * free) are unaffected.
   */
  acceptsPush(): { ok: true } | { ok: false; reason: string } {
    if (this.cfg.refineAfterDone) return { ok: true };
    const cur = this.current;
    if (!cur) return { ok: true };
    const req = this.queue.get(cur.req.id);
    if (!req || (req.status !== "done" && req.status !== "error")) return { ok: true };
    return {
      ok: false,
      reason:
        `Request #${req.id} is already ${req.status} — the model on screen is final and refinement after done is off ` +
        "(ARC_REFINE_AFTER_DONE=0). Finish your file writes and exit; do not push again.",
    };
  }

  /**
   * Stop whatever is running, on purpose — the browser was refreshed, so the
   * page that asked for this model no longer exists. Goes through endCurrent,
   * so a child that ignores the kill is still abandoned after the grace rather
   * than holding the slot.
   */
  cancelCurrent(reason: string): void {
    if (!this.current) return;
    this.endCurrent(reason);
  }

  /**
   * Release the slot, remembering whose it was.
   *
   * A run that was cancelled (the browser refreshed) or abandoned (it ignored
   * the kill) can still be alive, and it goes on to push its model and report
   * its dimensions. The slot is already empty by then, so attributing those by
   * `current` alone loses them: observed on request #8, whose model was saved
   * as `drawing-8` with no target.json even though the run had reported
   * `name: "Four-lug flange plate"` with full dimensions.
   */
  private clearCurrent(): void {
    if (this.current) {
      this.lastCurrentId = this.current.req.id;
      this.lastCurrentAt = this.now();
    }
    this.current = undefined;
  }

  /**
   * The request a push or a target arriving right now belongs to: the running
   * one, or one whose slot was cleared within the post-done grace. Undefined
   * when nothing plausibly owns it (a manual Claude Code session pushing with
   * the worker idle) — the caller must not guess in that case.
   */
  attributableRequestId(): string | undefined {
    if (this.current) return this.current.req.id;
    if (this.lastCurrentId && this.now() - this.lastCurrentAt <= this.cfg.postDoneGraceMs) return this.lastCurrentId;
    return undefined;
  }

  /** Hand back stale external claims, then see if anything became runnable. */
  reap(): void {
    for (const r of this.queue.reapStale(this.cfg.claimTtlMs)) this.log(`#${r.id} stale external claim → ${r.status}`);
    this.kick();
  }

  /**
   * Which transport runs this request: the one the app asked for, else the
   * server's own setting.
   *
   * A request asking for "api" on a server with no key would stall forever, so
   * it falls back to the CLI and vice versa — a job is better run on the other
   * transport than not at all, and the run's own log says which one it used.
   */
  transportFor(req: McpRequest): "cli" | "api" {
    const want = req.transport ?? this.cfg.engineTransport;
    if (want === "api" && !this.cfg.apiKey) return "cli";
    if (want === "cli" && !this.cfg.claudeBin) return this.cfg.apiKey ? "api" : "cli";
    return want;
  }

  /** The API transport needs a key and nothing else: no binary, no login. */
  private apiRunnable(): boolean {
    return !!this.cfg.apiKey;
  }

  /** The CLI transport needs the binary AND a login the preflight accepted. */
  private cliRunnable(): boolean {
    return !!this.cfg.claudeBin && this.auth === "ok";
  }

  isActive(): boolean {
    if (!this.cfg.enabled || this.paused) return false;
    // Active if EITHER transport can run. A box with a key but a broken CLI
    // login still serves AI requests, and one with a login but no key still
    // serves ARC — reporting the whole engine dead because one half is
    // unavailable would strand jobs the other half could do.
    return this.apiRunnable() || this.cliRunnable();
  }

  inactiveReason(): string | undefined {
    if (!this.cfg.enabled) return "disabled (ARC_AUTO_WORKER=0)";
    if (this.paused) return "paused via POST /api/worker/enabled";
    if (this.apiRunnable() || this.cliRunnable()) return undefined;
    // Neither half can run. Say what each one is missing, since the fix
    // differs: the API side wants a key, the CLI side a binary or a login.
    if (!this.cfg.claudeBin) {
      return `no engine available — ${this.cfg.binSource}, and ANTHROPIC_API_KEY is not set for the API engine`;
    }
    if (this.auth === "not_logged_in") {
      // Three ways to authenticate, and on a server only the last two are
      // possible. The API-key route is the one that needs no subscription at
      // all: an ANTHROPIC_API_KEY takes precedence over any stored claude.ai
      // login, but it is stripped from the child unless passApiKey is set, so
      // the flag has to be named here or it looks like the key is ignored.
      return "Claude Code is not logged in — authenticate it one of three ways, then this worker starts by itself: " +
        "run `claude` once in a terminal and use /login; " +
        "or put CLAUDE_CODE_OAUTH_TOKEN from `claude setup-token` in backend/.env; " +
        "or set ANTHROPIC_API_KEY *and* ARC_WORKER_USE_API_KEY=1 to run the engine on that key";
    }
    if (this.auth === "error") return `Claude Code login check failed: ${this.authDetail ?? "unknown error"}`;
    if (this.auth === "unknown") return "checking Claude Code login…";
    return undefined;
  }

  status(): WorkerStatus {
    const cur = this.current;
    return {
      enabled: this.isActive(),
      reason: this.inactiveReason(),
      bin: this.cfg.claudeBin,
      binSource: this.cfg.binSource,
      auth: this.auth,
      model: this.cfg.model,
      permissionMode: this.cfg.permissionMode,
      refineAfterDone: this.cfg.refineAfterDone,
      busy: !!cur,
      current: cur
        ? {
            id: cur.req.id, prompt: cur.req.prompt.slice(0, 120), startedAt: cur.startedAt,
            pid: cur.child?.pid ?? cur.req.childPid, adopted: cur.adopted,
            delivered: (() => {
              const r = this.queue.get(cur.req.id);
              return r?.status === "done" || r?.status === "error";
            })(),
            // Whichever engine is running: the CLI fills tracker.activity, the
            // API agent fills apiActivity. The app reads one field either way.
            activity: cur.tracker?.activity ?? cur.apiActivity, lastText: cur.tracker?.lastText,
          }
        : undefined,
      pending: this.queue.counts().pending,
      completed: this.completed,
      failed: this.failed,
      lastError: this.lastError,
      lastFinishedAt: this.lastFinishedAt,
      lastRun: this.lastRun,
    };
  }

  /** Live step for a request the worker is running right now (null otherwise). */
  activityFor(id: string): WorkerActivity | null {
    const cur = this.current;
    if (!cur || cur.req.id !== id) return null;
    return cur.tracker?.activity ?? cur.apiActivity ?? null;
  }

  // ── internals ──────────────────────────────────────────────────────────────

  /**
   * The standing instructions, as a path when the file is readable.
   *
   * Returning the path rather than the text keeps it off the command line; see
   * buildClaudeArgs. Falls back to inline text only when the file is missing,
   * where the fallback is a few hundred characters and cannot overflow argv.
   */
  private systemPromptArgs(): { text: string; file?: string } {
    const file = path.resolve(this.cfg.promptFile);
    try {
      fs.accessSync(file, fs.constants.R_OK);
      return { text: "", file };
    } catch {
      return { text: FALLBACK_SYSTEM_PROMPT };
    }
  }

  private async ensureAuth(): Promise<void> {
    // The preflight runs the CLI to see whether it is logged in. On the API
    // transport there is no CLI to ask and nothing to log into, so skip it —
    // leaving it in would spawn a binary that may not exist and park the
    // worker at auth="error" with a reason about a login it does not need.
    if (this.cfg.engineTransport === "api") { this.auth = "ok"; return; }
    if (this.auth === "ok" || !this.cfg.enabled || !this.cfg.claudeBin || this.stopped) return;
    if (!this.cfg.preflight) { this.auth = "ok"; return; }
    if (this.preflightInFlight) return;
    this.preflightInFlight = true;
    try {
      const r = await this.runPreflight();
      this.auth = r.auth;
      this.authDetail = r.detail;
      if (r.auth === "ok") this.log("login check passed — auto worker active");
      else { this.log(`login check failed (${r.auth}): ${r.detail} — re-checking every 60 s`); this.schedulePreflight(); }
    } finally {
      this.preflightInFlight = false;
    }
  }

  private schedulePreflight(): void {
    if (!this.useTimers || this.stopped || this.preflightTimer) return;
    this.preflightTimer = setTimeout(() => {
      this.preflightTimer = undefined;
      void this.ensureAuth().then(() => this.kick());
    }, 60_000);
    this.preflightTimer.unref();
  }

  /** One cheap turn with no MCP servers, just to learn whether the CLI is logged in. */
  private runPreflight(): Promise<{ auth: AuthState; detail?: string }> {
    return new Promise((resolve) => {
      const args = ["-p", "--output-format", "json", "--max-turns", "1", "--effort", "low", "--strict-mcp-config", "--permission-mode", "plan"];
      let child: ChildProcess;
      try {
        child = this.spawn(this.cfg.claudeBin!, args, { cwd: this.cfg.repoRoot, env: buildChildEnv(process.env, this.cfg) });
      } catch (e) {
        return resolve({ auth: "error", detail: `could not start Claude Code: ${(e as Error).message}` });
      }
      let out = "", err = "", settled = false;
      const settle = (v: { auth: AuthState; detail?: string }) => { if (!settled) { settled = true; clearTimeout(t); resolve(v); } };
      const t = setTimeout(() => { this.killTree(child.pid); settle({ auth: "error", detail: "login check timed out after 90 s" }); }, 90_000);
      t.unref();
      child.stdout?.on("data", (d) => { out += String(d); });
      child.stderr?.on("data", (d) => { err += String(d); });
      child.on("error", (e) => settle({ auth: "error", detail: e.message }));
      child.on("exit", (code) => {
        const parsed = parseClaudeJson(out);
        if (parsed && !parsed.is_error) return settle({ auth: "ok" });
        const msg = (parsed?.result || err.trim().slice(-300) || `exit code ${code}`).trim();
        settle({ auth: /not logged in/i.test(msg) ? "not_logged_in" : "error", detail: msg.slice(0, 300) });
      });
      try { child.stdin?.end("Reply with exactly: OK"); } catch { /* exit handler reports */ }
    });
  }

  private launch(req: McpRequest): void {
    const startedAt = this.now();
    const state: Current = { req, startedAt, pushCountAtStart: this.getPushCount(), timedOut: false };
    this.current = state;
    // Work the prompt out BEFORE the CLI starts. In --print mode it waits only 3 s for
    // its prompt and then quits with "no stdin data received in 3s … Input must be
    // provided either through stdin or as a prompt argument" — and the library lookup
    // reads every reference folder from disk, synchronously, which on a busy machine
    // or a large library takes longer than that. The request then failed in the chat
    // with that message although nothing was wrong with it.
    // (a drawing check has its model already: nothing is looked up in the library for it)
    const briefing = req.kind === "drawing-check" ? null : this.libraryBriefing(req);
    let standardsPath: string | null = null;
    try { standardsPath = this.getStandardsPath?.() ?? null; } catch { standardsPath = null; }
    const prompt = composeRequestPrompt(req, briefing, { refineAfterDone: this.cfg.refineAfterDone, standardsPath });

    // Same request, same prompt, same bookkeeping — only the thing that runs it
    // differs. Everything after this point in the CLI path (push gate,
    // attribution, timeout, finish) has a counterpart in launchApi.
    //
    // The request's own transport wins: that is the app's AI / ARC switch,
    // chosen per message. Without one, the server's setting applies.
    if (this.transportFor(req) === "api") {
      void this.launchApi(req, state, prompt, briefing);
      return;
    }

    let child: ChildProcess;
    try {
      const sp = this.systemPromptArgs();
      child = this.spawn(this.cfg.claudeBin!, buildClaudeArgs(req, this.cfg, sp.text, sp.file), {
        cwd: this.cfg.repoRoot,
        env: buildChildEnv(process.env, this.cfg),
      });
    } catch (e) {
      this.clearCurrent();
      this.finish(req, { kind: "error", error: `could not start Claude Code: ${(e as Error).message}` }, { exitCode: null });
      return;
    }
    // The prompt goes in first, ahead of any bookkeeping.
    try { child.stdin?.end(prompt); }
    catch (e) { this.log(`#${req.id} could not write prompt to stdin: ${(e as Error).message}`); }
    state.child = child;
    if (child.pid) this.queue.setChildPid(req.id, child.pid);
    this.log(`#${req.id} → claude pid ${child.pid ?? "?"} (effort=${req.effort}${req.imagePath ? ", +image" : ""}): ${req.prompt.slice(0, 70)}`);
    if (briefing) this.log(`#${req.id} ${briefing.split("\n")[0]}`);

    const tracker = new ClaudeStreamTracker(this.now);
    state.tracker = tracker;
    let stderr = "", settled = false;
    child.stdout?.on("data", (d) => tracker.feed(String(d)));
    child.stderr?.on("data", (d) => { stderr += String(d); if (stderr.length > 8000) stderr = stderr.slice(-4000); });
    state.onTimeout = () => {
      state.timedOut = true;
      this.log(`#${req.id} exceeded its time limit (${Math.round(((state.deadline ?? 0) - startedAt) / 60_000)} min) — killing pid ${child.pid}`);
      this.killTree(child.pid);
    };
    state.deadline = startedAt + this.cfg.timeoutMs;
    state.timer = setTimeout(state.onTimeout, this.cfg.timeoutMs);
    state.timer.unref();

    const settle = (code: number | null) => {
      if (settled) return;
      settled = true;
      if (state.timer) clearTimeout(state.timer);
      tracker.end();
      const parsed = tracker.result;
      const outcome = decideOutcome({
        exitCode: code,
        timedOut: state.timedOut,
        parsed,
        // (a drawing check that found nothing to correct pushes nothing: its written report is the result)
        pushed: this.getPushCount() > state.pushCountAtStart || this.reported(req),
        stderrTail: stderr.trim().slice(-300),
        timeoutMs: this.cfg.timeoutMs,
      });
      if (this.current === state) this.clearCurrent();
      this.finish(req, outcome, {
        exitCode: code,
        numTurns: parsed?.num_turns,
        durationMs: parsed?.duration_ms ?? this.now() - startedAt,
        sessionId: parsed?.session_id,
        summary: outcome.summary,
        toolCalls: tracker.toolCalls,
      });
      this.kick();
    };
    child.on("error", (e) => { stderr += `\n${e.message}`; settle(null); });
    child.on("exit", (code) => settle(code));
  }

  /**
   * Run a job through the Claude API instead of the CLI.
   *
   * Deliberately mirrors launch()'s bookkeeping rather than sharing it: the two
   * have genuinely different failure modes (an exit code and a stderr tail
   * versus a thrown API error), and decideOutcome() is written around a child
   * process. What they DO share is what matters — the same prompt, the same
   * `pushed` test, the same finish() call, so a run is indistinguishable in the
   * app whichever transport produced it.
   */
  private async launchApi(
    req: McpRequest,
    state: Current,
    prompt: string,
    briefing: string | null,
  ): Promise<void> {
    const startedAt = state.startedAt;
    if (!this.cfg.apiKey) {
      this.clearCurrent();
      this.finish(req, { kind: "error", error: "the API engine has no ANTHROPIC_API_KEY" }, { exitCode: null });
      return;
    }

    const abort = new AbortController();
    state.onTimeout = () => {
      state.timedOut = true;
      this.log(`#${req.id} exceeded its time limit (${Math.round(this.cfg.timeoutMs / 60_000)} min) — stopping the API run`);
      abort.abort();
    };
    state.deadline = startedAt + this.cfg.timeoutMs;
    state.timer = setTimeout(state.onTimeout, this.cfg.timeoutMs);
    state.timer.unref();

    const asked = req.transport ?? "(server default)";
    this.log(`#${req.id} → API engine [${this.cfg.apiModel}, asked=${asked}] (effort=${req.effort}${req.imagePath ? ", +image" : ""}): ${req.prompt.slice(0, 70)}`);
    if (briefing) this.log(`#${req.id} ${briefing.split("\n")[0]}`);

    const sp = this.systemPromptArgs();
    let systemPrompt = sp.text;
    if (sp.file) {
      try { systemPrompt = fs.readFileSync(sp.file, "utf8"); }
      catch { systemPrompt = FALLBACK_SYSTEM_PROMPT; }
    }

    let outcome: Awaited<ReturnType<typeof runArcApiAgent>>;
    try {
      outcome = await runArcApiAgent({
        req,
        systemPrompt,
        userPrompt: prompt,
        backendUrl: this.cfg.backendUrl,
        apiKey: this.cfg.apiKey,
        model: this.cfg.apiModel,
        repoRoot: this.cfg.repoRoot,
        maxTurns: this.cfg.maxTurns,
        signal: abort.signal,
        log: (m: string) => this.log(m),
        onActivity: (a: { tool: string; step: string; toolCalls: number }) => {
          // Same field the CLI path fills, so the app needs no second code path.
          state.apiActivity = { step: a.step, tool: a.tool, at: this.now(), toolCalls: a.toolCalls };
          this.log(`#${req.id} ${a.step}`);
        },
      });
    } catch (e) {
      outcome = { kind: "error", error: (e as Error).message, turns: 0, toolCalls: 0 };
    }

    if (state.timer) clearTimeout(state.timer);

    // Same test the CLI path uses: a run counts as successful when the model
    // actually reached the viewer (or, for a drawing check, wrote its report).
    const pushed = this.getPushCount() > state.pushCountAtStart || this.reported(req);
    let verdict: Outcome;
    if (state.timedOut) {
      verdict = { kind: "error", error: `the run exceeded its ${Math.round(this.cfg.timeoutMs / 60_000)} minute limit` };
    } else if (outcome.kind === "error") {
      verdict = { kind: "error", error: outcome.error };
    } else if (!pushed) {
      verdict = { kind: "error", error: "the run finished without pushing a model" };
    } else {
      verdict = { kind: "done", summary: outcome.summary };
    }

    if (this.current === state) this.clearCurrent();
    this.finish(req, verdict, {
      exitCode: outcome.kind === "done" ? 0 : 1,
      numTurns: outcome.turns,
      durationMs: this.now() - startedAt,
      summary: verdict.kind === "done" ? verdict.summary : undefined,
      toolCalls: outcome.toolCalls,
    });
    this.kick();
  }

  /**
   * Resolve the reference library for this prompt. A failure here must never
   * stop a build — the worker falls back to the run discovering the folder
   * itself, exactly as it did before.
   */
  private libraryBriefing(req: McpRequest): string | null {
    try {
      return briefLibrary({
        prompt: req.prompt,
        hasImage: !!req.imagePath,
        imagePaths: req.imagePaths?.length
          ? req.imagePaths
          : (req.imagePath ? [req.imagePath] : []),
        referencesDir: this.cfg.referencesDir,
        repoRoot: this.cfg.repoRoot,
      });
    } catch (e) {
      this.log(`#${req.id} library check failed (${(e as Error).message}) — the run will look it up itself`);
      return null;
    }
  }

  /** Watch an orphaned child from before a restart instead of building the same prompt twice. */
  private adopt(req: McpRequest): void {
    const pid = req.childPid!;
    const state: Current = { req, startedAt: req.claimedAt ?? this.now(), pushCountAtStart: this.getPushCount(), timedOut: false, adopted: true };
    this.current = state;
    this.log(`#${req.id} adopting claude pid ${pid} that survived the restart`);
    const deadline = state.startedAt + this.cfg.timeoutMs;
    const poll = setInterval(() => {
      const alive = this.isPidAlive(pid);
      if (alive && this.now() < deadline && !this.stopped) return;
      clearInterval(poll);
      if (alive) { state.timedOut = true; this.killTree(pid); }
      if (this.current === state) this.clearCurrent();
      // No stdout to read — judge by what reached the backend: a push since we
      // started watching, or Claude's own mark_request_done (respected in finish()).
      const outcome = decideOutcome({
        exitCode: 0,
        timedOut: state.timedOut,
        parsed: null,
        pushed: this.getPushCount() > state.pushCountAtStart || this.reported(req),
        stderrTail: "",
        timeoutMs: this.cfg.timeoutMs,
      });
      this.finish(req, outcome, { summary: "adopted after a backend restart", durationMs: this.now() - state.startedAt });
      this.kick();
    }, this.adoptPollMs);
    poll.unref();
  }

  /**
   * A run that waits for the user's answer is not working: its time limit moves out by the
   * wait — never past twice the configured limit. False when that run is not the one running.
   */
  extendRun(id: string, ms: number): boolean {
    const s = this.current;
    if (!s || s.req.id !== id || !s.timer || !s.onTimeout || s.deadline === undefined) return false;
    const deadline = Math.min(s.startedAt + 2 * this.cfg.timeoutMs, s.deadline + ms);
    if (deadline <= s.deadline) return false;
    clearTimeout(s.timer);
    s.deadline = deadline;
    s.timer = setTimeout(s.onTimeout, Math.max(1000, deadline - this.now()));
    s.timer.unref();
    this.log(`#${id} is waiting for the user's answer — its time limit moved out by ${Math.round(ms / 60_000)} min`);
    return true;
  }

  /** Has a drawing check written its report? */
  private reported(req: McpRequest): boolean {
    if (req.kind !== "drawing-check" || !req.checkPath) return false;
    try { return fs.statSync(req.checkPath).size > 2; } catch { return false; }
  }

  private finish(req: McpRequest, outcome: Outcome, run: McpRunInfo): void {
    this.queue.attachRun(req.id, run);
    if (outcome.kind === "requeue_auth") {
      this.auth = "not_logged_in";
      this.authDetail = outcome.error;
      this.queue.requeue(req.id, "worker not logged in", { interrupted: true });
      this.log(`#${req.id} handed back — ${outcome.error}`);
      this.schedulePreflight();
      return;
    }
    const before = this.queue.get(req.id);
    // If Claude already called mark_request_done (done or error), respect its verdict.
    if (!before || (before.status !== "done" && before.status !== "error")) {
      this.queue.complete(req.id, outcome.kind === "error" ? outcome.error : undefined);
    }
    const final = this.queue.get(req.id);
    const status: "done" | "error" = final?.status === "done" ? "done" : "error";
    if (status === "done") this.completed++;
    else { this.failed++; this.lastError = final?.error ?? outcome.error; }
    this.lastFinishedAt = this.now();
    this.lastRun = { id: req.id, status, numTurns: run.numTurns, durationMs: run.durationMs };
    this.log(`#${req.id} ${status}${final?.error ? ` — ${final.error}` : ""} (${Math.round((run.durationMs ?? 0) / 1000)}s, ${run.numTurns ?? "?"} turns)`);
    if (final) {
      try { this.onFinished?.(final, status); }
      catch (e) { this.log(`#${req.id} onFinished hook failed: ${(e as Error).message}`); }
    }
  }

}

export function createMcpWorker(deps: WorkerDeps): McpWorker {
  return new McpWorker(deps);
}
