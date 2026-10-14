// BNC ARC - Flow Charts (A4 landscape, one chart a page). Data only: lib.mjs draws it.
import { C, CHART_CSS, chart } from "./lib.mjs";

const W = 1030;
const q = "&quot;";

/* ───────────────────────────── legend (cover) ───────────────────────────── */
const legend = chart({
  w: 600, h: 206,
  nodes: [
    { id: "l1", t: "term", x: 70, y: 26, w: 124, h: 30, label: "Start / end" },
    { id: "l2", t: "proc", x: 220, y: 26, w: 130, h: 36, label: "Step" },
    { id: "l3", t: "dec", x: 375, y: 30, w: 136, h: 58, label: "Decision or check" },
    { id: "l4", t: "io", x: 525, y: 26, w: 130, h: 36, label: "Input / output" },
    { id: "l5", t: "doc", x: 70, y: 104, w: 124, h: 46, label: "Document / file" },
    { id: "l6", t: "db", x: 220, y: 104, w: 112, h: 54, label: "Stored data" },
    { id: "l7", t: "sub", x: 375, y: 102, w: 136, h: 38, label: "Sub-process", sub: "has its own chart" },
    { id: "l8", t: "proc", tone: "tint", x: 525, y: 102, w: 130, h: 38, label: "Engine / kernel step", sub: "done automatically" },
    { id: "l9", t: "proc", tone: "stop", x: 70, y: 178, w: 124, h: 32, label: "Stop / refused" },
    { id: "l10", t: "proc", tone: "paper", x: 220, y: 178, w: 130, h: 32, label: "Done by the user" },
    { id: "l11", t: "proc", x: 375, y: 178, w: 136, h: 32, label: "Numbered step", badge: "4a" },
  ],
  edges: [
    { pts: [[456, 170], [592, 170]], label: "normal flow", lt: 0.5 },
    { pts: [[456, 192], [592, 192]], label: "failure · go back · fix", lt: 0.5, dash: true },
  ],
});

/* ───────────────────────────── 1 · system overview ───────────────────────────── */
const c1 = chart({
  w: W, h: 624,
  groups: [
    { x: 172, y: 96, w: 318, h: 282, label: "Frontend · React + Vite · localhost:5174", tone: "tint" },
    { x: 600, y: 96, w: 420, h: 300, label: "Backend · Node + Express · localhost:4001 · 46 HTTP routes", labelPos: "b" },
  ],
  nodes: [
    { id: "user", t: "proc", tone: "paper", x: 80, y: 218, w: 132, h: 104, label: "User", sub: "in the browser<br>prompt · 2D drawing<br>(image / PDF) · STEP<br>parameter edits" },
    { id: "fe1", t: "proc", x: 251, y: 150, w: 142, h: 44, label: "Chat panel", sub: "engine AI / ARC · effort" },
    { id: "fe2", t: "proc", x: 405, y: 150, w: 142, h: 44, label: "3D viewer", sub: "Three.js · select · measure" },
    { id: "fe3", t: "proc", x: 251, y: 204, w: 142, h: 44, label: "Tree · Code · Params", sub: "script and sliders" },
    { id: "fe4", t: "proc", x: 405, y: 204, w: 142, h: 44, label: "Report · Dimensions", sub: "drawing against model" },
    { id: "fe5", t: "proc", x: 251, y: 258, w: 142, h: 44, label: "Export · Parametric", sub: "Import STEP · menus" },
    { id: "fe6", t: "proc", x: 405, y: 258, w: 142, h: 44, label: "DFM · Converter", sub: "Training · Image Generate" },
    { id: "fek", t: "proc", tone: "tint", x: 328, y: 330, w: 296, h: 54, label: "Geometry kernel — OpenCascade (WebAssembly)", sub: "in a Web Worker: script → solid → mesh, topology, measurements" },

    { id: "ext1", t: "proc", tone: "soft", x: 705, y: 44, w: 190, h: 50, label: "Cloud LLM providers", sub: "Anthropic · OpenAI · Groq · Kimi · Zhipu · Cloudflare · Ollama" },
    { id: "ext2", t: "proc", tone: "soft", x: 910, y: 44, w: 190, h: 50, label: "BNC CAD kernel (FreeCAD-based)", sub: "arc_parametric.py · Part Design feature tree" },
    { id: "be1", t: "proc", x: 705, y: 148, w: 190, h: 50, label: "AI engine — provider layer", sub: "9 back-ends · DSL spec · validator" },
    { id: "be2", t: "proc", x: 910, y: 148, w: 190, h: 50, label: "Parametric export · STEP import", sub: "standards · script check" },
    { id: "be3", t: "proc", x: 705, y: 212, w: 190, h: 50, label: "Request queue", sub: "pending → claimed → done / error" },
    { id: "be4", t: "proc", x: 910, y: 212, w: 190, h: 50, label: "Live preview hub (SSE)", sub: "model · report · target → every tab" },
    { id: "be5", t: "proc", x: 705, y: 276, w: 190, h: 50, label: "ARC auto worker", sub: "claims · composes the task · runs the engine" },
    { id: "be6", t: "proc", x: 910, y: 276, w: 190, h: 50, label: "Push gate · dimension report", sub: "refuses a push with a callout missing" },
    { id: "be7", t: "proc", x: 705, y: 340, w: 190, h: 50, label: "Library services", sub: "folder match · drawing match · auto-save" },
    { id: "be8", t: "proc", x: 910, y: 340, w: 190, h: 50, label: "Question / answer hold", sub: "the engine's one question to the user" },

    { id: "tools", t: "proc", tone: "soft", x: 250, y: 500, w: 240, h: 64, label: "Build and check tools (command line)", sub: "build-cli · sharp-cli · render-cli · ask-cli<br>on the same OpenCascade kernel, in Node" },
    { id: "eng", t: "proc", tone: "green", x: 540, y: 500, w: 230, h: 64, label: "ARC engine — Claude Code CLI, headless", sub: "reads the drawing · writes the script<br>checks it · pushes it once" },
    { id: "mcp", t: "proc", tone: "tint", x: 830, y: 500, w: 200, h: 64, label: "MCP server (stdio)", sub: "7 tools: DSL reference · validate<br>preview · export · claim · done" },
    { id: "lib", t: "db", x: 972, y: 586, w: 100, h: 62, label: "Reference library", sub: "104 stored models" },
  ],
  edges: [
    { pts: [[146, 206], [172, 206]], both: true },
    { pts: [[490, 148], [600, 148]], label: "POST /api/generate" },
    { pts: [[490, 212], [600, 212]], label: "POST /api/mcp-request" },
    { pts: [[600, 276], [490, 276]], label: "SSE: model · report" },
    { pts: [[490, 340], [600, 340]], both: true, label: "status · answers" },
    { from: "be1", to: "ext1", fs: "t", ts: "b", label: "HTTPS" },
    { from: "be2", to: "ext2", fs: "t", ts: "b", label: "runs" },
    { pts: [[625, 396], [625, 468]], label: "spawns · task on stdin", lt: 0.5 },
    { from: "eng", to: "mcp", fs: "r", ts: "l", label: "MCP tools" },
    { from: "eng", to: "tools", fs: "l", ts: "r", label: "runs" },
    { pts: [[830, 468], [830, 396]], label: "HTTP: preview · target · done", lt: 0.34 },
    { pts: [[972, 396], [972, 555]], both: true, label: "reads · saves", lside: "l", lt: 0.2 },
  ],
  notes: [
    { x: 14, y: 566, w: 400, html: `<b>One kernel, three places.</b> The same OpenCascade code builds the model in the user's browser, in the engine's command-line checks and in the backend's script check — so what the engine measures is what the user sees.` },
    { x: 14, y: 20, w: 420, html: `<b>Two engines write to the same viewport.</b> With the chat set to <b>AI</b> the backend calls an LLM provider and returns a script. With the chat set to <b>ARC</b> the request is queued and built by Claude Code running headless on this machine — no API key.` },
  ],
});

/* ───────────────────────────── 2 · from request to delivered model ───────────────────────────── */
const c2 = chart({
  w: W, h: 632,
  nodes: [
    { id: "s", t: "term", x: 515, y: 20, w: 220, h: 30, label: "User opens BNC ARC" },
    { id: "in", t: "io", x: 515, y: 72, w: 400, h: 40, label: "Types a prompt · attaches a 2D drawing (image / PDF) · or imports a STEP" },
    { id: "d1", t: "dec", x: 515, y: 144, w: 200, h: 76, label: "What was given, and which engine?" },

    { id: "a1", t: "proc", x: 170, y: 222, w: 240, h: 46, label: "Import STEP", sub: "the solid is shown at once" },
    { id: "a2", t: "proc", tone: "tint", x: 170, y: 290, w: 240, h: 46, label: "Features read back into a script", sub: "BNC CAD kernel · POST /api/import/step-script" },
    { id: "a3", t: "proc", x: 170, y: 358, w: 240, h: 46, label: "Script checked in the app's kernel", sub: "used only if it rebuilds to the STEP's volume" },

    { id: "b1", t: "proc", x: 515, y: 222, w: 250, h: 46, label: "Request queued", sub: "POST /api/mcp-request · uploads saved" },
    { id: "b2", t: "sub", x: 515, y: 290, w: 250, h: 46, label: "ARC engine builds the model", sub: "charts 3, 4, 5 — read · model · check" },
    { id: "b3", t: "proc", x: 515, y: 358, w: 250, h: 46, label: "Pushed once, with its report", sub: "no callout missing · filed in the library" },

    { id: "c1", t: "proc", x: 860, y: 222, w: 240, h: 46, label: "POST /api/generate", sub: "provider chosen · reference grounding" },
    { id: "c2", t: "proc", x: 860, y: 290, w: 240, h: 46, label: "The LLM writes the script", sub: "DSL spec as system prompt · validated · retried" },
    { id: "c3", t: "proc", x: 860, y: 358, w: 240, h: 46, label: "Compiled and returned", sub: "the script goes back to the browser" },

    { id: "m1", t: "proc", tone: "tint", x: 515, y: 436, w: 330, h: 48, label: "The browser builds the script with the geometry kernel", sub: "executor → node tree → OpenCascade → mesh, topology, measurements" },
    { id: "m2", t: "io", x: 515, y: 500, w: 330, h: 40, label: "Model on screen · parameters as sliders · feature tree" },
    { id: "rep", t: "doc", x: 830, y: 500, w: 210, h: 50, label: "Report: drawing against model", sub: "on screen · PDF · CSV" },
    { id: "d2", t: "dec", x: 515, y: 576, w: 200, h: 74, label: "Does it match what was asked?" },
    { id: "fix", t: "proc", tone: "paper", x: 232, y: 576, w: 270, h: 52, label: "Correct it", sub: "edit PARAMS or the script · a follow-up prompt · Parametric ▸ Check against 2D drawing" },
    { id: "exp", t: "proc", x: 790, y: 576, w: 230, h: 52, label: "Export", sub: "STEP · STL · IGES · BREP · FCStd · Parametric (Part Design) · 2D drawing" },
    { id: "end", t: "term", x: 968, y: 576, w: 96, h: 30, label: "Delivered" },
  ],
  edges: [
    { from: "s", to: "in" }, { from: "in", to: "d1" },
    { from: "d1", to: "a1", fs: "l", ts: "t", label: "a STEP file" },
    { from: "d1", to: "b1", label: "ARC engine", lt: 0.5 },
    { from: "d1", to: "c1", fs: "r", ts: "t", label: "AI engine" },
    { from: "a1", to: "a2" }, { from: "a2", to: "a3" },
    { from: "b1", to: "b2" }, { from: "b2", to: "b3" },
    { from: "c1", to: "c2" }, { from: "c2", to: "c3" },
    { from: "a3", to: "m1", fs: "b", ts: "l", to_: -9 },
    { from: "b3", to: "m1" },
    { from: "c3", to: "m1", fs: "b", ts: "r" },
    { from: "m1", to: "m2" }, { from: "m2", to: "d2" },
    { from: "m2", to: "rep", fs: "r", ts: "l" },
    { from: "d2", to: "exp", fs: "r", ts: "l", label: "Yes" },
    { from: "exp", to: "end", fs: "r", ts: "l" },
    { from: "d2", to: "fix", fs: "l", ts: "r", label: "No" },
    { from: "fix", to: "m1", fs: "t", fo: -80, ts: "l", to_: 10, dash: true, label: "builds again", lt: 0.5 },
  ],
});

/* ───────────────────────────── 3 · ARC engine request lifecycle ───────────────────────────── */
const c3 = chart({
  w: W, h: 640,
  groups: [
    { x: 8, y: 6, w: 294, h: 630, label: "Browser", tone: "paper" },
    { x: 312, y: 6, w: 368, h: 630, label: "Backend" },
    { x: 690, y: 6, w: 332, h: 630, label: "ARC engine — Claude Code, headless", tone: "tint" },
  ],
  nodes: [
    { id: "B1", t: "term", x: 155, y: 50, w: 200, h: 30, label: "User sends a request" },
    { id: "B2", t: "io", x: 155, y: 104, w: 256, h: 42, label: "Prompt (+ drawing) · engine ARC · effort" },
    { id: "K1", t: "proc", x: 495, y: 104, w: 310, h: 48, label: "POST /api/mcp-request", sub: "uploads saved · PDF pages → images + text layer · status: pending" },
    { id: "K2", t: "dec", x: 425, y: 182, w: 164, h: 66, label: "A run already in flight?" },
    { id: "K2a", t: "proc", x: 603, y: 182, w: 134, h: 46, label: "Pre-empt", sub: "the older run is ended" },
    { id: "K3", t: "proc", x: 495, y: 258, w: 310, h: 48, label: "Worker claims it — status: claimed", sub: "library verdict: folder-name match (text) · drawing hash match (image)" },
    { id: "K4", t: "proc", x: 495, y: 328, w: 310, h: 48, label: "Task composed · engine started", sub: "standing instructions + the task on stdin · 150 turns · 30 min limit" },
    { id: "E1", t: "proc", tone: "green", x: 856, y: 328, w: 292, h: 48, label: "Claude Code runs the task", sub: "claim → read → model → build-cli gates (chart 4 or 5)" },
    { id: "E2", t: "proc", x: 856, y: 400, w: 292, h: 48, label: "Draft angle not stated? Asks ONE question", sub: "plastic or cast part only (ask-cli)" },
    { id: "K5", t: "proc", x: 495, y: 400, w: 310, h: 48, label: "Question held for the user", sub: "POST …/question · long-poll …/answer · gives up after 15 min" },
    { id: "B3", t: "proc", tone: "paper", x: 155, y: 400, w: 256, h: 48, label: "Chat shows it with answer buttons", sub: "the user picks or types the angle" },
    { id: "E3", t: "proc", tone: "tint", x: 856, y: 474, w: 292, h: 48, label: "preview_in_browser — the ONE push", sub: "only after every build gate has passed" },
    { id: "K6", t: "dec", x: 495, y: 474, w: 196, h: 66, label: "2D → 3D: report written, no callout missing?" },
    { id: "K7", t: "proc", x: 495, y: 548, w: 310, h: 44, label: "Sent to every open tab over SSE", sub: "tabs are counted — 0 means nobody saw it" },
    { id: "B4", t: "io", x: 155, y: 548, w: 256, h: 44, label: "Browser builds the model · Report ready" },
    { id: "E4", t: "proc", x: 856, y: 548, w: 292, h: 44, label: "POST /api/preview/target · mark_request_done", sub: "part name · size · mass · material" },
    { id: "K8", t: "proc", x: 495, y: 610, w: 310, h: 44, label: "Request done · the run ends", sub: "60 s grace · a drawing build is filed in the reference library" },
    { id: "B5", t: "term", x: 155, y: 610, w: 236, h: 30, label: "Chat: model created + report summary" },
  ],
  edges: [
    { from: "B1", to: "B2" },
    { from: "B2", to: "K1", fs: "r", ts: "l" },
    { from: "K1", to: "K2", fs: "b", fo: -70, ts: "t" },
    { from: "K2", to: "K2a", fs: "r", ts: "l", label: "Yes" },
    { from: "K2", to: "K3", fs: "b", ts: "t", to_: -70, label: "No" },
    { from: "K2a", to: "K3", fs: "b", ts: "t", to_: 108 },
    { from: "K3", to: "K4" },
    { from: "K4", to: "E1", fs: "r", ts: "l", label: "spawn" },
    { from: "E1", to: "E2" },
    { from: "E2", to: "K5", fs: "l", ts: "r", both: true, label: "ask / answer" },
    { from: "K5", to: "B3", fs: "l", ts: "r", both: true },
    { from: "E2", to: "E3" },
    { pts: [[710, 467], [577, 467]], label: "POST /api/preview", lt: 0.5 },
    { pts: [[577, 481], [710, 481]], dash: true, label: "409 refused — build it, push again", lt: 0.5, lside: "b" },
    { from: "K6", to: "K7", label: "Yes", lt: 0.5 },
    { from: "K7", to: "B4", fs: "l", ts: "r" },
    { from: "E3", to: "E4" },
    { from: "E4", to: "K8", fs: "b", ts: "r" },
    { from: "K8", to: "B5", fs: "l", ts: "r" },
  ],
  notes: [
    { x: 704, y: 34, w: 304, html: `<b>What the engine is.</b> Claude Code, started by the backend for one request and run without a screen. It uses this machine's Claude Code login — no API key. Its standing instructions are <code>backend/worker/ARC_WORKER_PROMPT.md</code>; its tools are the MCP server's seven tools, file reads and writes, and the command-line build tools.<br><br><b>One request at a time.</b> A new prompt ends the run in flight and is claimed at once.` },
    { x: 20, y: 150, w: 270, html: `<b>If a run fails</b> — it times out, exits without a push, or reports an error — the request becomes <b>error</b> and the chat says why. If Claude Code is not logged in, the request is handed back and the worker pauses.` },
  ],
});

/* ───────────────────────────── 4 · 2D drawing → 3D model ───────────────────────────── */
const BUS = 335;
const c4 = chart({
  w: W, h: 644,
  nodes: [
    { id: "s", t: "term", x: 175, y: 22, w: 270, h: 30, label: "Request claimed · a drawing is attached" },
    { id: "n1", t: "proc", badge: "1", x: 175, y: 76, w: 280, h: 44, label: "mark_request_claimed", sub: "the user sees the request was accepted" },
    { id: "d1a", t: "dec", badge: "1a", x: 175, y: 150, w: 200, h: 72, label: "Is this drawing already stored?" },
    { id: "n1a", t: "proc", x: 175, y: 226, w: 280, h: 44, label: "Read the stored model and start from it", sub: "steps 2–4 then check and improve THAT model" },
    { id: "n2", t: "proc", badge: "2", x: 175, y: 304, w: 280, h: 64, label: "Read every sheet and its text layer", sub: "every dimension in one pass: bracketed ones, angles, the title block · count grooves, ribs and holes in each view" },
    { id: "d2", t: "dec", badge: "2a", x: 175, y: 392, w: 200, h: 72, label: "A plastic or cast part?" },
    { id: "d3", t: "dec", x: 175, y: 486, w: 214, h: 76, label: "Draft angle in the prompt or on the sheet?" },
    { id: "n2b", t: "proc", tone: "paper", x: 175, y: 584, w: 280, h: 62, label: "Ask the user in the chat (ask-cli)", sub: "the answer is the angle · no answer in 15 min → 1° plastic, 2° casting, marked as assumed" },

    { id: "n3", t: "proc", badge: "3", x: 515, y: 80, w: 290, h: 64, label: "Write the script", sub: `one Param.number per callout · outlines with their radii · draft(shape, { angle, direction, neutral }) on outside AND hollow` },
    { id: "n3a", t: "proc", tone: "tint", badge: "3a", x: 515, y: 180, w: 290, h: 86, label: "No sharp edges — the minimum radius", sub: `each simple solid first · the hollow as ONE solid · features smaller than the radius after · one cut · one last pass:<br><code>fillet(part, RMIN, ${q}break${q})</code>` },
    { id: "n4", t: "proc", badge: "4", x: 515, y: 284, w: 290, h: 64, label: "ONE build-cli run with the drawing's numbers", sub: "<code>--expect=WxDxH --expect-holes=R3x8 --min-radius=0.5 --measure --volume</code>" },
    { id: "d4", t: "dec", x: 515, y: 388, w: 220, h: 84, label: "Did every gate pass?" },

    { id: "n4a", t: "proc", badge: "4a", x: 856, y: 76, w: 290, h: 62, label: "Write the dimension report", sub: "one row per callout: drawing · model · how it is known · where on the solid · status" },
    { id: "d5", t: "dec", x: 856, y: 164, w: 224, h: 78, label: "Is a callout still missing from the model?" },
    { id: "n5", t: "proc", tone: "tint", badge: "5", x: 856, y: 254, w: 290, h: 46, label: "preview_in_browser — the ONE push", sub: "the model and its report go to the backend" },
    { id: "d6", t: "dec", x: 856, y: 338, w: 224, h: 78, label: "Backend: report written and complete?" },
    { id: "n6", t: "proc", badge: "6", x: 856, y: 426, w: 290, h: 46, label: "POST /api/preview/target", sub: "part name · overall size · mass · material" },
    { id: "n7", t: "proc", badge: "7", x: 856, y: 496, w: 290, h: 44, label: "mark_request_done", sub: "the chat bubble closes — nothing is pushed after this" },
    { id: "n8", t: "proc", tone: "soft", x: 856, y: 562, w: 290, h: 46, label: "The backend files the build in the reference library", sub: "script · sheets · target.json · report.json · SKILL.md" },
    { id: "end", t: "term", x: 856, y: 622, w: 270, h: 30, label: "Model on screen · Report ready" },
  ],
  edges: [
    { from: "s", to: "n1" }, { from: "n1", to: "d1a" },
    { from: "d1a", to: "n1a", label: "Yes", lt: 0.5 },
    { from: "d1a", to: "n2", fs: "l", ts: "l", via: [[18, 150], [18, 304]], label: "No", lt: 0.5 },
    { from: "n1a", to: "n2" }, { from: "n2", to: "d2" },
    { from: "d2", to: "d3", label: "Yes", lt: 0.5 },
    { from: "d2", to: "n3", fs: "r", ts: "l", to_: -14, via: [[BUS, 392], [BUS, 66]], label: "No" },
    { from: "d3", to: "n3", fs: "r", ts: "l", to_: -14, via: [[BUS, 486], [BUS, 66]], label: "Yes" },
    { from: "d3", to: "n2b", label: "No", lt: 0.5 },
    { from: "n2b", to: "n3", fs: "r", ts: "l", to_: -14, via: [[BUS, 584], [BUS, 66]] },
    { from: "n3", to: "n3a" }, { from: "n3a", to: "n4" }, { from: "n4", to: "d4" },
    { from: "d4", to: "n3", fs: "l", ts: "l", to_: 14, via: [[353, 388], [353, 94]], dash: true, label: "No", lt: 0.5 },
    { from: "d4", to: "n4a", fs: "r", ts: "l", to_: -14, via: [[676, 388], [676, 62]], label: "Yes", lt: 0.5 },
    { from: "n4a", to: "d5" },
    { from: "d5", to: "n3", fs: "r", ts: "t", via: [[1020, 164], [1020, 24], [515, 24]], dash: true, label: "Yes — not finished: build it", lt: 0.5, lx: 770, ly: 24 },
    { from: "d5", to: "n5", label: "No", lt: 0.5 },
    { from: "n5", to: "d6" },
    { from: "d6", to: "n4a", fs: "l", ts: "l", to_: 14, via: [[696, 338], [696, 90]], dash: true, label: "No — 409", lt: 0.5, lx: 716, ly: 322 },
    { from: "d6", to: "n6", label: "Yes", lt: 0.5 },
    { from: "n6", to: "n7" }, { from: "n7", to: "n8" }, { from: "n8", to: "end" },
  ],
  notes: [
    { x: 372, y: 446, w: 290, html: `<b>The gates of step 4</b> — the run exits non-zero and names what is wrong:<br>
      · overall size within ±0.5 mm of the drawing<br>
      · every hole radius has the count the drawing gives<br>
      · no sharp edge left that has room for a round<br>
      · nothing EMPTY, FAILED or FLOATING · the right body count<br>
      · no <code>NOT AS WRITTEN</code> line (an edge the kernel could not round, a draft it could not tilt)<br>
      · every R of the sheet present as a radius in the script<br><br>
      <b>No time limit</b> on matching the drawing: accuracy beats speed.` },
  ],
});

/* ───────────────────────────── 5 · text prompt: ARC engine and AI engine ───────────────────────────── */
const c5 = chart({
  w: W, h: 652,
  groups: [
    { x: 6, y: 4, w: 604, h: 644, label: "ARC engine — a text prompt, no drawing", tone: "tint" },
    { x: 620, y: 4, w: 404, h: 644, label: "AI engine — the API path" },
  ],
  nodes: [
    { id: "s", t: "term", x: 300, y: 42, w: 230, h: 30, label: "Text prompt · engine ARC" },
    { id: "k1", t: "proc", x: 300, y: 96, w: 330, h: 46, label: "The backend decides the library verdict", sub: "the object named in the prompt against the folder names (the 80 % rule)" },
    { id: "d1", t: "dec", x: 300, y: 174, w: 200, h: 74, label: "A stored model of this object?" },
    { id: "d2", t: "dec", x: 196, y: 262, w: 176, h: 70, label: "Show it, or change it?" },

    { id: "a1", t: "proc", x: 106, y: 352, w: 184, h: 58, label: "Push the stored model as it is", sub: "its script or STEP parts, then target.json" },
    { id: "a2", t: "proc", x: 106, y: 430, w: 184, h: 44, label: "mark_request_done", sub: "under 60 seconds" },
    { id: "ae", t: "term", x: 106, y: 492, w: 110, h: 26, label: "Done" },

    { id: "b1", t: "proc", x: 304, y: 352, w: 184, h: 58, label: "Make the edit in the script", sub: "find the label or variable · never rename a label" },
    { id: "b2", t: "proc", x: 304, y: 426, w: 184, h: 40, label: "validate_cad the changed part" },
    { id: "b3", t: "proc", x: 304, y: 488, w: 184, h: 40, label: "Push once · mark_request_done" },
    { id: "b4", t: "proc", x: 304, y: 554, w: 184, h: 48, label: "Store it", sub: "overwrite the .dsl · SKILL.md revision entry" },
    { id: "be", t: "term", x: 304, y: 616, w: 110, h: 26, label: "Done" },

    { id: "c1", t: "proc", x: 506, y: 254, w: 190, h: 44, label: "Read the shape library", sub: "recipes proven in the kernel" },
    { id: "c2", t: "proc", x: 506, y: 314, w: 190, h: 44, label: "Research the real object", sub: "real dimensions, parts, assembly" },
    { id: "c3", t: "proc", x: 506, y: 370, w: 190, h: 36, label: "Plan: a parts table in mm" },
    { id: "c4", t: "proc", x: 506, y: 426, w: 190, h: 46, label: "Write the script · validate_cad", sub: "get_dsl_reference first" },
    { id: "c5", t: "proc", x: 506, y: 494, w: 190, h: 60, label: "Verify before the push", sub: "joints touch · size · real components · shape · no sharp edges" },
    { id: "c6", t: "proc", x: 506, y: 562, w: 190, h: 46, label: "Push once · target · done", sub: "then store the folder (60 s)" },
    { id: "ce", t: "term", x: 506, y: 620, w: 110, h: 26, label: "Done" },

    { id: "s2", t: "term", x: 822, y: 42, w: 250, h: 30, label: "Prompt · engine AI" },
    { id: "g1", t: "proc", x: 822, y: 96, w: 340, h: 46, label: "POST /api/generate", sub: "prompt · up to 7 images · provider, key and model from Settings" },
    { id: "g2", t: "proc", x: 822, y: 164, w: 340, h: 54, label: "Provider chosen", sub: "keyless (Local / Mock) never calls out · Cloud prefers a provider that can research and see images" },
    { id: "d3", t: "dec", x: 822, y: 248, w: 190, h: 70, label: "An image attached?" },
    { id: "g3", t: "proc", x: 730, y: 332, w: 180, h: 48, label: "Reference grounding", sub: "category match: keywords, then embeddings" },
    { id: "g4", t: "proc", x: 822, y: 412, w: 340, h: 54, label: "The script is produced", sub: "a verified template · a procedural generator · or LLM generation (research + part list + the DSL spec)" },
    { id: "d4", t: "dec", x: 822, y: 496, w: 200, h: 70, label: "Passes the DSL validator?" },
    { id: "g5", t: "proc", x: 822, y: 574, w: 340, h: 44, label: "Compiled and returned", sub: "DSL → kernel · CadQuery Python → subprocess with a repair loop" },
    { id: "g6", t: "term", x: 822, y: 628, w: 270, h: 28, label: "The browser builds and shows the model" },
  ],
  edges: [
    { from: "s", to: "k1" }, { from: "k1", to: "d1" },
    { from: "d1", to: "d2", fs: "l", ts: "t", label: "Yes", lx: 180, ly: 206 },
    { from: "d1", to: "c1", fs: "r", ts: "t", label: "No — a new object" },
    { from: "d2", to: "a1", fs: "l", ts: "t", to_: 2, label: "show", lx: 86, ly: 298 },
    { from: "d2", to: "b1", fs: "r", ts: "t", to_: -20, label: "change", lx: 310, ly: 298 },
    { from: "a1", to: "a2" }, { from: "a2", to: "ae" },
    { from: "b1", to: "b2" }, { from: "b2", to: "b3" }, { from: "b3", to: "b4" }, { from: "b4", to: "be" },
    { from: "c1", to: "c2" }, { from: "c2", to: "c3" }, { from: "c3", to: "c4" }, { from: "c4", to: "c5" }, { from: "c5", to: "c6" }, { from: "c6", to: "ce" },
    { from: "s2", to: "g1" }, { from: "g1", to: "g2" }, { from: "g2", to: "d3" },
    { from: "d3", to: "g3", fs: "l", ts: "t", label: "No", lside: "l" },
    { from: "d3", to: "g4", fs: "r", ts: "t", to_: 130, label: "Yes — the image is the specification", lside: "b", lx: 926, ly: 300 },
    { from: "g3", to: "g4", fs: "b", ts: "t", to_: -92 },
    { from: "g4", to: "d4" },
    { from: "d4", to: "g4", fs: "r", ts: "r", via: [[1008, 496], [1008, 412]], dash: true, label: "No — retry with the error (5 at most)", lx: 934, ly: 456 },
    { from: "d4", to: "g5", label: "Yes", lt: 0.5 },
    { from: "g5", to: "g6" },
  ],
  notes: [
    { x: 16, y: 560, w: 180, html: `<b>ONE push per request.</b> The model in that push is final: everything that would improve it happens before the push.` },
  ],
});

/* ───────────────────────────── 6 · the kernel build pipeline ───────────────────────────── */
const c6 = chart({
  w: W, h: 612,
  groups: [
    { x: 560, y: 14, w: 252, h: 356, label: "What the kernel can do" },
  ],
  nodes: [
    { id: "s", t: "io", x: 200, y: 32, w: 290, h: 42, label: "Model script (text)", sub: "from the engine, the code editor, or a parameter change" },
    { id: "p1", t: "proc", x: 200, y: 100, w: 290, h: 48, label: "Executor", sub: "runs the flat script · collects the Param.number sliders" },
    { id: "d1", t: "dec", x: 200, y: 178, w: 180, h: 68, label: "A script error?" },
    { id: "e1", t: "proc", tone: "stop", x: 450, y: 178, w: 176, h: 44, label: "Stops", sub: "the error and its line are shown" },
    { id: "p2", t: "proc", x: 200, y: 252, w: 290, h: 46, label: "Node tree", sub: "one node per operation — nothing is built yet" },
    { id: "p3", t: "proc", tone: "tint", x: 200, y: 322, w: 290, h: 50, label: "The evaluator walks the tree", sub: "each node becomes one kernel operation (OpenCascade B-Rep)" },
    { id: "d2", t: "dec", x: 200, y: 404, w: 204, h: 76, label: "After each union or cut: is the result sound?" },
    { id: "e2", t: "proc", tone: "stop", x: 450, y: 404, w: 176, h: 52, label: "The build fails", sub: "it names the operation and the reason" },
    { id: "p4", t: "proc", x: 200, y: 492, w: 290, h: 48, label: "The finished solid (B-Rep)", sub: "+ kernel notes: anything that was not built as written" },
    { id: "p5", t: "proc", tone: "tint", x: 200, y: 564, w: 290, h: 54, label: "Mesh + topology map", sub: "triangles for the screen · every face, edge and vertex named · sharp edges counted" },

    { id: "o1", t: "doc", x: 620, y: 492, w: 236, h: 54, label: "Exports written from the solid", sub: "STEP · STL · IGES · BREP · FCStd" },
    { id: "o2", t: "proc", x: 620, y: 564, w: 236, h: 54, label: "Model facts", sub: "radii · flat-face positions · tilted faces · volume · sharp edges" },
    { id: "v1", t: "proc", tone: "paper", x: 912, y: 428, w: 204, h: 44, label: "3D viewer", sub: "Three.js · select faces and edges" },
    { id: "v2", t: "proc", tone: "paper", x: 912, y: 496, w: 204, h: 44, label: "Report · Dimensions · DFM", sub: "the app's own measurements" },
    { id: "v3", t: "proc", tone: "paper", x: 912, y: 564, w: 204, h: 44, label: "build-cli gates and --measure", sub: "what the engine may call “measured”" },
  ],
  edges: [
    { from: "s", to: "p1" }, { from: "p1", to: "d1" },
    { from: "d1", to: "e1", fs: "r", ts: "l", label: "Yes" },
    { from: "d1", to: "p2", label: "No", lt: 0.5 },
    { from: "p2", to: "p3" }, { from: "p3", to: "d2" },
    { pts: [[345, 322], [560, 322]], dash: true, label: "calls", lt: 0.5 },
    { from: "d2", to: "e2", fs: "r", ts: "l", label: "No" },
    { from: "d2", to: "p4", label: "Yes", lt: 0.5 },
    { from: "p4", to: "p5" },
    { from: "p4", to: "o1", fs: "r", ts: "l" },
    { from: "p5", to: "o2", fs: "r", ts: "l" },
    { from: "o2", to: "v3", fs: "r", ts: "l" },
    { from: "o2", to: "v2", fs: "r", ts: "l", via: [[774, 564], [774, 496]] },
    { from: "o2", to: "v1", fs: "r", ts: "l", via: [[774, 564], [774, 428]] },
  ],
  notes: [
    { x: 572, y: 36, w: 230, html: `<b>Primitives</b> — box · cylinder (also a frustum) · sphere<br>
      <b>Sketch → solid</b> — extrude · revolve · loft · sweep · surface loft · helix<br>
      <b>Booleans</b> — union · subtract · intersect<br>
      <b>Edges</b> — fillet (all, in a region, mixed radii, ${q}break${q}) · chamfer · draft<br>
      <b>Features</b> — hole · counterbore · countersink · slot · arc slot · pocket · boss · rib · shell · offset · thread<br>
      <b>Patterns</b> — circular · linear · mirror<br>
      <b>Transforms</b> — translate · rotate X / Y / Z · scale<br>
      <b>Structure</b> — color(shape, hex, material label) · body · assembly · Param.number<br><br>
      <b>Built-in checks</b><br>
      · a boolean whose result is larger than its inputs, or empty, is refused<br>
      · a fillet, draft, shell or offset that could not be done as written leaves a note — never a silent fallback<br>
      · mesh facets are sized to the part; rounds do not explode the triangle count` },
    { x: 826, y: 22, w: 196, html: `<b>Where it runs</b><br>The same code — <code>frontend/src/cad/kernel/occt/ops.ts</code> — runs<br>· in the <b>browser</b>, in a Web Worker, for the viewport<br>· in <b>Node</b>, for <code>build-cli</code>, the backend's script check and the MCP server's <code>validate_cad</code>.<br><br><b>Kernel</b><br>OpenCascade, the B-Rep kernel under FreeCAD, compiled to WebAssembly (opencascade.js).<br><br><b>A parameter change</b> rebuilds only the steps that depend on that parameter (regeneration engine).` },
  ],
});

/* ───────────────────────────── 7 · verification gates and the dimension report ───────────────────────────── */
const gate = (id, y, label) => ({ id, t: "dec", x: 196, y, w: 226, h: 58, label });
const c7 = chart({
  w: W, h: 640,
  groups: [
    { x: 6, y: 4, w: 492, h: 632, label: "Build gates — build-cli, before the push", labelPos: "b" },
    { x: 508, y: 4, w: 516, h: 632, label: "Dimension report — how each row is known", labelPos: "b" },
  ],
  nodes: [
    { id: "s", t: "term", x: 196, y: 26, w: 300, h: 30, label: "build-cli model.dsl + the drawing's numbers" },
    gate("g1", 92, "The script runs and every part builds?"),
    gate("g2", 164, "Nothing EMPTY, FAILED or FLOATING?"),
    gate("g3", 236, "Overall size = <code>--expect</code> within ±0.5 mm?"),
    gate("g4", 308, "Hole counts = <code>--expect-holes</code>?"),
    gate("g5", 380, "No sharp edge with room for a round (<code>--min-radius</code>)?"),
    gate("g6", 452, "No <code>NOT AS WRITTEN</code> line?"),
    { id: "fail", t: "proc", tone: "stop", x: 418, y: 272, w: 138, h: 422, label: "Exit 1", sub: "the output names what is wrong:<br><br>which axis, and by how much<br><br>which radius, and how many are missing<br><br>where the sharp edges are<br><br>which edges could not be rounded<br><br>→ fix the script and build again" },
    { id: "ok", t: "term", x: 196, y: 520, w: 250, h: 30, label: "Exit 0 — the model may be pushed" },
    { id: "pg", t: "dec", x: 196, y: 590, w: 236, h: 66, label: "Push: report written, no row “missing”?" },
    { id: "ref", t: "proc", tone: "stop", x: 418, y: 590, w: 138, h: 44, label: "409 — push refused", sub: "build the feature first" },

    { id: "r0", t: "io", x: 766, y: 30, w: 360, h: 44, label: "Each callout row of the report", sub: "drawing value · model value · where on the solid · status" },
    { id: "q1", t: "dec", x: 690, y: 108, w: 232, h: 68, label: "Names two faces, an overall size or a hole count?" },
    { id: "m1", t: "proc", tone: "green", x: 918, y: 108, w: 170, h: 46, label: "MEASURED", sub: "the kernel measures it there" },
    { id: "q2", t: "dec", x: 690, y: 190, w: 232, h: 68, label: "A face or edge of that radius or angle exists?" },
    { id: "m2", t: "proc", tone: "tint", x: 918, y: 190, w: 170, h: 46, label: "ON THE SOLID", sub: "it exists — it is not said where" },
    { id: "q3", t: "dec", x: 690, y: 272, w: 232, h: 68, label: "A parameter of the script holds it?" },
    { id: "m3", t: "proc", tone: "paper", x: 918, y: 272, w: 170, h: 46, label: "PARAMETER", sub: "the PARAMS value as it stands" },
    { id: "m4", t: "proc", tone: "soft", x: 690, y: 348, w: 232, h: 42, label: "ENGINE", sub: "stated by the engine, not confirmed" },
    { id: "c1", t: "dec", x: 766, y: 434, w: 262, h: 76, label: "Drawing and model agree — 0.05 mm or the sheet's tolerance?" },
    { id: "v1", t: "proc", tone: "stop", x: 628, y: 524, w: 200, h: 44, label: "Shown as a mismatch", sub: "whatever status the engine wrote" },
    { id: "v2", t: "proc", x: 904, y: 524, w: 200, h: 44, label: "Shown as ok" },
    { id: "out", t: "doc", x: 766, y: 592, w: 420, h: 58, label: "Verdict: “N of M dimensions do not match the drawing”", sub: "Report window · PDF · CSV · report.json kept with the model in the library" },
  ],
  edges: [
    { from: "s", to: "g1" },
    { from: "g1", to: "g2", label: "Yes", lt: 0.5 }, { from: "g2", to: "g3", label: "Yes", lt: 0.5 }, { from: "g3", to: "g4", label: "Yes", lt: 0.5 },
    { from: "g4", to: "g5", label: "Yes", lt: 0.5 }, { from: "g5", to: "g6", label: "Yes", lt: 0.5 }, { from: "g6", to: "ok", label: "Yes", lt: 0.5 },
    ...[92, 164, 236, 308, 380, 452].map((y) => ({ pts: [[309, y], [349, y]], dash: true, label: "No", lt: 0.5 })),
    { from: "fail", to: "s", fs: "t", ts: "r", dash: true },
    { from: "ok", to: "pg" },
    { from: "pg", to: "ref", fs: "r", ts: "l", dash: true, label: "No" },
    { from: "r0", to: "q1", fs: "b", fo: -76, ts: "t" },
    { from: "q1", to: "m1", fs: "r", ts: "l", label: "Yes" },
    { from: "q1", to: "q2", label: "No", lt: 0.5 },
    { from: "q2", to: "m2", fs: "r", ts: "l", label: "Yes" },
    { from: "q2", to: "q3", label: "No", lt: 0.5 },
    { from: "q3", to: "m3", fs: "r", ts: "l", label: "Yes" },
    { from: "q3", to: "m4", label: "No", lt: 0.5 },
    { from: "m1", to: "c1", fs: "r", ts: "t", to_: 76, via: [[1014, 108], [1014, 380], [842, 380]] },
    { from: "m2", to: "c1", fs: "r", ts: "t", to_: 76, via: [[1014, 190], [1014, 380], [842, 380]] },
    { from: "m3", to: "c1", fs: "r", ts: "t", to_: 76, via: [[1014, 272], [1014, 380], [842, 380]] },
    { from: "m4", to: "c1", fs: "b", ts: "t", to_: -76 },
    { from: "c1", to: "v1", fs: "l", ts: "t", label: "No", lside: "l" },
    { from: "c1", to: "v2", fs: "r", ts: "t", label: "Yes" },
    { from: "v1", to: "out", fs: "b", ts: "t", to_: -138 },
    { from: "v2", to: "out", fs: "b", ts: "t", to_: 138 },
  ],
});

/* ───────────────────────────── 8 · a moulded part: draft and no sharp edges ───────────────────────────── */
const c8 = chart({
  w: W, h: 640,
  groups: [
    { x: 30, y: 52, w: 340, h: 470, label: "Outside", labelPos: "b" },
    { x: 392, y: 52, w: 340, h: 362, label: "Hollow", labelPos: "b" },
    { x: 744, y: 52, w: 280, h: 470, label: "The “break” pass, edge by edge", tone: "tint", labelPos: "b" },
  ],
  nodes: [
    { id: "s", t: "term", x: 381, y: 22, w: 400, h: 30, label: "A plastic or cast part with a hollow — how its script is built" },
    { id: "o1", t: "proc", x: 200, y: 92, w: 304, h: 46, label: "Plain block at the sheet's size", sub: "an (OD) is the largest section: it holds at the parting plane" },
    { id: "o2", t: "proc", x: 200, y: 156, w: 304, h: 42, label: "fillet the plan corners", sub: "they become cones under the draft" },
    { id: "o3", t: "proc", tone: "tint", x: 200, y: 222, w: 304, h: 48, label: "draft(block, { angle, direction, neutral })", sub: "neutral = the parting plane · positive = narrower towards +direction" },
    { id: "o4", t: "proc", x: 200, y: 288, w: 304, h: 42, label: "fillet the top edge, then the parting edge", sub: "the sheet's radius · the minimum radius RMIN" },
    { id: "o5", t: "proc", x: 200, y: 356, w: 304, h: 54, label: "Lip or flange: a block of its own", sub: "cut its break while it is plain · round the break's upright edges and the tip" },
    { id: "o6", t: "proc", x: 200, y: 422, w: 304, h: 40, label: "union(block, lip) · fillet the lip's root" },
    { id: "o7", t: "proc", x: 200, y: 482, w: 304, h: 46, label: "Features smaller than RMIN go on now", sub: "0.2 deep grip grooves, raised lettering — they stay crisp" },

    { id: "h1", t: "proc", x: 562, y: 92, w: 304, h: 46, label: "Cavity block", sub: "the outside moved in by the wall thickness" },
    { id: "h2", t: "proc", tone: "tint", x: 562, y: 158, w: 304, h: 48, label: "draft — the same angle, the same neutral plane", sub: "so the wall keeps its thickness at every height" },
    { id: "h3", t: "proc", x: 562, y: 228, w: 304, h: 48, label: "Subtract what stands inside it", sub: "ribs · bosses (each with its hole already in it) · webs" },
    { id: "h4", t: "proc", x: 562, y: 296, w: 304, h: 44, label: "union a slab under the open face", sub: "the rim becomes an edge of the hollow too" },
    { id: "h5", t: "proc", tone: "tint", x: 562, y: 360, w: 304, h: 50, label: `ONE fillet(hollow, RMIN, ${q}break${q})`, sub: "every inside edge, rib root and tip, boss root, hole mouth, rim" },

    { id: "m1", t: "proc", tone: "green", x: 381, y: 566, w: 300, h: 44, label: "ONE subtract(outside, hollow)" },
    { id: "m2", t: "proc", tone: "tint", x: 720, y: 566, w: 290, h: 46, label: `fillet(body, RMIN, ${q}break${q}) — once more`, sub: "for the edges that cut made" },
    { id: "m3", t: "proc", x: 720, y: 620, w: 290, h: 34, label: "build-cli: --expect · --expect-holes · --min-radius" },

    { id: "b0", t: "io", x: 887, y: 92, w: 250, h: 40, label: "Each sharp edge of the solid" },
    { id: "b1", t: "dec", x: 826, y: 166, w: 148, h: 66, label: "Room beside it ≥ 2.2 × RMIN?" },
    { id: "t1", t: "proc", tone: "tint", x: 970, y: 166, w: 92, h: 42, label: "Rounded at RMIN" },
    { id: "b2", t: "dec", x: 826, y: 252, w: 148, h: 66, label: "Room beside it ≥ 1.1 × RMIN?" },
    { id: "t2", t: "proc", tone: "tint", x: 970, y: 252, w: 92, h: 42, label: "Rounded at RMIN / 2" },
    { id: "t3", t: "proc", tone: "stop", x: 826, y: 330, w: 148, h: 42, label: "Left as it is", sub: "too small for any round" },
  ],
  edges: [
    { from: "s", to: "o1", fs: "b", fo: -120, ts: "t", to_: 61 },
    { from: "s", to: "h1", fs: "b", fo: 120, ts: "t", to_: -61 },
    { from: "o1", to: "o2" }, { from: "o2", to: "o3" }, { from: "o3", to: "o4" }, { from: "o4", to: "o5" }, { from: "o5", to: "o6" }, { from: "o6", to: "o7" },
    { from: "h1", to: "h2" }, { from: "h2", to: "h3" }, { from: "h3", to: "h4" }, { from: "h4", to: "h5" },
    { from: "o7", to: "m1", fs: "b", ts: "t", to_: -90, mid: 532 },
    { from: "h5", to: "m1", fs: "b", fo: -80, ts: "t", to_: 90, mid: 532 },
    { from: "m1", to: "m2", fs: "r", ts: "l" },
    { from: "m2", to: "m3" },
    { from: "b0", to: "b1", fs: "b", fo: -61, ts: "t" },
    { from: "b1", to: "t1", fs: "r", ts: "l", label: "Yes", lt: 0.5 },
    { from: "b1", to: "b2", label: "No", lt: 0.5 },
    { from: "b2", to: "t2", fs: "r", ts: "l", label: "Yes", lt: 0.5 },
    { from: "b2", to: "t3", label: "No", lt: 0.5 },
  ],
  notes: [
    { x: 758, y: 364, w: 254, html: `<b>Room</b> = the width of the narrower face beside the edge.<br>An edge that ends at a step too small to round takes no more than that step allows.<br>All chosen edges are rounded in <b>ONE</b> operation; where the kernel refuses, the set is halved and tried again. The build never fails for it — the edges still sharp are counted on the finished solid, and <code>--min-radius</code> fails only when one of them had the room.` },
    { x: 40, y: 574, w: 180, html: `<b>Why this order.</b> A round cannot end at a 0.2 step, and a cut through a finished, rounded part leaves slivers. So each simple solid is rounded before it is joined.` },
  ],
});

/* ───────────────────────────── 9 · import, export, parametric, drawing check ───────────────────────────── */
const c9 = chart({
  w: W, h: 640,
  groups: [
    { x: 6, y: 4, w: 336, h: 296, label: "Export ▾", labelPos: "b" },
    { x: 350, y: 4, w: 336, h: 296, label: "Export ▾ Parametric", tone: "tint", labelPos: "b" },
    { x: 694, y: 4, w: 330, h: 296, label: "Import STEP → an editable script", labelPos: "b" },
    { x: 6, y: 308, w: 680, h: 328, label: "Parametric ▾ Check against 2D drawing — the drawing check", tone: "paper", labelPos: "b" },
    { x: 694, y: 308, w: 330, h: 328, label: "Converter tab · STL → STEP", labelPos: "b" },
  ],
  nodes: [
    { id: "e0", t: "io", x: 174, y: 34, w: 250, h: 38, label: "Model on screen → Export ▾" },
    { id: "e1", t: "doc", x: 174, y: 100, w: 270, h: 52, label: "STEP · STP · STL · BREP · IGES", sub: "written by the kernel in the browser" },
    { id: "e2", t: "doc", x: 174, y: 170, w: 270, h: 52, label: "FCStd", sub: "editable Part objects: Box, Cylinder, Fuse, Cut" },
    { id: "e3", t: "doc", x: 174, y: 240, w: 270, h: 52, label: "2D Drawing", sub: "a multi-view engineering PDF" },

    { id: "p0", t: "io", x: 518, y: 34, w: 250, h: 38, label: "Export ▾ → Parametric" },
    { id: "p1", t: "proc", x: 518, y: 98, w: 270, h: 46, label: "POST /api/export/parametric", sub: "the script, its parameters, the loaded standard" },
    { id: "p2", t: "proc", tone: "tint", x: 518, y: 166, w: 270, h: 48, label: "The BNC CAD kernel rebuilds it", sub: "arc_parametric.py — one feature per real feature" },
    { id: "p3", t: "doc", x: 518, y: 240, w: 270, h: 58, label: "Part Design FCStd", sub: "Pad · Pocket · Revolution · Groove · Pattern · Fillet — every sketch fully constrained" },

    { id: "i1", t: "io", x: 859, y: 34, w: 250, h: 38, label: "A STEP file (or a 2D → 3D result)" },
    { id: "i2", t: "proc", x: 859, y: 94, w: 270, h: 38, label: "The solid is shown in the viewer" },
    { id: "i3", t: "proc", tone: "tint", x: 859, y: 152, w: 270, h: 48, label: "Features read back out of the solid", sub: "POST /api/import/step-script · BNC CAD kernel" },
    { id: "i4", t: "proc", x: 859, y: 216, w: 270, h: 50, label: "Built once in the app's kernel", sub: "used only if it rebuilds to the STEP's volume and size" },
    { id: "i5", t: "term", x: 859, y: 270, w: 250, h: 28, label: "PARAMS filled — the part is editable" },

    { id: "k1", t: "io", x: 112, y: 356, w: 190, h: 46, label: "The model on screen + its 2D drawing" },
    { id: "k2", t: "proc", x: 334, y: 356, w: 200, h: 48, label: "Queued as a drawing-check", sub: "the script with PARAMS as they stand" },
    { id: "k3", t: "proc", tone: "tint", x: 572, y: 356, w: 216, h: 48, label: "The engine lists the drawing's callouts", sub: "and holds each against the script" },
    { id: "k4", t: "dec", x: 572, y: 446, w: 196, h: 72, label: "Compare only, or correct?" },
    { id: "k5", t: "proc", x: 326, y: 446, w: 196, h: 48, label: "Report what differs", sub: "nothing is changed, nothing is pushed" },
    { id: "k6", t: "proc", x: 572, y: 540, w: 216, h: 48, label: "Correct ONLY what differs", sub: "in a copy of the script" },
    { id: "k7", t: "proc", x: 334, y: 540, w: 200, h: 48, label: "build-cli gate · push once" },
    { id: "k8", t: "doc", x: 112, y: 492, w: 190, h: 60, label: "The comparison", sub: "in the chat and in the Report window" },

    { id: "c1", t: "io", x: 859, y: 342, w: 230, h: 38, label: "An STL mesh" },
    { id: "c2", t: "proc", x: 859, y: 410, w: 250, h: 52, label: "Mesh → B-Rep", sub: "weld the vertices · find the flat regions · rebuild faces with their holes" },
    { id: "c3", t: "doc", x: 859, y: 488, w: 250, h: 56, label: "A STEP solid", sub: "an organic mesh comes out as a simplified faceted solid" },
    { id: "c4", t: "proc", tone: "soft", x: 859, y: 566, w: 250, h: 44, label: "View in the workspace · send to DFM" },
  ],
  edges: [
    { from: "e0", to: "e1" }, { from: "e1", to: "e2" }, { from: "e2", to: "e3" },
    { from: "p0", to: "p1" }, { from: "p1", to: "p2" }, { from: "p2", to: "p3" },
    { from: "i1", to: "i2" }, { from: "i2", to: "i3" }, { from: "i3", to: "i4" }, { from: "i4", to: "i5" },
    { from: "k1", to: "k2", fs: "r", ts: "l" }, { from: "k2", to: "k3", fs: "r", ts: "l" }, { from: "k3", to: "k4" },
    { from: "k4", to: "k5", fs: "l", ts: "r", label: "compare" },
    { from: "k4", to: "k6", label: "correct", lt: 0.5 },
    { from: "k6", to: "k7", fs: "l", ts: "r" },
    { from: "k5", to: "k8", fs: "l", ts: "r", to_: -12 },
    { from: "k7", to: "k8", fs: "l", ts: "b" },
    { from: "c1", to: "c2" }, { from: "c2", to: "c3" }, { from: "c3", to: "c4" },
  ],
  notes: [
    { x: 20, y: 580, w: 300, html: `A <b>modelling standard</b> (Parametric ▸ Load standards file…) names features, sketches and parameters and is applied to every conversion; it is also handed to the engine with every request.` },
  ],
});

/* ───────────────────────────── the document ───────────────────────────── */
export const CHARTS = [
  { title: "System overview", lead: "Who talks to whom: the browser app, the backend, the ARC engine and what they use.", html: c1 },
  { title: "From request to delivered model", lead: "The whole journey on one page: three ways in, one kernel, one viewport, then review and export.", html: c2 },
  { title: "ARC engine — the life of a request", lead: "What happens between pressing Enter in the chat and the model appearing, lane by lane.", html: c3 },
  { title: "2D drawing → 3D model — the fixed path", lead: "The engine's numbered steps for a dimensioned drawing, with every gate that can send it back.", html: c4 },
  { title: "Text prompts — ARC engine and AI engine", lead: "Without a drawing: show a stored model, edit it, or research and build a new one. And the API path.", html: c5 },
  { title: "The geometry kernel — from script to solid", lead: "How a script becomes a B-Rep solid, a mesh and measurements, and where the build can stop.", html: c6 },
  { title: "Verification gates and the dimension report", lead: "What must pass before a model is pushed, and how each row of the report is known.", html: c7 },
  { title: "A moulded part — draft angle and no sharp edges", lead: "The order of operations that gives a drafted, fully rounded part, and what the rounding pass does.", html: c8 },
  { title: "Import, export, parametric and drawing check", lead: "Getting models in and out, making a STEP editable, and putting a model right against its drawing.", html: c9 },
];

export function flowChartsHtml({ date }) {
  const total = CHARTS.length + 1;
  const pages = CHARTS.map((c, i) => `
<section class="page">
  <header class="ph">
    <div><div class="no">CHART ${i + 1} OF ${CHARTS.length}</div><h2>${c.title}</h2></div>
    <div class="lead">${c.lead}</div>
  </header>
  <div class="body">${c.html}</div>
  <footer class="pf"><span>BNC ARC · FLOW CHARTS</span><span>${date}</span><span>PAGE ${i + 2} OF ${total}</span></footer>
</section>`).join("\n");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>BNC ARC — Flow Charts</title>
<link rel="stylesheet" href="fonts.css">
<style>
@page { size: 297mm 210mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "IBM Plex Sans", "Segoe UI", sans-serif; color: ${C.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 297mm; height: 210mm; padding: 8mm 12mm 6mm; display: flex; flex-direction: column; page-break-after: always; overflow: hidden; position: relative; }
.page:last-child { page-break-after: auto; }
.ph { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; border-bottom: 2px solid ${C.g800}; padding-bottom: 6px; }
.ph .no { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 8px; font-weight: 600; letter-spacing: 1.6px; color: ${C.g700}; margin-bottom: 2px; }
.ph h2 { font-family: "Space Grotesk", "Segoe UI", sans-serif; font-size: 19px; font-weight: 600; letter-spacing: -.2px; margin: 0; line-height: 1.15; }
.ph .lead { font-size: 9.6px; line-height: 1.4; color: ${C.ink2}; max-width: 430px; text-align: right; }
.body { flex: 1; display: flex; align-items: center; justify-content: center; }
.pf { display: flex; justify-content: space-between; font-family: "IBM Plex Mono", Consolas, monospace; font-size: 7.2px; letter-spacing: .9px; color: ${C.mute}; border-top: 1px solid ${C.line}; padding-top: 4px; }
/* cover */
.cover { padding: 0; flex-direction: row; }
.cover .left { width: 39%; height: 100%; background: linear-gradient(135deg, #000 0%, ${C.teal} 100%); color: ${C.paper}; padding: 22mm 14mm 14mm; display: flex; flex-direction: column; }
.cover .brand { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 9px; letter-spacing: 3px; color: ${C.g300}; font-weight: 500; }
.cover h1 { font-family: "Space Grotesk", sans-serif; font-size: 46px; line-height: 1.02; font-weight: 600; letter-spacing: -1px; margin: 26mm 0 0; color: #fff; }
.cover .rule { width: 64px; height: 4px; background: ${C.g500}; margin: 9mm 0 7mm; }
.cover .sub { font-size: 12.5px; line-height: 1.5; color: ${C.paper}; opacity: .92; max-width: 82mm; }
.cover .meta { margin-top: auto; font-family: "IBM Plex Mono", Consolas, monospace; font-size: 8px; letter-spacing: 1px; line-height: 1.8; color: ${C.g300}; }
.cover .right { flex: 1; padding: 16mm 14mm 10mm 13mm; display: flex; flex-direction: column; }
.cover h3 { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 8.4px; letter-spacing: 1.8px; font-weight: 600; color: ${C.g700}; text-transform: uppercase; margin: 0 0 8px; border-bottom: 1px solid ${C.line}; padding-bottom: 5px; }
.toc { width: 100%; border-collapse: collapse; margin-bottom: 9mm; }
.toc td { padding: 4.6px 0; border-bottom: 1px solid #E8ECE9; vertical-align: top; font-size: 10.2px; line-height: 1.35; }
.toc td.n { width: 26px; font-family: "IBM Plex Mono", Consolas, monospace; font-weight: 600; color: ${C.g700}; font-size: 9.4px; padding-top: 5.4px; }
.toc td.t b { font-family: "Space Grotesk", sans-serif; font-weight: 600; font-size: 10.8px; }
.toc td.t span { color: ${C.ink2}; }
.toc td.p { width: 44px; text-align: right; font-family: "IBM Plex Mono", Consolas, monospace; font-size: 8.4px; color: ${C.mute}; padding-top: 6px; }
.legend { display: flex; justify-content: flex-start; }
.readme { font-size: 9.2px; line-height: 1.5; color: ${C.ink2}; margin-top: auto; border-left: 3px solid ${C.g500}; background: ${C.paperL}; padding: 8px 12px; }
${CHART_CSS}
</style></head>
<body>
<section class="page cover">
  <div class="left">
    <div class="brand">BNC MOTORS · BNC ARC</div>
    <h1>Flow<br>Charts</h1>
    <div class="rule"></div>
    <div class="sub">How a prompt or a 2D drawing becomes a checked, editable 3D model — the system, the ARC engine, the geometry kernel and every gate in between.</div>
    <div class="meta">NINE CHARTS · A4 LANDSCAPE<br>DRAWN FROM THE SOURCE AS IT STANDS<br>${date.toUpperCase()}</div>
  </div>
  <div class="right">
    <h3>Charts in this document</h3>
    <table class="toc">
      ${CHARTS.map((c, i) => `<tr><td class="n">${String(i + 1).padStart(2, "0")}</td><td class="t"><b>${c.title}</b><br><span>${c.lead}</span></td><td class="p">p. ${i + 2}</td></tr>`).join("\n      ")}
    </table>
    <h3>Symbols</h3>
    <div class="legend">${legend}</div>
    <div class="readme">Read each chart from the top, following the arrows. A <b>dashed</b> arrow is a way back: something failed a check and has to be fixed before the flow goes on. Green-tinted steps are done automatically by the ARC engine or the geometry kernel; sand-coloured steps are the user's. The companion document, <b>BNC ARC — How It Works</b>, explains every part named here.</div>
  </div>
</section>
${pages}
</body></html>`;
}
