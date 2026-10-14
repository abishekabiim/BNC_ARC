// BNC ARC - How It Works (A4 portrait). Text and tables here; the three figures are drawn by lib.mjs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { C, CHART_CSS, chart } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

/* ───────────────────────────── figures ───────────────────────────── */
const figArchitecture = chart({
  w: 668, h: 356,
  groups: [
    { x: 128, y: 8, w: 196, h: 252, label: "Frontend · localhost:5174", tone: "tint" },
    { x: 366, y: 8, w: 296, h: 252, label: "Backend · localhost:4001", labelPos: "b" },
  ],
  nodes: [
    { id: "user", t: "proc", tone: "paper", x: 58, y: 128, w: 104, h: 86, label: "User", sub: "prompt · drawing<br>STEP · edits" },
    { id: "f1", t: "proc", x: 226, y: 54, w: 172, h: 40, label: "Chat · Tree · Code · Params", sub: "engine AI / ARC" },
    { id: "f2", t: "proc", x: 226, y: 104, w: 172, h: 40, label: "3D viewer · Report", sub: "Three.js · PDF report" },
    { id: "f3", t: "proc", x: 226, y: 154, w: 172, h: 40, label: "Export · Parametric · Import", sub: "top-bar menus" },
    { id: "f4", t: "proc", tone: "tint", x: 226, y: 214, w: 172, h: 54, label: "Geometry kernel", sub: "OpenCascade (WebAssembly)<br>in a Web Worker" },
    { id: "b1", t: "proc", x: 441, y: 54, w: 136, h: 40, label: "AI engine", sub: "9 LLM back-ends" },
    { id: "b2", t: "proc", x: 587, y: 54, w: 136, h: 40, label: "Parametric · STEP", sub: "BNC CAD kernel" },
    { id: "b3", t: "proc", x: 441, y: 104, w: 136, h: 40, label: "Request queue", sub: "pending → done" },
    { id: "b4", t: "proc", x: 587, y: 104, w: 136, h: 40, label: "Live preview (SSE)", sub: "model · report" },
    { id: "b5", t: "proc", x: 441, y: 154, w: 136, h: 40, label: "ARC auto worker", sub: "runs the engine" },
    { id: "b6", t: "proc", x: 587, y: 154, w: 136, h: 40, label: "Push gate", sub: "dimension report" },
    { id: "b7", t: "proc", x: 441, y: 204, w: 136, h: 40, label: "Library services", sub: "match · auto-save" },
    { id: "b8", t: "proc", x: 587, y: 204, w: 136, h: 40, label: "Question hold", sub: "ask / answer" },
    { id: "tools", t: "proc", tone: "soft", x: 112, y: 318, w: 196, h: 56, label: "Build and check tools", sub: "build-cli · sharp-cli · render-cli<br>the same kernel, in Node" },
    { id: "eng", t: "proc", tone: "green", x: 334, y: 318, w: 190, h: 56, label: "ARC engine", sub: "Claude Code CLI, headless" },
    { id: "mcp", t: "proc", tone: "tint", x: 520, y: 318, w: 136, h: 56, label: "MCP server", sub: "stdio · 7 tools" },
    { id: "lib", t: "db", x: 628, y: 320, w: 66, h: 62, label: "Library", sub: "104" },
  ],
  edges: [
    { pts: [[110, 128], [128, 128]], both: true },
    { pts: [[324, 88], [366, 88]] },
    { pts: [[366, 138], [324, 138]] },
    { pts: [[400, 260], [400, 290]], label: "spawns", lt: 0.5 },
    { from: "eng", to: "mcp", fs: "r", ts: "l" },
    { from: "eng", to: "tools", fs: "l", ts: "r" },
    { pts: [[520, 290], [520, 260]], label: "HTTP", lt: 0.5 },
    { pts: [[628, 260], [628, 289]], both: true },
  ],
});

const figPipeline = chart({
  w: 668, h: 64,
  nodes: [
    { id: "a", t: "io", x: 52, y: 32, w: 100, h: 46, label: "Script", sub: "text" },
    { id: "b", t: "proc", x: 166, y: 32, w: 96, h: 46, label: "Executor", sub: "parameters" },
    { id: "c", t: "proc", x: 279, y: 32, w: 96, h: 46, label: "Node tree", sub: "one per operation" },
    { id: "d", t: "proc", tone: "tint", x: 392, y: 32, w: 96, h: 46, label: "Kernel", sub: "OpenCascade" },
    { id: "e", t: "proc", x: 505, y: 32, w: 96, h: 46, label: "Solid", sub: "B-Rep + notes" },
    { id: "f", t: "proc", tone: "tint", x: 616, y: 32, w: 100, h: 46, label: "Mesh · facts", sub: "topology named" },
  ],
  edges: [{ from: "a", to: "b", fs: "r", ts: "l" }, { from: "b", to: "c", fs: "r", ts: "l" }, { from: "c", to: "d", fs: "r", ts: "l" }, { from: "d", to: "e", fs: "r", ts: "l" }, { from: "e", to: "f", fs: "r", ts: "l" }],
});

const step = (id, badge, x, y, label, sub, tone) => ({ id, t: "proc", badge, x, y, w: 118, h: 52, label, sub, ...(tone ? { tone } : {}) });
const figPath = chart({
  w: 668, h: 172,
  nodes: [
    step("s1", "1", 62, 40, "Claim", "the request is accepted"),
    step("s2", "2", 198, 40, "Read the drawing", "every dimension, once"),
    step("s2a", "2a", 334, 40, "Draft angle", "prompt → sheet → ask", "paper"),
    step("s3", "3", 470, 40, "Write the script", "a parameter per callout"),
    step("s3a", "3a", 606, 40, "No sharp edges", "the minimum radius", "tint"),
    step("s4", "4", 62, 132, "build-cli gates", "size · holes · edges"),
    step("s4a", "4a", 198, 132, "Dimension report", "a row per callout"),
    step("s5", "5", 334, 132, "Push — once", "refused if incomplete", "tint"),
    step("s6", "6", 470, 132, "Target", "name · size · mass"),
    step("s7", "7", 606, 132, "Done", "filed in the library", "green"),
  ],
  edges: [
    { from: "s1", to: "s2", fs: "r", ts: "l" }, { from: "s2", to: "s2a", fs: "r", ts: "l" }, { from: "s2a", to: "s3", fs: "r", ts: "l" }, { from: "s3", to: "s3a", fs: "r", ts: "l" },
    { from: "s3a", to: "s4", fs: "b", ts: "t", mid: 84 },
    { from: "s4", to: "s4a", fs: "r", ts: "l" }, { from: "s4a", to: "s5", fs: "r", ts: "l" }, { from: "s5", to: "s6", fs: "r", ts: "l" }, { from: "s6", to: "s7", fs: "r", ts: "l" },
  ],
});

/* ───────────────────────────── contents ───────────────────────────── */
const SECTIONS = [
  ["Overview", "what BNC ARC is, what goes in and what comes out"],
  ["System architecture", "the parts of the system and how they talk"],
  ["Three ways a model is made", "the ARC engine, the AI engine, a STEP import"],
  ["The ARC engine", "how a request is queued, built and delivered"],
  ["From 2D drawing to 3D model", "the fixed path, step by step"],
  ["Engineering rules the engine follows", "draft angle, no sharp edges, every callout"],
  ["The modelling language", "the script every model is written in"],
  ["The geometry kernel", "from script to solid, mesh and measurements"],
  ["Checks and gates", "what must pass before a model is shown"],
  ["The dimension report", "the drawing against the model, row by row"],
  ["The reference library", "what is stored and how it is matched"],
  ["Import, export and parametric", "formats, editable STEP, drawing check"],
  ["The application", "the screen, panel by panel"],
  ["Interfaces", "HTTP routes, MCP tools, command-line tools"],
  ["Technology and repository layout", "what it is built with and where things live"],
  ["Running and configuring", "commands, ports and settings"],
  ["Tests, limits and notes", "what is verified and what to keep in mind"],
  ["Glossary", "the terms used in this document"],
];

const h1 = (n, extra = "") => `<h1 id="s${n}"${extra}><span class="num">${String(n).padStart(2, "0")}</span>${SECTIONS[n - 1][0]}</h1>`;

export function howItWorksHtml({ date }) {
  let pages = {};
  try { pages = JSON.parse(fs.readFileSync(path.join(here, "toc-pages.json"), "utf8")); } catch { /* first pass: no page numbers yet */ }
  const toc = SECTIONS.map(([title, about], i) =>
    `<tr><td class="n">${String(i + 1).padStart(2, "0")}</td><td class="t"><b>${title}</b><span> — ${about}</span></td><td class="p">${pages[i + 1] ?? ""}</td></tr>`).join("\n");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>BNC ARC — How It Works</title>
<link rel="stylesheet" href="fonts.css">
<style>
@page {
  size: A4; margin: 17mm 16mm 18mm 16mm;
  @bottom-left { content: "BNC ARC · HOW IT WORKS"; font-family: "IBM Plex Mono", Consolas, monospace; font-size: 6.4pt; letter-spacing: .9px; color: ${C.mute}; }
  @bottom-right { content: "PAGE " counter(page) " OF " counter(pages); font-family: "IBM Plex Mono", Consolas, monospace; font-size: 6.4pt; letter-spacing: .9px; color: ${C.mute}; }
}
@page :first { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "IBM Plex Sans", "Segoe UI", sans-serif; font-size: 9.4pt; line-height: 1.52; color: ${C.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
p { margin: 0 0 .62em; }
b, strong { font-weight: 600; }
h1 { font-family: "Space Grotesk", "Segoe UI", sans-serif; font-size: 18pt; font-weight: 600; letter-spacing: -.3px; line-height: 1.15; margin: 1.5em 0 .55em; padding-bottom: 6px; border-bottom: 2px solid ${C.g800}; break-after: avoid; display: flex; align-items: baseline; gap: 10px; }
h1 .num { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 9.5pt; font-weight: 600; color: ${C.g700}; letter-spacing: 1px; }
h1.np { break-before: page; margin-top: 0; }
h1 + .lead, h1 + p, h2 + p, h2 + table, h2 + ul, h2 + ol, h3 + table, h3 + ul, h3 + pre { break-before: avoid; }
.tocpage + h1 { margin-top: 0; }
h2 { font-family: "Space Grotesk", "Segoe UI", sans-serif; font-size: 11.6pt; font-weight: 600; margin: 1.15em 0 .35em; break-after: avoid; color: ${C.g900}; }
h3 { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 7.4pt; font-weight: 600; letter-spacing: 1.4px; text-transform: uppercase; color: ${C.g700}; margin: 1.2em 0 .4em; break-after: avoid; }
ul, ol { margin: 0 0 .7em; padding-left: 1.2em; }
li { margin-bottom: .22em; }
code { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 8.3pt; background: ${C.soft}; padding: .5px 3px; }
pre { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 7.7pt; line-height: 1.5; background: ${C.soft}; border-left: 3px solid ${C.g500}; padding: 8px 11px; margin: .5em 0 .9em; white-space: pre-wrap; break-inside: avoid; }
table { width: 100%; border-collapse: collapse; font-size: 8.4pt; line-height: 1.42; margin: .45em 0 1em; }
thead { display: table-header-group; }
th { background: ${C.g800}; color: #fff; text-align: left; font-weight: 600; padding: 5px 8px; font-size: 8pt; letter-spacing: .2px; }
td { padding: 4.6px 8px; border-bottom: 1px solid #E3E8E5; vertical-align: top; }
tr { break-inside: avoid; }
tbody tr:nth-child(even) td { background: #F7F9F8; }
td code { font-size: 7.7pt; }
td:first-child { font-weight: 500; }
.lead { font-size: 10.6pt; line-height: 1.5; color: ${C.ink2}; margin-bottom: .9em; }
.note { background: ${C.paperL}; border-left: 3px solid ${C.g500}; padding: 8px 12px; margin: .6em 0 1em; break-inside: avoid; font-size: 9pt; }
.note p:last-child { margin-bottom: 0; }
.fig { margin: .7em 0 .3em; break-inside: avoid; border: 1px solid #E3E8E5; padding: 10px 0 8px; }
.cap { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 6.8pt; letter-spacing: .7px; color: ${C.mute}; text-transform: uppercase; margin: 0 0 1.1em; }
.kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; margin: .7em 0 1.1em; break-inside: avoid; }
.kpi { border: 1px solid #DDE3E0; border-top: 3px solid ${C.g500}; padding: 7px 8px 6px; }
.kpi b { display: block; font-family: "Space Grotesk", sans-serif; font-size: 15pt; line-height: 1.1; color: ${C.g800}; font-weight: 600; }
.kpi span { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 6.2pt; letter-spacing: .6px; text-transform: uppercase; color: ${C.mute}; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.keep { break-inside: avoid; }
/* cover */
.cover { width: 210mm; height: 297mm; background: linear-gradient(135deg, #000 0%, ${C.teal} 100%); color: ${C.paper}; padding: 30mm 22mm 20mm; display: flex; flex-direction: column; break-after: page; }
.cover .brand { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 9pt; letter-spacing: 3.2px; color: ${C.g300}; }
.cover h1 { all: unset; display: block; font-family: "Space Grotesk", sans-serif; font-size: 58pt; font-weight: 600; letter-spacing: -1.6px; line-height: 1; color: #fff; margin-top: 52mm; }
.cover .rule { width: 76px; height: 5px; background: ${C.g500}; margin: 11mm 0 8mm; }
.cover .sub { font-size: 13.5pt; line-height: 1.5; max-width: 140mm; opacity: .94; }
.cover .tiles { display: grid; grid-template-columns: repeat(6, 1fr); gap: 0; margin-top: auto; border-top: 1px solid rgba(236,231,208,.28); }
.cover .tile { padding: 10px 10px 0 0; }
.cover .tile b { display: block; font-family: "Space Grotesk", sans-serif; font-size: 20pt; font-weight: 600; color: #fff; line-height: 1.15; }
.cover .tile span { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 6.4pt; letter-spacing: .9px; text-transform: uppercase; color: ${C.g300}; }
.cover .meta { margin-top: 12mm; font-family: "IBM Plex Mono", Consolas, monospace; font-size: 7.4pt; letter-spacing: 1px; line-height: 1.8; color: ${C.g300}; }
/* contents */
.tocpage { break-after: page; }
.tocpage h1 { margin-top: 0; }
.toc td { padding: 6.2px 0; font-size: 9.6pt; border-bottom: 1px solid #E8ECE9; background: none !important; }
.toc td.n { width: 30px; font-family: "IBM Plex Mono", Consolas, monospace; font-weight: 600; color: ${C.g700}; font-size: 8.6pt; }
.toc td.t b { font-family: "Space Grotesk", sans-serif; font-weight: 600; font-size: 10.4pt; }
.toc td.t span { color: ${C.ink2}; font-weight: 400; }
.toc td.p { width: 30px; text-align: right; font-family: "IBM Plex Mono", Consolas, monospace; font-size: 8.4pt; color: ${C.mute}; font-weight: 400; }
${CHART_CSS}
</style></head>
<body>

<section class="cover">
  <div class="brand">BNC MOTORS · BNC ARC</div>
  <h1>How It<br>Works</h1>
  <div class="rule"></div>
  <div class="sub">The complete project guide: what BNC ARC does, how a prompt or a 2D drawing becomes a checked and editable 3D model, and every component, rule, gate and interface on the way.</div>
  <div class="tiles">
    <div class="tile"><b>46</b><span>HTTP routes</span></div>
    <div class="tile"><b>7</b><span>MCP tools</span></div>
    <div class="tile"><b>40+</b><span>modelling operations</span></div>
    <div class="tile"><b>9</b><span>LLM back-ends</span></div>
    <div class="tile"><b>104</b><span>stored models</span></div>
    <div class="tile"><b>8</b><span>export formats</span></div>
  </div>
  <div class="meta">PROJECT GUIDE · ${date.toUpperCase()}<br>WRITTEN FROM THE SOURCE AS IT STANDS IN THE REPOSITORY · COMPANION: BNC ARC — FLOW CHARTS</div>
</section>

<section class="tocpage">
  <h1><span class="num">00</span>Contents</h1>
  <table class="toc">${toc}</table>
  <div class="note" style="margin-top:1.4em">
    <p><b>How to read this guide.</b> Sections 1–3 give the whole picture in a few pages. Sections 4–10 follow one request from the chat box to the finished, checked model. Sections 11–16 are reference: the library, formats, the screen, every interface and setting. The companion document, <b>BNC ARC — Flow Charts</b>, shows the same material as nine charts.</p>
    <p>Every figure in this guide — counts of routes, tools, tests, models — was read from the repository on ${date}.</p>
  </div>
</section>

${h1(1)}
<p class="lead">BNC ARC turns a description, a 2D drawing or an existing STEP file into a <b>parametric, editable, checked 3D CAD model</b> — in the browser, in minutes, with a report that says how every dimension of the drawing was met.</p>

<p>A model in BNC ARC is never a stored mesh. It is a short <b>script</b> in the project's own modelling language. The geometry is rebuilt from that script every time, which is what makes the model editable by sliders, checkable by rule, comparable with a drawing and exportable to real CAD formats.</p>

<h2>What goes in, what comes out</h2>
<table>
  <thead><tr><th style="width:27%">You give</th><th style="width:36%">BNC ARC does</th><th>You get</th></tr></thead>
  <tbody>
  <tr><td>A <b>2D drawing</b> — image or PDF, with dimensions</td><td>Reads every callout, writes the model script, builds it, checks it against the drawing's own numbers</td><td>A 3D model that measures as the drawing says, a dimension report, the model filed in the library</td></tr>
  <tr><td>A <b>text prompt</b> — “a relay enclosure”, “a hex bolt M8”</td><td>Shows the stored model if one exists; otherwise researches the object, plans its parts and builds it</td><td>A 3D model with named, coloured parts and parameters as sliders</td></tr>
  <tr><td>A <b>STEP file</b></td><td>Shows it, then reads its features back out of the solid into a script</td><td>The same part, now editable through parameters</td></tr>
  <tr><td>A <b>model on screen + its drawing</b></td><td>Compares the two callout by callout; corrects only what differs</td><td>A corrected model and the list of what was changed</td></tr>
  <tr><td>Any model on screen</td><td>Exports it</td><td>STEP, STL, IGES, BREP, FCStd, a Part Design feature tree, a 2D drawing PDF</td></tr>
  </tbody>
</table>

<h2>The project in numbers</h2>
<div class="kpis">
  <div class="kpi"><b>338</b><span>source files</span></div>
  <div class="kpi"><b>74.7k</b><span>lines of TypeScript</span></div>
  <div class="kpi"><b>46</b><span>HTTP routes</span></div>
  <div class="kpi"><b>102</b><span>test files</span></div>
  <div class="kpi"><b>1,749</b><span>tests passing</span></div>
  <div class="kpi"><b>104</b><span>stored models</span></div>
</div>
<p>Plus 6,740 lines of Python for the parametric converter and an 861-line set of standing instructions for the ARC engine.</p>

<h2>Five ideas that explain the rest</h2>
<ol>
  <li><b>CAD as code.</b> Every model is a script of plain operations — box, cylinder, sketch, revolve, cut, fillet, draft. Parameters declared in the script become sliders.</li>
  <li><b>One geometry kernel, everywhere.</b> The same OpenCascade code builds the model in the browser, in the engine's command-line checks and in the backend. What is measured is what is seen.</li>
  <li><b>The drawing is the specification.</b> For a 2D → 3D build, the model is not finished until every callout of the drawing is in it and a build run has confirmed the drawing's own numbers.</li>
  <li><b>Gates, not promises.</b> Size, hole counts, sharp edges and “built as written” are pass / fail checks. A model with a callout known to be missing cannot be pushed to the screen.</li>
  <li><b>A report with its evidence.</b> Each row of the dimension report says how it is known: measured on the solid, found on the solid, held by a parameter, or only stated by the engine.</li>
</ol>

${h1(2)}
<p class="lead">Three programs and one engine: a browser app, a backend, a small MCP server, and Claude Code run headless as the ARC engine.</p>

<div class="fig">${figArchitecture}</div>
<p class="cap">Figure 1 · The parts of the system. Chart 1 of the Flow Charts shows the same picture in full.</p>

<table>
  <thead><tr><th style="width:21%">Part</th><th style="width:27%">Built with</th><th>What it does</th></tr></thead>
  <tbody>
  <tr><td>Frontend<br><code>frontend/</code></td><td>React 18, TypeScript, Vite, Three.js (react-three-fiber)</td><td>The application: chat, 3D viewer, feature tree, code editor, parameter sliders, Report, Export, Parametric, DFM, Converter, Training. Runs the script and the geometry kernel in the browser.</td></tr>
  <tr><td>Backend<br><code>backend/</code></td><td>Node.js, Express, TypeScript</td><td>46 HTTP routes: the request queue, the ARC auto worker, the live-preview stream, the push gate, the reference library, the LLM provider layer, parametric export and STEP import.</td></tr>
  <tr><td>MCP server<br><code>mcp-server/</code></td><td>Model Context Protocol SDK, stdio</td><td>Gives the ARC engine its seven tools (section 14) and holds the command-line build and check tools.</td></tr>
  <tr><td>ARC engine</td><td>Claude Code CLI, headless</td><td>Started by the backend for one request: reads the drawing, writes the script, runs the checks, pushes the model once. Uses the machine's Claude Code login — no API key.</td></tr>
  <tr><td>Geometry kernel</td><td>OpenCascade as WebAssembly (opencascade.js)</td><td>Turns the script into an exact B-Rep solid, a mesh for the screen, a named topology and measurements. One code base: <code>frontend/src/cad/kernel/occt/ops.ts</code>.</td></tr>
  <tr><td>BNC CAD kernel</td><td>FreeCAD-based, Python</td><td>Used by the backend for two jobs: writing a Part Design feature tree (parametric export) and reading a STEP's features back into a script.</td></tr>
  <tr><td>Reference library<br><code>backend/assets/references/</code></td><td>Folders of files</td><td>Every model the project has built: script, drawing, target numbers, dimension report, notes. 104 models today.</td></tr>
  </tbody>
</table>

<h2>How the parts talk</h2>
<ul>
  <li><b>Browser → backend:</b> ordinary HTTP. A chat message with the engine set to ARC is <code>POST /api/mcp-request</code>; with the engine set to AI it is <code>POST /api/generate</code>.</li>
  <li><b>Backend → browser:</b> one long-lived stream, <code>GET /api/preview/stream</code> (Server-Sent Events). A pushed model, its report and its target numbers arrive on it in every open tab. The stream carries a heartbeat every 15 seconds and the app reconnects by itself if it goes quiet.</li>
  <li><b>Backend → engine:</b> the backend starts the Claude Code CLI as a child process, writes the task to its standard input and reads its progress as a stream of JSON events, which is what the chat shows as “reading the drawing… running: build…”.</li>
  <li><b>Engine → backend:</b> through the MCP server's tools, which call the backend's HTTP routes (<code>POST /api/preview</code>, <code>/api/preview/target</code>, <code>/api/mcp-request/:id/done</code>).</li>
</ul>

${h1(3)}
<table>
  <thead><tr><th style="width:17%">Way in</th><th style="width:33%">How it works</th><th style="width:25%">Needs</th><th>Best for</th></tr></thead>
  <tbody>
  <tr><td>ARC engine</td><td>The request is queued; Claude Code, run headless by the backend, builds the model with the project's tools and rules and pushes it once.</td><td>Claude Code logged in on the machine. No API key.</td><td>2D drawing → 3D, accurate parts, anything that must be checked against numbers.</td></tr>
  <tr><td>AI engine</td><td>The backend sends the prompt to an LLM provider with the language reference as system prompt; the returned script is validated, compiled and shown.</td><td>An API key for a provider — or none, in Local / Mock mode, where built-in generators answer.</td><td>Quick concept models from a sentence.</td></tr>
  <tr><td>STEP import</td><td>The file is shown at once; its features are then read back into a script that is used only if it rebuilds to the same solid.</td><td>The BNC CAD kernel installed, for the read-back.</td><td>Making an existing part editable; converting to Part Design.</td></tr>
  </tbody>
</table>
<p>All three end the same way: a script reaches the browser, the kernel builds it, and the model, its parameters and its feature tree appear. From there the user can edit parameters, ask for a change, open the Report, check the model against a drawing, or export it.</p>

<div class="note"><p><b>The AI engine in one paragraph.</b> <code>POST /api/generate</code> chooses a provider (Anthropic, OpenAI, Groq, Kimi, Zhipu, Cloudflare, Ollama, Local or Mock), grounds a text prompt on the reference library unless an image is attached, and produces a script from a verified template, a procedural generator or LLM generation. The script is checked by the DSL validator and regenerated with the error message if it fails — five attempts at most. In keyless mode no call ever leaves the machine.</p></div>

${h1(4, ' class="np"')}
<p class="lead">The ARC engine is Claude Code, started by the backend for one request and run without a screen. It works with the project's own tools and under the project's own written rules.</p>

<h2>The life of a request</h2>
<ol>
  <li><b>Sent.</b> The chat posts the prompt, the chosen effort (medium, high or xhigh) and any attached drawing to <code>POST /api/mcp-request</code>. Uploads are saved; a PDF arrives as page images plus its text layer, so dimension strings can be read exactly as written.</li>
  <li><b>Queued.</b> The request waits with status <code>pending</code>. If a run is already in flight, the new request ends it and takes its place: one request is built at a time.</li>
  <li><b>Claimed.</b> The auto worker claims the request (<code>claimed</code>) and decides the <b>library verdict</b> itself, before the engine starts: for a text prompt, whether a stored model of that object exists; for a drawing, whether that same drawing is already built (section 11).</li>
  <li><b>Started.</b> The worker composes the task — the standing instructions plus a short, numbered path for this kind of request — and starts the Claude Code CLI with it. Limits: 150 turns and 30 minutes, both configurable.</li>
  <li><b>Built.</b> The engine follows the path: section 5 for a drawing, chart 5 of the Flow Charts for a text prompt.</li>
  <li><b>Asked (sometimes).</b> The one question the engine may ask is the draft angle of a plastic or cast part whose drawing does not state it. The question appears in the chat with suggested answers; the run waits, and the wait does not count against its time limit.</li>
  <li><b>Pushed — once.</b> The model goes to the backend with its dimension report. For a 2D → 3D run the backend refuses the push (HTTP 409) while the report is not written or lists a callout as missing.</li>
  <li><b>Done.</b> The engine reports the part's name and target numbers and marks the request done; the chat bubble closes with a summary of the report. After the run ends, a drawing build is filed in the reference library by the backend.</li>
</ol>

<h2>What governs the engine</h2>
<table>
  <thead><tr><th style="width:30%">Thing</th><th>Where</th><th style="width:38%">What it is</th></tr></thead>
  <tbody>
  <tr><td>Standing instructions</td><td><code>backend/worker/ARC_WORKER_PROMPT.md</code></td><td>The project's modelling rules and lessons, 861 lines. Every run reads them.</td></tr>
  <tr><td>The task</td><td><code>backend/src/mcp-worker.ts</code></td><td>The numbered steps for this request, written to the engine at start.</td></tr>
  <tr><td>Allowed tools</td><td><code>ARC_WORKER_ALLOWED_TOOLS</code></td><td>The seven MCP tools (section 14), file reads and writes, the command-line build tools. Claiming another request, plan mode and asking through any other channel are blocked.</td></tr>
  <tr><td>One push per request</td><td>enforced by the backend</td><td>After “done”, further pushes are refused, so what the user saw stays on screen.</td></tr>
  </tbody>
</table>

${h1(5, ' class="np"')}
<p class="lead">When a drawing is attached, the drawing is the specification. The engine follows one short, fixed path; getting the dimensions right has no time limit.</p>

<div class="fig">${figPath}</div>
<p class="cap">Figure 2 · The fixed path of a 2D → 3D build. Chart 4 of the Flow Charts shows every decision and way back.</p>

<table>
  <thead><tr><th style="width:7%">Step</th><th style="width:24%">What happens</th><th>In detail</th></tr></thead>
  <tbody>
  <tr><td>1</td><td>Claim</td><td>The chat shows that the request was accepted. If this exact drawing is already in the library, the stored model is read and improved instead of starting from nothing.</td></tr>
  <tr><td>2</td><td>Read the drawing</td><td>Every sheet and the PDF's text layer, in one pass: every length, diameter, radius, angle, count and note — bracketed ones and the title block (part name, material, mass) included. Repeated features are counted in each view that shows them.</td></tr>
  <tr><td>2a</td><td>Draft angle</td><td>A plastic or cast part must have one. The angle comes from the prompt, else from the sheet, else the engine asks the user in the chat. No answer in 15 minutes: 1° for plastic, 2° for a casting, and the report says it was assumed.</td></tr>
  <tr><td>3</td><td>Write the script</td><td>One named parameter per called-out dimension. Outlines are built with their radii, never as straight-line approximations. The draft is applied to the outside and to the hollow.</td></tr>
  <tr><td>3a</td><td>No sharp edges</td><td>Every edge the sheet does not dimension gets the minimum radius, in the order section 6 describes.</td></tr>
  <tr><td>4</td><td>One build, with the drawing's numbers</td><td><code>build-cli model.dsl --expect=WxDxH --expect-holes=… --min-radius=… --measure --volume</code>. The run exits with an error and names what is wrong when a gate fails (section 9); the script is fixed and built again until it passes.</td></tr>
  <tr><td>4a</td><td>Dimension report</td><td>One row per callout: the drawing's value, the model's, how the model's value is known and where the solid has it. A row that would read “missing” is a feature not yet built — back to step 3.</td></tr>
  <tr><td>5</td><td>Push — once</td><td>The model and its report go to the browser. The backend refuses the push while the report is absent or incomplete.</td></tr>
  <tr><td>6</td><td>Target</td><td>The part's name and overall size, mass and material are recorded for the Dimensions check and the library.</td></tr>
  <tr><td>7</td><td>Done</td><td>The request is closed. The backend files the script, the drawing sheets, the target, the report and a notes file in the reference library.</td></tr>
  </tbody>
</table>

<div class="note keep">
  <p><b>Worked example — relay enclosure top box (drawing 2A040114B004, ABS).</b> The sheet gives 52 × 100 × 20 mm overall, a 3 mm wall, <code>(1.5°)</code> of draft in one section, a 2 mm lip broken for 25 mm on one end, two Ø8.5 bosses for M5 inserts, eight ribs, nine grip grooves 0.2 deep on each long side and a raised logo.</p>
  <p>The model's build run reports 52.00 × 100.00 × 20.30 mm (the 0.30 is the logo), two R2.5 holes, 26 flat faces leaning 1.5° from Z and four corner cones of that half-angle, volume 29,680 mm³. Every undimensioned edge carries the minimum radius; 319 of 1,237 edges are still sharp, all of them on the grooves and the logo, which are smaller than any round. The report has 36 rows and one mismatch: the sheet's stated mass of 26 g against 30.9 g from its own dimensions in ABS.</p>
</div>

${h1(6)}
<p class="lead">The engine's standing instructions hold the project's modelling rules. These are the ones that shape every part.</p>

<table>
  <thead><tr><th style="width:24%">Rule</th><th>What it means</th><th style="width:30%">How it is enforced</th></tr></thead>
  <tbody>
  <tr><td>Accuracy over speed</td><td>A 2D → 3D build has no time budget for matching the drawing.</td><td>The task says so; the gates must pass before the push.</td></tr>
  <tr><td>Account for every callout</td><td>A dimension, note or dashed line that maps to no face of the model is a missing feature — bracketed and section-only numbers included.</td><td>One report row per callout; a “missing” row blocks the push.</td></tr>
  <tr><td>Count repeated features</td><td>Grooves, ribs, holes, teeth are counted in every view that shows them.</td><td><code>--expect-holes</code>; the count in <code>--measure</code>.</td></tr>
  <tr><td>A draft angle is geometry</td><td>An angle on one wall of a moulded or cast part applies to every wall along the pull direction, outside and inside.</td><td><code>--measure</code> prints the tilted faces; the report marks the row “on the solid”.</td></tr>
  <tr><td>Plastic and cast parts always have draft</td><td>Prompt, then sheet, then ask the user.</td><td>Step 2a; the ask / answer hold.</td></tr>
  <tr><td>No sharp edges</td><td>Every edge the sheet leaves undimensioned gets a minimum radius — 0.5 mm unless a general note or the prompt gives another.</td><td><code>--min-radius</code> gate; the Report shows the count.</td></tr>
  <tr><td>Fillet or chamfer, as drawn</td><td>Inside corners and all edges of castings are fillets; machined outer edges, lead-ins and thread ends are chamfers. A callout always wins.</td><td>Each R and C callout maps to one feature in the script.</td></tr>
  <tr><td>Holes, gaps and outlines as drawn</td><td>Every closed curve is classified before building; profiles follow the drawn arcs.</td><td>Outline comparison of model and drawing.</td></tr>
  <tr><td>One push, and it is final</td><td>Everything that improves the model happens before the push.</td><td>The backend refuses later pushes.</td></tr>
  </tbody>
</table>

<h2>Draft angle</h2>
<p><code>draft(shape, { angle, direction, neutral })</code> tilts the walls of a shape about the plane at <code>neutral</code> along <code>direction</code>. The cross-section at that plane stays as built — that is where the drawing's size holds, usually the parting plane or open face — and a positive angle makes the shape narrower towards +direction. The hollow is drafted with the same angle about the same plane, so the wall keeps its thickness at every height. A feature cut “0.2 deep” into a drafted wall leans with the wall.</p>

<h2>No sharp edges — the minimum radius</h2>
<p><code>fillet(part, RMIN, "break")</code> rounds every sharp edge of a part that has room for it: at RMIN where there is room, at half of RMIN where the faces beside the edge are narrow (the tip of a thin rib), and not at all on a step smaller than that — a 0.2 deep groove, raised lettering. It never fails a build and never touches a radius the script made itself. An edge with a callout keeps its callout.</p>
<p>The order of operations matters, and it is the order a part is made in:</p>
<ol class="keep">
  <li>Each <b>simple solid</b> is rounded before it is joined or cut — the outside block (plan corners, draft, top edge, parting edge), then a lip or flange.</li>
  <li>The <b>hollow is one solid</b> — the cavity minus its ribs, bosses and webs, plus a slab under the open face — and all its edges are rounded in one operation.</li>
  <li>Features <b>smaller than the radius</b> are added after the solid's own edges are round.</li>
  <li><b>One cut</b> takes the hollow out of the outside.</li>
  <li><b>One last pass</b> rounds the edges that cut made.</li>
</ol>
<p>Chart 8 of the Flow Charts shows this order and how the pass decides, edge by edge.</p>

${h1(7)}
<p class="lead">A model is a flat script: one assignment per line, no loops, no functions, ending with the shape. Millimetres, Z up.</p>

<div class="two">
<div>
<pre>W = Param.number("Width 60", 60, 40, 100, 0.5)
L = Param.number("Length 40", 40, 20, 80, 0.5)
T = Param.number("Thickness 10", 10, 4, 20, 0.5)
D = Param.number("Hole dia 8", 8, 3, 12, 0.1)
RMIN = Param.number("Minimum edge radius 0.5",
                    0.5, 0.2, 1, 0.05)
plate = box(W, L, T)
plate = subtract(plate,
  translate(cylinder(T + 2, D / 2), 15, 0, -1))
plate = subtract(plate,
  translate(cylinder(T + 2, D / 2), -15, 0, -1))
plate = fillet(plate, RMIN, "break")
plate = color(plate, "#8a9099", "steelPlate")
plate</pre>
<p class="cap">A plate with two holes, every edge rounded.</p>
</div>
<div>
<pre>ROOT SIZE: 60.00 x 40.00 x 10.00 mm  (W x D x H)
DIMENSION CHECK PASSED (±0.5 mm)
HOLE CHECK PASSED
  ok   R4     expected   2   found   2
VOLUME: 22965.7 mm3
SHARP EDGE CHECK PASSED (minimum radius R0.5)
  ok   no edge of this solid is sharp (62 edges)
MEASURED on the built solid (radius x how many):
  cylindrical faces   R4x2, R0.5x12
  spherical faces     R0.5x8
  flat faces at X     -30, 30
  flat faces at Y     -20, 20
  flat faces at Z     0, 10
  sharp edges         0 of 62</pre>
<p class="cap">What build-cli prints for it (shortened).</p>
</div>
</div>

<table>
  <thead><tr><th style="width:20%">Group</th><th>Operations</th></tr></thead>
  <tbody>
  <tr><td>Primitives</td><td><code>box</code> (centred in X and Y, base at z = 0) · <code>cylinder(height, radius)</code>, also a frustum · <code>sphere</code></td></tr>
  <tr><td>Sketches</td><td>line · arc · circle · rectangle · polygon · rounded polygon (corner points with their radii) · spline — on the xy, xz or yz plane</td></tr>
  <tr><td>Sketch → solid</td><td><code>extrude</code> · <code>revolve</code> (full or through an angle) · <code>loft</code> · <code>sweep</code> · <code>surfaceLoft</code> · <code>helix</code></td></tr>
  <tr><td>Booleans</td><td><code>union</code> · <code>subtract</code> · <code>intersect</code></td></tr>
  <tr><td>Edges and walls</td><td><code>fillet</code> in four forms — every edge, the edges inside a region, several radii in one operation, the “break” pass · <code>chamfer</code> · <code>draft</code></td></tr>
  <tr><td>Features</td><td><code>hole</code> · <code>counterbore</code> · <code>countersink</code> · <code>slot</code> · <code>arcSlot</code> · <code>pocket</code> · <code>boss</code> · <code>rib</code> · <code>shell</code> · <code>offset</code> · <code>thread</code></td></tr>
  <tr><td>Patterns</td><td><code>circularPattern</code> · <code>linearPattern</code> · <code>mirror</code></td></tr>
  <tr><td>Transforms</td><td><code>translate</code> · <code>rotateX</code> · <code>rotateY</code> · <code>rotateZ</code> · <code>scale</code></td></tr>
  <tr><td>Structure</td><td><code>Param.number(label, value, min, max, step)</code> · <code>color(shape, hex, materialLabel)</code> · <code>body</code> · <code>assembly</code></td></tr>
  </tbody>
</table>
<p><b>Parameters become sliders.</b> Every <code>Param.number</code> appears in the PARAMS panel; moving one rebuilds only the steps that depend on it. <b>A colour is a part.</b> Each <code>color()</code> call makes one named, selectable part, and its label picks the material the viewer renders — steel, cast alloy, rubber, glass, plastic.</p>

${h1(8)}
<div class="fig">${figPipeline}</div>
<p class="cap">Figure 3 · From script to solid. Chart 6 of the Flow Charts shows where the build can stop.</p>
<p>The kernel is <b>OpenCascade</b> — the boundary-representation (B-Rep) kernel that FreeCAD is built on — compiled to WebAssembly. A B-Rep solid is exact: its faces are true planes, cylinders, cones, spheres and free-form surfaces, which is why it can be measured, filleted and exported to STEP.</p>
<ul>
  <li><b>Executor</b> — runs the script and collects its parameters. A script error stops here, with its line.</li>
  <li><b>Node tree</b> — one node per operation. Nothing is built yet, so a parameter change can re-use the nodes it does not affect.</li>
  <li><b>Evaluator and kernel</b> — each node becomes one kernel operation. After every union or cut the result is checked: a result larger than its inputs, or empty, is refused rather than passed on.</li>
  <li><b>Kernel notes</b> — when an operation cannot be done as written (an edge that could not be rounded, a draft that could not be tilted, a shell that failed), the kernel says so instead of silently returning something else. In the app this is a message on screen; in <code>build-cli</code> it is the line <code>NOT AS WRITTEN</code>, which fails the build.</li>
  <li><b>Mesh and topology</b> — the solid is triangulated for the screen with facets sized to the part, and every face, edge and vertex gets a stable name, so a selection survives a dimension change.</li>
  <li><b>Model facts</b> — read off the solid, not off the script: the radius of every round face and circular edge, the position of every flat face along X, Y and Z, the faces that lean (a draft), volume, and how many edges are still sharp and how much room the roomiest of them has.</li>
</ul>
<p>The same code runs in two places: in the browser, inside a Web Worker so the screen stays responsive, and in Node, for <code>build-cli</code>, the backend's script check and the MCP server's <code>validate_cad</code>.</p>

${h1(9)}
<p class="lead">A clean build and a good-looking render do not prove a model is right. These are the checks that do.</p>
<table>
  <thead><tr><th style="width:24%">Check</th><th>What it catches</th><th style="width:26%">Where</th></tr></thead>
  <tbody>
  <tr><td>Script validation</td><td>A script that does not run: unknown names, bad arguments, structure.</td><td><code>validate_cad</code>, the DSL validator</td></tr>
  <tr><td>Every part builds</td><td>A part that is EMPTY, FAILED or FLOATING (touching nothing).</td><td><code>build-cli</code></td></tr>
  <tr><td>Overall size</td><td>The built solid against the drawing's W × D × H, within ±0.5 mm per axis.</td><td><code>--expect=WxDxH</code></td></tr>
  <tr><td>Hole counts</td><td>A missing or extra hole: cylindrical faces counted by radius. Overall size cannot see a missing hole.</td><td><code>--expect-holes=R3x8,R4x8</code></td></tr>
  <tr><td>Sharp edges</td><td>An edge still sharp that has room for a round. A step too small for any round is not a failure.</td><td><code>--min-radius=0.5</code></td></tr>
  <tr><td>Built as written</td><td>Anything the kernel could not do as the script asked.</td><td><code>NOT AS WRITTEN</code> fails the build</td></tr>
  <tr><td>Volume</td><td>A shape with the right bounding box and the wrong substance — a ribbon where a wire should be.</td><td><code>--volume</code></td></tr>
  <tr><td>Measured facts</td><td>Radii, flat-face positions, tilted faces, sharp-edge count, for the report.</td><td><code>--measure</code></td></tr>
  <tr><td>Shape and outline</td><td>A part that measures right and has the wrong form.</td><td><code>render-cli</code>, <code>silhouette-cli</code>, <code>profile-cli</code></td></tr>
  <tr><td>Push gate</td><td>A 2D → 3D model whose report is not written, or lists a callout as missing.</td><td>backend, <code>POST /api/preview</code> → 409</td></tr>
  <tr><td>Script check</td><td>A script read from a STEP that does not rebuild to that STEP's volume and size.</td><td>backend, <code>script-check.ts</code></td></tr>
  <tr><td>The app's own measurement</td><td>A report row whose two figures differ, whatever status the engine wrote.</td><td>Report window (section 10)</td></tr>
  </tbody>
</table>
<p>When a gate fails, <code>build-cli</code> exits with an error and says what is wrong: which axis is off and by how much, which hole radius has the wrong count, where the sharp edges are, which edges could not be rounded. The engine fixes the script and runs the build again.</p>

${h1(10)}
<p class="lead">The Report button in the top bar shows the drawing and the model side by side, and every callout of the drawing against the model.</p>
<div class="two">
<div>
<h3>What the report holds</h3>
<ul>
  <li><b>2D drawing</b> — the sheet as given, part name, overall size, material, weight, the number of callouts read.</li>
  <li><b>3D model</b> — what the app measures on the built solid: size, volume, surface area, weight, every radius, flat-face positions, tilted faces, sharp edges, and the parameters as they stand.</li>
  <li><b>Drawing against model</b> — one row per callout: the drawing's value, the model's, the difference, the result and how the row is known.</li>
  <li><b>The verdict</b> — “N of M dimensions do not match the drawing”, or that all agree.</li>
</ul>
</div>
<div>
<h3>How a row is known</h3>
<table style="margin-top:0">
  <tbody>
  <tr><td style="width:34%">Measured</td><td>The kernel measured it on the solid at a known place: the overall size, the distance between two named flat faces, a hole in the callout's count.</td></tr>
  <tr><td>On the solid</td><td>A face or edge of that radius or angle exists; it is not said where.</td></tr>
  <tr><td>Parameter</td><td>A parameter of the script holds it — the PARAMS value as it stands now.</td></tr>
  <tr><td>Engine</td><td>Stated by the engine from its reading of the drawing; not confirmed by a measurement.</td></tr>
  </tbody>
</table>
</div>
</div>
<p>A row the engine marked “ok” whose own two figures differ is shown as a mismatch, and so is a row whose named faces measure something else. Editing a parameter shows at once as a mismatch against the drawing.</p>
<p><b>Report ▸ Download PDF</b> produces the same as a document: the verdict, the drawing's sheets beside four pictures of the model, both sets of figures, the comparison table and the parameters. <b>Report ▸ View report</b> opens it on screen, where the table can be taken as CSV and the model compared with a drawing. For a 2D → 3D build the report is written by the engine before its push and stored with the model as <code>report.json</code>.</p>

${h1(11)}
<p class="lead">Everything the project has built is kept, one folder per object, so the same part is never built twice and a lesson learned once stays learned.</p>
<pre>backend/assets/references/
├── INDEX.md                  one row per folder: name, aliases, what it is
├── categories.json · training-manifest.json
└── relay-enclosure-top-box/
    ├── cad/relay-enclosure-top-box.dsl     the model script — always the latest
    ├── image/…-1.jpg (+ .txt)              the drawing it was built from, with its text layer
    ├── target.json                         name, overall size, mass, material
    ├── report.json                         the dimension report
    ├── SKILL.md                            how to show it · revision history · what went wrong before
    └── previous/                           earlier scripts, kept when one is replaced</pre>
<h2>How a request is matched to the library</h2>
<table>
  <thead><tr><th style="width:22%">Request</th><th>Rule</th><th style="width:30%">Result</th></tr></thead>
  <tbody>
  <tr><td>Text prompt</td><td>The object named in the prompt must match a <b>folder name</b> at about 80 %: the prompt's words are a leading subset of the folder's words. One shared word is not a match — “bike engine” is not “royal enfield”.</td><td>Hit: the stored model is shown as it is, or edited if the prompt asks for a change. No hit: research and build new.</td></tr>
  <tr><td>Drawing</td><td>The upload is compared with every stored drawing by <b>content</b>: an identical file hash is the same drawing; the same pixel size with different bytes is a likely match that the engine confirms by looking.</td><td>Match: the stored model is the starting point. No match: built from the drawing alone.</td></tr>
  </tbody>
</table>
<p><b>Saving is automatic.</b> A model built from a drawing is filed by the backend when its run ends, under the part name from the title block. A model built from a text prompt is stored by the engine in the minute after it is delivered. When a stored model is improved, the new script replaces the old one and the notes file gains a revision entry — the geometry is replaced, the knowledge is kept.</p>

${h1(12)}
<h2>Export</h2>
<table>
  <thead><tr><th style="width:22%">Format</th><th>What is written</th></tr></thead>
  <tbody>
  <tr><td>STEP / STP</td><td>ISO 10303, the universal CAD interchange format, from the exact solid.</td></tr>
  <tr><td>STL</td><td>A triangle mesh, for 3D printing.</td></tr>
  <tr><td>BREP · IGES</td><td>OpenCascade's native format; the older interchange format.</td></tr>
  <tr><td>FCStd</td><td>A FreeCAD document of editable Part objects — boxes, cylinders, fuses and cuts.</td></tr>
  <tr><td>Parametric</td><td>A FreeCAD <b>Part Design</b> feature tree, written by the BNC CAD kernel from the model's own script: Pad, Pocket, Revolution, Groove, PolarPattern and Fillet features, every sketch fully constrained, one feature per real feature of the part.</td></tr>
  <tr><td>2D Drawing</td><td>A multi-view engineering drawing as PDF.</td></tr>
  </tbody>
</table>
<h2>Import STEP — a STEP becomes editable</h2>
<p>A STEP file has no history. When one is imported, the solid is shown at once; the backend then reads its features back out of the solid and returns them as a script with the dimensions as parameters (<code>POST /api/import/step-script</code>). The script is built once in the app's own kernel and used only if it rebuilds to the STEP's volume and size; otherwise the part stays fixed geometry.</p>
<h2>Parametric menu</h2>
<ul>
  <li><b>Convert imported STEP · STEP file → Parametric · 2D drawing → Parametric</b> — straight to a Part Design document.</li>
  <li><b>Check against 2D drawing…</b> — the drawing check: the model on screen (with its parameters as they stand) and a drawing go to the ARC engine, which lists the drawing's callouts, holds each against the script, corrects only what differs, and pushes the corrected model with the comparison. “Compare only” reports what differs and changes nothing.</li>
  <li><b>Load standards file…</b> — a modelling standard: a Markdown file with a settings block that names features, sketches and parameters and says what a finished file must satisfy. It applies to every conversion and is handed to the engine with every request.</li>
</ul>
<h2>Converter tab</h2>
<p>STL → STEP: an uploaded mesh is welded, its flat regions found and rebuilt as faces with their holes, and written as a B-Rep STEP solid. A curved or organic mesh comes out as a simplified faceted solid.</p>

${h1(13)}
<table>
  <thead><tr><th style="width:17%">Area</th><th style="width:22%">Control</th><th>What it does</th></tr></thead>
  <tbody>
  <tr><td rowspan="8">Top bar</td><td>Undo</td><td>Returns to the model before the last push.</td></tr>
  <tr><td>ARC badge</td><td>Shows whether the ARC worker is live, building, or missing its login.</td></tr>
  <tr><td>Engine badge</td><td>Cloud or Local — whether the AI engine may call a provider.</td></tr>
  <tr><td>Export ▾</td><td>The eight formats of section 12.</td></tr>
  <tr><td>Import STEP</td><td>Opens a STEP file and makes it editable.</td></tr>
  <tr><td>Parametric ▾</td><td>Conversions to Part Design, the drawing check, the standards file.</td></tr>
  <tr><td>Report ▾</td><td>Download PDF · View report. Available whenever a model is on screen.</td></tr>
  <tr><td>Settings</td><td>Provider, API key and model for the AI engine.</td></tr>
  <tr><td rowspan="7">Left panel</td><td>Tree</td><td>The feature tree of the model: parts and operations.</td></tr>
  <tr><td>Code</td><td>The model script, editable; Run rebuilds it.</td></tr>
  <tr><td>Params</td><td>Every parameter of the script as a slider.</td></tr>
  <tr><td>DFM</td><td>Design-for-manufacture findings for plastic, resin or metal, by severity.</td></tr>
  <tr><td>Edit</td><td>Direct edits to a selected part.</td></tr>
  <tr><td>Image Generate</td><td>Pictures of the model from several angles, which can be sent to the chat with a reference photo for a verify-and-correct pass.</td></tr>
  <tr><td>Training</td><td>Upload training and validation photographs of an object; a new category is registered without a restart.</td></tr>
  <tr><td>Centre</td><td>3D viewer</td><td>Orbit, zoom, view cube; select faces, edges and vertices; measure; per-part properties; the Dimensions card (size, volume, weight against the reference numbers).</td></tr>
  <tr><td rowspan="3">Right panel</td><td>AI Chat</td><td>The prompt box. Engine: AI or ARC. Effort: medium, high, xhigh. Attach images or a PDF. Shows the engine's progress and its one question.</td></tr>
  <tr><td>Converter</td><td>STL → STEP.</td></tr>
  <tr><td>DFM</td><td>Injection-moulding analysis with material profiles and a score.</td></tr>
  </tbody>
</table>
<p>The look of the application is the “Nemi LMM” theme: one green ramp on black, Space Grotesk and IBM Plex Mono, square corners. This guide uses the same palette and typefaces.</p>

${h1(14)}
<h2>HTTP routes of the backend — 46</h2>
<table>
  <thead><tr><th style="width:23%">Group</th><th style="width:7%">No.</th><th>Routes</th></tr></thead>
  <tbody>
  <tr><td>Health and engine</td><td>3</td><td><code>GET /api/health</code> · <code>GET /api/engine/status</code> · <code>POST /api/engine/mode</code></td></tr>
  <tr><td>Generation (AI engine)</td><td>5</td><td><code>POST /api/generate</code> · <code>/api/modify</code> · <code>/api/generate-image</code> · <code>/api/cq-exec</code> · <code>/api/test-provider</code></td></tr>
  <tr><td>Live preview</td><td>7</td><td><code>GET /api/preview/stream</code> · <code>/status</code> · <code>/latest</code> · <code>/target</code> · <code>POST /api/preview</code> · <code>/preview/target</code> · <code>/preview/undo</code></td></tr>
  <tr><td>ARC request queue</td><td>11</td><td><code>POST /api/mcp-request</code> · <code>GET …/next</code> · <code>…/wait</code> · <code>…/:id</code> · <code>POST …/:id/ack</code> · <code>…/:id/done</code> · <code>…/:id/question</code> · <code>GET</code> and <code>POST …/:id/answer</code> · <code>GET /api/mcp-requests/status</code> · <code>POST /api/mcp-requests/cancel</code></td></tr>
  <tr><td>ARC worker</td><td>2</td><td><code>GET /api/worker/status</code> · <code>POST /api/worker/enabled</code></td></tr>
  <tr><td>Reference parts and sheets</td><td>6</td><td><code>GET /api/reference-parts</code> · <code>/:file</code> · <code>/:category/:file</code> · <code>POST /api/reference-parts/combine</code> · <code>GET /api/preview-temp/:file</code> · <code>GET /api/reference-sheet/:slug/:file</code></td></tr>
  <tr><td>Import, export, standards</td><td>6</td><td><code>POST /api/import/step-script</code> · <code>POST /api/export/parametric</code> · <code>GET /api/export/parametric/status</code> · <code>GET</code>, <code>POST</code>, <code>DELETE /api/standards</code></td></tr>
  <tr><td>Training</td><td>6</td><td><code>POST /api/training/upload</code> · <code>GET /api/training/objects</code> · <code>/categories</code> · <code>/:slug/thumb</code> · <code>POST /:slug/validate</code> · <code>DELETE /:slug</code></td></tr>
  </tbody>
</table>

<h2>MCP tools of the engine — 7</h2>
<table>
  <thead><tr><th style="width:30%">Tool</th><th>Purpose</th></tr></thead>
  <tbody>
  <tr><td><code>get_dsl_reference</code></td><td>Returns the full reference of the modelling language.</td></tr>
  <tr><td><code>validate_cad</code></td><td>Builds a script without writing a file; reports solids, named parts, bodies and parameters.</td></tr>
  <tr><td><code>preview_in_browser</code></td><td>Pushes a model to every open browser tab.</td></tr>
  <tr><td><code>export_fcstd</code></td><td>Writes an editable FreeCAD document to disk.</td></tr>
  <tr><td><code>get_pending_request</code></td><td>Claims the oldest queued request — for a hand-run session; blocked for the auto worker.</td></tr>
  <tr><td><code>mark_request_claimed</code></td><td>Tells the user's chat that the request was accepted and is being built.</td></tr>
  <tr><td><code>mark_request_done</code></td><td>Closes the request, or reports why it could not be built.</td></tr>
  </tbody>
</table>

<h2>Command-line tools</h2>
<p>Run from the repository root as <code>npx tsx reverse-cad/mcp-server/src/&lt;tool&gt; …</code>. They use the same kernel code as the browser.</p>
<table>
  <thead><tr><th style="width:23%">Tool</th><th>What it does</th></tr></thead>
  <tbody>
  <tr><td><code>build-cli.ts</code></td><td>Builds a script and gates it: <code>--expect</code>, <code>--expect-holes</code>, <code>--min-radius</code>, <code>--volume</code>, <code>--faces</code>, <code>--measure</code>. The main check of every build.</td></tr>
  <tr><td><code>validate-cli.ts</code></td><td>Runs a script and prints a one-line summary or its error.</td></tr>
  <tr><td><code>sharp-cli.mts</code></td><td>Where the edges of a built model are still sharp, counted per box given.</td></tr>
  <tr><td><code>render-cli.ts</code></td><td>Writes the built mesh as an OBJ file, to look at the model offline.</td></tr>
  <tr><td><code>silhouette-cli.ts</code> · <code>profile-cli.ts</code></td><td>The front outline of a model; the axial profile of a revolved one — to compare with the drawing's outline.</td></tr>
  <tr><td><code>time-ops.mts</code> · <code>time-parts.ts</code> · <code>fold-cli.ts</code></td><td>Where a build's time goes: per kernel operation, per part, and the merged-solid union.</td></tr>
  <tr><td><code>step-cli.ts</code> · <code>fcstd-cli.ts</code> · <code>parametric-cli.ts</code></td><td>Headless export of a script to STEP, to FCStd, and to a Part Design document.</td></tr>
  <tr><td><code>ask-cli.ts</code></td><td>Puts the engine's one question into the user's chat and waits for the answer.</td></tr>
  <tr><td><code>occt-names.mts</code></td><td>Lists which OpenCascade classes this build of the kernel has.</td></tr>
  <tr><td><code>frontend/scripts/occt-check.ts</code></td><td>Builds every named part of a stored model and reports each one's result and bounding box.</td></tr>
  </tbody>
</table>

${h1(15)}
<h2>Where things live</h2>
<pre>reverse-cad/
├── backend/
│   ├── src/index.ts                        the 46 routes, the preview stream, the push gate
│   ├── src/mcp-queue.ts · mcp-worker.ts    the request queue · the auto worker and its task text
│   ├── src/ask.ts · drawing-check.ts       the question hold · the report and the drawing check
│   ├── src/reference-folders.ts            a text prompt matched to a library folder
│   ├── src/reference-image-match.ts        an uploaded drawing matched to a stored drawing
│   ├── src/reference-save.ts               auto-save of drawing builds
│   ├── src/script-check.ts                 a script built once in the app's kernel
│   ├── src/parametric-export.ts · standards.ts
│   ├── src/dsl-spec.ts                     the language reference
│   ├── src/llm/                            the nine provider back-ends
│   ├── src/dsl/ · src/kernel/              the script compiler and the Node kernel
│   ├── src/cad/ · src/cfl/ · src/rag/      part planning, generators, component library, embeddings
│   ├── worker/ARC_WORKER_PROMPT.md         the engine's standing instructions
│   ├── tools/parametric/arc_parametric.py  Part Design export and STEP read-back
│   └── assets/references/ · standards/     the library · the modelling standards
├── frontend/src/
│   ├── App.tsx · api.ts · styles.css       the application shell, its calls, its theme
│   ├── cad/dsl.ts · executor.ts · evaluate.ts   the language, its runner, the evaluator
│   ├── cad/kernel/occt/ops.ts              the geometry kernel (browser and Node)
│   ├── cad/model-facts.ts                  what the solid has
│   ├── cad/dimension-report.ts             the report's rows and verdict
│   ├── cad/export/                         exports and the report PDF
│   ├── cad/topology/ · cad/regen/          stable naming · partial rebuild
│   ├── reconstruct/                        STEP → script, in the browser
│   └── components/                         Viewer, ChatPanel, ReportPanel, the menus and panels
├── mcp-server/src/server.ts                the seven MCP tools
├── mcp-server/src/*-cli.ts                 the command-line tools
└── docs/pdf-source/                        the sources of this guide and of the Flow Charts</pre>
<h2>What it is built with</h2>
<div class="two">
<div>
<h3>Technology</h3>
<table style="margin-top:0">
  <tbody>
  <tr><td style="width:36%">Languages</td><td>TypeScript throughout; Python for the parametric converter</td></tr>
  <tr><td>Frontend</td><td>React 18.3 · Vite · Three.js 0.169 · react-three-fiber 8 · drei 9 · lucide icons</td></tr>
  <tr><td>Kernel</td><td>opencascade.js 2.0 (beta) · a mesh fallback kernel (three-bvh-csg)</td></tr>
  <tr><td>Documents</td><td>jsPDF 4 (report PDF) · pdf.js 4 (reading uploaded PDFs)</td></tr>
  <tr><td>Backend</td><td>Node.js (v24 on this machine) · Express 4 · tsx · dotenv</td></tr>
  <tr><td>AI</td><td>Anthropic SDK · local embeddings (transformers.js) · Claude Code CLI for the ARC engine</td></tr>
  <tr><td>MCP</td><td>Model Context Protocol SDK 1.12 · zod</td></tr>
  <tr><td>Storage</td><td>Files on disk; an optional PostgreSQL client</td></tr>
  <tr><td>CAD back end</td><td>BNC CAD (FreeCAD-based) command line</td></tr>
  <tr><td>Tests</td><td>Vitest</td></tr>
  </tbody>
</table>
</div>
<div>
<h3>Size of the code</h3>
<table style="margin-top:0">
  <thead><tr><th>Part</th><th>Files</th><th>Lines</th><th>Tests</th></tr></thead>
  <tbody>
  <tr><td>Backend</td><td>183</td><td>38,932</td><td>70</td></tr>
  <tr><td>Frontend</td><td>136</td><td>34,206</td><td>32</td></tr>
  <tr><td>MCP server + tools</td><td>19</td><td>1,525</td><td>—</td></tr>
  <tr><td>Parametric converter (Python)</td><td>1</td><td>6,740</td><td>—</td></tr>
  </tbody>
</table>
<p style="font-size:8.4pt;color:${C.ink2}">Files and lines are TypeScript sources; “Tests” counts test and benchmark files. The largest single files are the kernel (<code>ops.ts</code>, 3,882 lines), the viewer (3,595) and the application shell (3,290).</p>
</div>
</div>

${h1(16)}
<div class="two">
<div>
<h3>Start</h3>
<pre>cd reverse-cad/backend
npm install
npm run dev        # http://localhost:4001

cd reverse-cad/frontend
npm install
npm run dev        # http://localhost:5174</pre>
<p>The frontend forwards <code>/api</code> to the backend. For the ARC engine, Claude Code must be logged in on the machine once (<code>claude</code>, then <code>/login</code>), or a token placed in <code>backend/.env</code>. The ARC badge in the top bar and <code>GET /api/worker/status</code> say whether the worker is ready.</p>
</div>
<div>
<h3>Check</h3>
<pre>cd reverse-cad/frontend &amp;&amp; npm test
cd reverse-cad/backend  &amp;&amp; npm test

# one model against its drawing's numbers
npx tsx reverse-cad/mcp-server/src/build-cli.ts \\
  model.dsl --expect=52x100x20.3 \\
  --expect-holes=R2.5x2 --min-radius=0.5 \\
  --measure --volume</pre>
</div>
</div>
<h2>Settings — <code>backend/.env</code></h2>
<table>
  <thead><tr><th style="width:33%">Setting</th><th style="width:17%">Default</th><th>Meaning</th></tr></thead>
  <tbody>
  <tr><td><code>PORT</code></td><td>4001</td><td>The backend's port.</td></tr>
  <tr><td><code>ANTHROPIC_API_KEY</code> and the other provider keys</td><td>none</td><td>Enable the AI engine's cloud providers. With none, the AI engine runs in Local / Mock mode.</td></tr>
  <tr><td><code>LLM_PROVIDER</code> · <code>LLM_MODEL</code></td><td>auto</td><td>Force a provider or a model for the AI engine.</td></tr>
  <tr><td><code>CLAUDE_CODE_OAUTH_TOKEN</code></td><td>none</td><td>A Claude Code login for the ARC engine, instead of an interactive login.</td></tr>
  <tr><td><code>ARC_AUTO_WORKER</code></td><td>on</td><td><code>0</code> turns the auto worker off; requests can then be claimed by hand.</td></tr>
  <tr><td><code>ARC_WORKER_MAX_TURNS</code></td><td>150</td><td>The most steps one run may take.</td></tr>
  <tr><td><code>ARC_WORKER_TIMEOUT_MS</code></td><td>30 min</td><td>The longest one run may last (a held question does not count).</td></tr>
  <tr><td><code>ARC_WORKER_MODEL</code></td><td>Claude Code's own</td><td>The model the engine runs on.</td></tr>
  <tr><td><code>ARC_PREEMPT</code></td><td>on</td><td>A new request ends the run in flight.</td></tr>
  <tr><td><code>ARC_POST_DONE_GRACE_MS</code></td><td>60 s</td><td>Time a finished run has to store its files.</td></tr>
  <tr><td><code>ARC_REFINE_AFTER_DONE</code></td><td>off</td><td><code>1</code> allows further pushes after “done”.</td></tr>
  <tr><td><code>ARC_ASK_TIMEOUT_MIN</code></td><td>15</td><td>How long a question waits for its answer.</td></tr>
  <tr><td><code>ARC_CLAIM_TTL_MS</code></td><td>35 min</td><td>When a claim made by hand is handed back.</td></tr>
  <tr><td><code>BNC_CAD_CMD</code></td><td>the installed path</td><td>The BNC CAD command line, for parametric export and STEP read-back.</td></tr>
  <tr><td><code>DATABASE_URL</code></td><td>none</td><td>An optional PostgreSQL database.</td></tr>
  </tbody>
</table>

${h1(17)}
<h2>Tests</h2>
<table>
  <thead><tr><th style="width:20%">Suite</th><th style="width:14%">Files</th><th style="width:14%">Tests</th><th>Result on ${date}</th></tr></thead>
  <tbody>
  <tr><td>Frontend</td><td>32</td><td>364</td><td>All pass. Includes the kernel run for real: draft, the edge-rounding pass, lofts and sweeps, the report and its PDF.</td></tr>
  <tr><td>Backend</td><td>66</td><td>1,417</td><td>1,385 pass, 28 skipped, 4 fail. The four are outside the modelling path: two provider-retry tests written before a later change to that provider, and two that load a kernel package not installed in this checkout.</td></tr>
  </tbody>
</table>

<h2>Things to keep in mind</h2>
<table>
  <thead><tr><th style="width:30%">Point</th><th>Detail</th></tr></thead>
  <tbody>
  <tr><td>One request at a time</td><td>The ARC worker builds one request; a new one ends the run in flight.</td></tr>
  <tr><td>A push needs an open tab</td><td>A model is delivered to the tabs that are open. A push that reaches no tab is not replayed later.</td></tr>
  <tr><td>Stored models and newer rules</td><td>Models stored before a rule existed are not re-worked in bulk. The draft and minimum-radius rules apply to new builds, and to a stored model when its drawing is built again.</td></tr>
  <tr><td>Features smaller than the radius</td><td>A 0.2 deep groove or raised lettering stays sharp: no round fits it. The report says how many such edges there are.</td></tr>
  <tr><td>Two checkouts</td><td>The engine's MCP server is started from the path in <code>.mcp.json</code>, which today points at a second copy of the repository. Its script validator is that copy's: a brand-new function name would be refused there, while new arguments to existing functions pass.</td></tr>
  <tr><td>Scripts run in the page</td><td>The browser runs a model script directly. That is right for a local engineering tool; a hosted, multi-user deployment would need a sandbox.</td></tr>
  <tr><td>STEP read-back</td><td>A STEP becomes a script of recognised features. Free-form parts may stay fixed geometry.</td></tr>
  <tr><td>Build time</td><td>A fully rounded moulded part takes about a minute to build and check. Accuracy is preferred to speed by decision.</td></tr>
  <tr><td>The repository README</td><td>Its opening sections describe an early prototype; its later sections (Report, Draft angle, No sharp edges, Parametric) are current.</td></tr>
  </tbody>
</table>

${h1(18)}
<table>
  <tbody>
  <tr><td style="width:22%">B-Rep</td><td>Boundary representation: a solid described by its exact faces, edges and vertices — not by triangles.</td></tr>
  <tr><td>Callout</td><td>Any dimension, note or symbol on a drawing that states a size, a count or a requirement.</td></tr>
  <tr><td>Chamfer · fillet</td><td>A flat bevel across an edge · a rounded edge.</td></tr>
  <tr><td>Draft angle</td><td>The small tilt of the walls of a moulded or cast part that lets it leave the tool.</td></tr>
  <tr><td>DSL</td><td>Domain-specific language — here, the modelling script of section 7.</td></tr>
  <tr><td>FCStd</td><td>The FreeCAD document format. “Part Design” is its feature-tree workbench.</td></tr>
  <tr><td>Gate</td><td>A pass / fail check that must pass before the next step.</td></tr>
  <tr><td>MCP</td><td>Model Context Protocol: the standard through which an AI agent is given tools.</td></tr>
  <tr><td>Minimum radius (RMIN)</td><td>The radius every undimensioned edge of a part receives — 0.5 mm unless stated.</td></tr>
  <tr><td>Neutral plane</td><td>The plane about which a draft tilts the walls; the section there keeps its size.</td></tr>
  <tr><td>OD</td><td>Outside dimension. On a drafted part, the largest section — at the parting plane.</td></tr>
  <tr><td>Parting plane</td><td>Where the two halves of a mould meet.</td></tr>
  <tr><td>Push</td><td>Sending a finished model to the browser. One per request.</td></tr>
  <tr><td>SSE</td><td>Server-Sent Events: a one-way stream from server to browser.</td></tr>
  <tr><td>STEP</td><td>ISO 10303, the neutral exchange format for exact CAD solids.</td></tr>
  <tr><td>Target</td><td>The reference numbers of a part: name, overall size, mass, material.</td></tr>
  <tr><td>Topology</td><td>The faces, edges and vertices of a solid and how they connect.</td></tr>
  </tbody>
</table>

</body></html>`;
}
