// The flowcharts of the webinar guide (A4 landscape, content box about 1010 x 560 px). Drawn by lib.mjs chart().
import { chart } from "./lib.mjs";

const P = (id, x, y, label, sub, extra = {}) => ({ id, t: "proc", x, y, label, sub, ...extra });

/* 1 - the whole journey, from the first click to the files */
export const figJourney = chart({
  w: 1000, h: 470,
  groups: [
    { x: 6, y: 6, w: 988, h: 128, label: "1 · Start — on your screen", tone: "tint" },
    { x: 6, y: 158, w: 988, h: 128, label: "2 · Build — the ARC engine, unattended", labelPos: "b" },
    { x: 6, y: 310, w: 988, h: 152, label: "3 · Review and deliver — on your screen", tone: "tint", labelPos: "b" },
  ],
  nodes: [
    { id: "a0", t: "term", x: 86, y: 74, w: 140, h: 40, label: "Click the app icon", sub: "" },
    P("a1", 250, 74, "App opens", "localhost:5174 · kernel loads", { w: 150 }),
    P("a2", 412, 74, "Choose the Type", "Part · Sheet metal · Assembly", { w: 150 }),
    { id: "a3", t: "io", x: 580, y: 74, w: 162, h: 48, label: "Click the image icon", sub: "attach drawing · PDF · SVG" },
    P("a4", 750, 74, "Engine ARC · effort", "type a short prompt", { w: 148 }),
    { id: "a5", t: "term", x: 910, y: 74, w: 118, h: 40, label: "Send" },
    P("b1", 86, 226, "Queued", "one request at a time", { w: 140 }),
    { id: "b2", t: "dec", x: 236, y: 226, w: 128, h: 70, label: "Drawing in the library?" },
    P("b3", 392, 226, "Read every callout", "views · notes · tables", { w: 148 }),
    P("b4", 552, 226, "Write the model script", "a parameter per callout", { w: 150 }),
    P("b5", 714, 226, "Gates + report", "size · holes · edges · rows", { w: 150 }),
    { id: "b6", t: "dec", x: 880, y: 226, w: 132, h: 70, label: "Report complete?" },
    P("c1", 880, 384, "Model on screen", "built by your browser", { w: 150, tone: "green" }),
    P("c2", 712, 384, "Review", "Display · Params · Tree", { w: 140 }),
    P("c3", 554, 384, "Report", "drawing vs model · PDF", { w: 140 }),
    P("c4", 396, 384, "Export", "STEP · STL · FCStd · DXF · 2D", { w: 150 }),
    { id: "c5", t: "db", x: 248, y: 386, w: 108, h: 66, label: "Library", sub: "filed by name" },
    { id: "c6", t: "term", x: 98, y: 384, w: 150, h: 44, label: "Finished part", sub: "files · report · library" },
  ],
  edges: [
    { from: "a0", to: "a1", fs: "r", ts: "l" }, { from: "a1", to: "a2", fs: "r", ts: "l" }, { from: "a2", to: "a3", fs: "r", ts: "l" },
    { from: "a3", to: "a4", fs: "r", ts: "l" }, { from: "a4", to: "a5", fs: "r", ts: "l" },
    { pts: [[910, 94], [910, 140], [86, 140], [86, 203]] },
    { from: "b1", to: "b2", fs: "r", ts: "l" },
    { from: "b2", to: "b3", fs: "r", ts: "l", label: "new" },
    { pts: [[236, 191], [236, 172], [714, 172], [714, 203]], label: "stored · start from its script", lx: 470, ly: 172, dash: true },
    { from: "b3", to: "b4", fs: "r", ts: "l" }, { from: "b4", to: "b5", fs: "r", ts: "l" }, { from: "b5", to: "b6", fs: "r", ts: "l" },
    { pts: [[880, 261], [880, 361]], label: "yes · push once", lt: 0.45 },
    { pts: [[946, 226], [976, 226], [976, 300], [552, 300], [552, 249]], label: "no · build the missing feature", lx: 764, ly: 300, dash: true },
    { from: "c1", to: "c2", fs: "l", ts: "r" }, { from: "c2", to: "c3", fs: "l", ts: "r" }, { from: "c3", to: "c4", fs: "l", ts: "r" },
    { from: "c4", to: "c5", fs: "l", ts: "r" }, { from: "c5", to: "c6", fs: "l", ts: "r" },
  ],
});

/* 2 - system architecture */
export const figArchitecture = chart({
  w: 1000, h: 400,
  groups: [
    { x: 150, y: 10, w: 290, h: 250, label: "Web app · localhost:5174 (your browser)", tone: "tint" },
    { x: 480, y: 10, w: 510, h: 250, label: "Backend · localhost:4001" },
    { x: 150, y: 290, w: 840, h: 100, label: "Engine side · runs on the same PC, no window", labelPos: "b" },
  ],
  nodes: [
    { id: "u", t: "proc", tone: "paper", x: 70, y: 135, w: 120, h: 96, label: "You", sub: "prompt · drawing<br>STEP · clicks" },
    P("f1", 295, 60, "Chat panel", "AI or ARC engine · attach", { w: 250 }),
    P("f2", 295, 114, "3D viewer", "Three.js · Display · Edit", { w: 250 }),
    P("f3", 295, 168, "Top bar", "Type · Export · Parametric · Report", { w: 250 }),
    P("f4", 295, 224, "Geometry kernel", "OpenCascade in WebAssembly", { w: 250, tone: "tint" }),
    P("b1", 590, 60, "Request queue", "pending → claimed → done", { w: 190 }),
    P("b2", 590, 114, "Live stream (SSE)", "model + report to every tab", { w: 190 }),
    P("b3", 590, 168, "Push gate", "refuses an incomplete report", { w: 190 }),
    P("b4", 590, 224, "Draft-angle question", "ask · answer in the chat", { w: 190 }),
    P("b5", 860, 60, "ARC auto worker", "starts the engine per request", { w: 220 }),
    P("b6", 860, 114, "Library services", "match by drawing · auto-save", { w: 220 }),
    P("b7", 860, 168, "Parametric converter", "BNC CAD kernel · FCStd", { w: 220 }),
    P("b8", 860, 224, "Recent projects", "downloads · watched folders", { w: 220 }),
    P("e1", 330, 345, "ARC engine", "Claude Code, headless · standing rules", { w: 260, tone: "green" }),
    P("e2", 620, 345, "Build & check tools", "build-cli · render-cli · same kernel in Node", { w: 260 }),
    { id: "lib", t: "db", x: 880, y: 345, w: 150, h: 64, label: "Part library", sub: "189 parts · drawings · reports" },
  ],
  edges: [
    { pts: [[130, 135], [170, 135]], both: true },
    { pts: [[420, 60], [495, 60]], label: "request", lt: 0.5 },
    { pts: [[495, 114], [420, 114]], label: "model", lt: 0.5 },
    { pts: [[750, 60], [685, 60]], both: true },
    { pts: [[970, 60], [992, 60], [992, 282], [330, 282], [330, 322]], label: "spawns the engine", lx: 760, ly: 282 },
    { from: "e1", to: "e2", fs: "r", ts: "l" },
    { from: "e2", to: "lib", fs: "r", ts: "l", pts: [[750, 345], [805, 345]] },
    { pts: [[440, 322], [440, 270], [590, 270], [590, 247]], label: "push · report", lx: 515, ly: 270, dash: true },
  ],
});

/* 3 - the life of one request, with its decisions (a snake: row 1 left → right, row 2 right → left, row 3) */
export const figRequest = chart({
  w: 1000, h: 520,
  nodes: [
    { id: "s", t: "term", x: 66, y: 70, w: 112, h: 38, label: "Request sent" },
    P("q", 200, 70, "Queue", "a file on this PC", { w: 116, badge: "1" }),
    P("c", 345, 70, "Worker claims it", "starts the engine", { w: 130, badge: "2" }),
    { id: "lib", t: "dec", x: 515, y: 70, w: 150, h: 76, label: "Same drawing in the library?" },
    P("read", 690, 70, "Read the drawing", "views · sections · notes", { w: 150, badge: "3" }),
    { id: "cast", t: "dec", x: 862, y: 70, w: 150, h: 78, label: "Plastic or cast, no draft given?" },
    P("reuse", 515, 172, "Start from its script", "and check it again", { w: 150, tone: "tint" }),
    { id: "ask", t: "io", x: 862, y: 172, w: 160, h: 46, label: "Ask you in the chat", sub: "the only question allowed" },
    P("write", 862, 278, "Write the script", "a parameter per callout", { w: 150, badge: "4" }),
    P("gate", 690, 278, "build-cli gates", "size · holes · min radius", { w: 150, badge: "5" }),
    { id: "pass", t: "dec", x: 515, y: 278, w: 140, h: 76, label: "Every gate passes?" },
    P("rep", 345, 278, "Dimension report", "one row per callout", { w: 140, badge: "6" }),
    { id: "miss", t: "dec", x: 175, y: 278, w: 150, h: 78, label: "A callout marked missing?" },
    P("push", 175, 398, "Push — once", "to every open tab", { w: 140, badge: "7", tone: "tint" }),
    P("tgt", 360, 398, "Name + size", "the target for the checks", { w: 150 }),
    P("done", 540, 398, "Done", "the chat bubble closes", { w: 140, badge: "8" }),
    { id: "lb", t: "db", x: 712, y: 400, w: 140, h: 62, label: "Part library", sub: "folder = part name" },
    P("build", 175, 486, "Your browser builds it", "the same kernel, on your PC", { w: 190, tone: "green" }),
  ],
  edges: [
    { from: "s", to: "q", fs: "r", ts: "l" }, { from: "q", to: "c", fs: "r", ts: "l" }, { from: "c", to: "lib", fs: "r", ts: "l" },
    { from: "lib", to: "read", fs: "r", ts: "l", label: "no · new" },
    { from: "lib", to: "reuse", label: "yes" },
    { from: "read", to: "cast", fs: "r", ts: "l" },
    { from: "cast", to: "ask", label: "yes" },
    { pts: [[937, 70], [978, 70], [978, 278], [937, 278]], label: "no", lx: 978, ly: 120 },
    { from: "ask", to: "write", dash: true },
    { pts: [[590, 172], [760, 172], [760, 250], [760, 255]], dash: true },
    { from: "write", to: "gate", fs: "l", ts: "r" }, { from: "gate", to: "pass", fs: "l", ts: "r" },
    { pts: [[515, 240], [515, 224], [690, 224], [690, 255]], label: "no · fix and build again", lx: 620, ly: 224, dash: true },
    { from: "pass", to: "rep", fs: "l", ts: "r", label: "yes" },
    { from: "rep", to: "miss", fs: "l", ts: "r" },
    { pts: [[100, 278], [30, 278], [30, 212], [650, 212], [650, 255]], label: "yes · refused: build the missing feature, check again", lx: 300, ly: 212, dash: true },
    { from: "miss", to: "push", label: "no" },
    { from: "push", to: "tgt", fs: "r", ts: "l" }, { from: "tgt", to: "done", fs: "r", ts: "l" }, { from: "done", to: "lb", fs: "r", ts: "l" },
    { from: "push", to: "build" },
  ],
  notes: [
    { x: 800, y: 372, w: 190, html: "<b>Newest prompt wins.</b> A new request ends the one still building, so nobody waits behind an abandoned job. Re-sending a queued prompt is not needed." },
  ],
});

/* 4 - the sheet-metal class decision and the unfold */
export const figSheet = chart({
  w: 1000, h: 330,
  nodes: [
    { id: "s", t: "term", x: 80, y: 60, w: 140, h: 40, label: "Model on screen" },
    P("read", 80, 150, "Read the solid", "faces · thickness pairs", { w: 150 }),
    { id: "one", t: "dec", x: 270, y: 150, w: 150, h: 80, label: "One thickness everywhere?" },
    P("not", 270, 280, "Not sheet metal", "no unfold buttons", { w: 150, tone: "soft" }),
    { id: "dbl", t: "dec", x: 460, y: 150, w: 150, h: 80, label: "Doubly-curved faces? (bead · louver · draw)" },
    P("formed", 460, 280, "Formed sheet metal", "cannot unfold · reason shown", { w: 160, tone: "paper" }),
    { id: "bend", t: "dec", x: 650, y: 150, w: 140, h: 80, label: "Any bends?" },
    P("flat", 650, 280, "Flat sheet", "already flat · DXF of the blank", { w: 160, tone: "tint" }),
    P("bent", 830, 60, "Bent sheet metal", "Unfold + DXF enabled", { w: 160, tone: "green" }),
    { id: "pick", t: "io", x: 830, y: 150, w: 170, h: 48, label: "Pick the fixed face", sub: "or press Largest face" },
    P("blank", 830, 240, "Flat pattern", "lines + arcs · every cut", { w: 160 }),
    { id: "dxf", t: "doc", x: 830, y: 306, w: 150, h: 40, label: "DXF · layers + notes" },
  ],
  edges: [
    { from: "s", to: "read" }, { from: "read", to: "one", fs: "r", ts: "l" },
    { from: "one", to: "not", label: "no" }, { from: "one", to: "dbl", fs: "r", ts: "l", label: "yes" },
    { from: "dbl", to: "formed", label: "yes" }, { from: "dbl", to: "bend", fs: "r", ts: "l", label: "no" },
    { from: "bend", to: "flat", label: "no" }, { from: "bend", to: "bent", pts: [[720, 150], [740, 150], [740, 60], [750, 60]], label: "yes", lx: 742, ly: 108 },
    { from: "bent", to: "pick" }, { from: "pick", to: "blank" }, { from: "blank", to: "dxf" },
  ],
});

/* 5 - how a report row is decided */
export const figReport = chart({
  w: 1000, h: 268,
  nodes: [
    { id: "row", t: "io", x: 90, y: 60, w: 160, h: 48, label: "A callout of the drawing", sub: "e.g. Ø342 -0.062/-0.202" },
    { id: "built", t: "dec", x: 280, y: 60, w: 150, h: 78, label: "Built in the model?" },
    P("missing", 280, 190, "missing", "push refused until built", { w: 150, tone: "paper" }),
    { id: "where", t: "dec", x: 470, y: 60, w: 150, h: 78, label: "Can the app measure it at its place?" },
    P("meas", 470, 190, "measured", "read off the solid on screen", { w: 150, tone: "tint" }),
    P("param", 660, 60, "parameter / engine", "the script's value · the engine's reading", { w: 180 }),
    { id: "same", t: "dec", x: 660, y: 190, w: 150, h: 78, label: "Same as the drawing?" },
    P("ok", 870, 140, "ok", "", { w: 120, tone: "green" }),
    P("mis", 870, 230, "mismatch", "shown with the reason", { w: 140, tone: "paper" }),
  ],
  edges: [
    { from: "row", to: "built", fs: "r", ts: "l" }, { from: "built", to: "missing", label: "no" },
    { from: "built", to: "where", fs: "r", ts: "l", label: "yes" }, { from: "where", to: "meas", label: "yes" },
    { from: "where", to: "param", fs: "r", ts: "l", label: "no" },
    { from: "meas", to: "same", fs: "r", ts: "l" }, { from: "param", to: "same" },
    { from: "same", to: "ok", pts: [[735, 190], [770, 190], [770, 140], [810, 140]], label: "yes", lx: 770, ly: 165 },
    { from: "same", to: "mis", pts: [[660, 229], [660, 230], [800, 230]], label: "no", lx: 740, ly: 222 },
  ],
});

/* 6 - outputs by type */
export const figOutputs = chart({
  w: 1000, h: 250,
  nodes: [
    { id: "m", t: "term", x: 80, y: 125, w: 140, h: 42, label: "Finished model" },
    P("part", 265, 50, "Part design", "one solid", { w: 150 }),
    P("sheet", 265, 125, "Sheet metal", "one thickness · bends", { w: 150 }),
    P("asm", 265, 200, "Assembly", "separate parts", { w: 150 }),
    { id: "o1", t: "doc", x: 500, y: 34, w: 190, h: 44, label: "STEP / STP", sub: "any CAD system" },
    { id: "o2", t: "doc", x: 500, y: 88, w: 190, h: 44, label: "STL", sub: "3D printing · mesh" },
    { id: "o3", t: "doc", x: 500, y: 162, w: 190, h: 44, label: "Parametric FCStd", sub: "Part Design · open in Anvil CAD" },
    { id: "o4", t: "doc", x: 500, y: 216, w: 190, h: 44, label: "2D Drawing PDF", sub: "multi-view · title block" },
    { id: "o5", t: "doc", x: 770, y: 125, w: 200, h: 44, label: "DXF flat pattern", sub: "sheet metal only · laser / punch" },
    { id: "o7", t: "doc", x: 770, y: 205, w: 200, h: 44, label: "Parts list", sub: "assembly only · in the 2D drawing" },
    { id: "o6", t: "doc", x: 770, y: 40, w: 200, h: 44, label: "Report PDF / CSV", sub: "Report ▾ · every type" },
  ],
  edges: [
    { from: "m", to: "part", fs: "r", ts: "l" }, { from: "m", to: "sheet", fs: "r", ts: "l" }, { from: "m", to: "asm", fs: "r", ts: "l" },
    { pts: [[340, 50], [380, 50], [380, 34], [405, 34]] },
    { pts: [[380, 50], [380, 216], [405, 216]] },
    { pts: [[380, 88], [405, 88]] }, { pts: [[380, 162], [405, 162]] },
    { pts: [[340, 112], [380, 112]] }, { pts: [[340, 212], [380, 212]] },
    { pts: [[340, 130], [670, 130]], label: "sheet metal", lx: 630, ly: 130 },
    { pts: [[340, 190], [640, 190], [640, 205], [670, 205]], label: "assembly", lx: 600, ly: 190 },
  ],
  notes: [{ x: 12, y: 178, w: 160, html: "All files are made in the browser from the model on screen, and named after the part." }],
});

/* 7 - "I cannot see my model" */
export const figTrouble = chart({
  w: 1000, h: 210,
  nodes: [
    { id: "s", t: "term", x: 80, y: 50, w: 140, h: 40, label: "No model on screen" },
    { id: "busy", t: "dec", x: 250, y: 50, w: 140, h: 74, label: "Chat says ARC is creating?" },
    P("wait", 250, 160, "Wait · type status", "step now + time to push", { w: 160, tone: "tint" }),
    { id: "bld", t: "dec", x: 450, y: 50, w: 150, h: 74, label: "Viewport says Building geometry?" },
    P("big", 450, 160, "Large part", "the browser is still building", { w: 160 }),
    { id: "err", t: "dec", x: 650, y: 50, w: 140, h: 74, label: "Chat shows an error?" },
    P("msg", 650, 160, "Read the message", "table on this page", { w: 150 }),
    P("reload", 860, 50, "Reload the page", "it starts clean — ask for a push again", { w: 200, tone: "paper" }),
  ],
  edges: [
    { from: "s", to: "busy", fs: "r", ts: "l" }, { from: "busy", to: "wait", label: "yes" },
    { from: "busy", to: "bld", fs: "r", ts: "l", label: "no" }, { from: "bld", to: "big", label: "yes" },
    { from: "bld", to: "err", fs: "r", ts: "l", label: "no" }, { from: "err", to: "msg", label: "yes" },
    { from: "err", to: "reload", fs: "r", ts: "l", label: "no" },
  ],
});
