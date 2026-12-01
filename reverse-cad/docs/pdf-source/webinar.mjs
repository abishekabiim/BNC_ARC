// ANVIL DRAW 3D — Webinar guide (A4 landscape, fixed pages like slides). Charts: webinar-charts.mjs. Pictures:
// webinar-img/shots (headless screenshots, webinar-shots.mjs), webinar-img/drawings + ui (webinar-images.mjs).
import { C, CHART_CSS } from "./lib.mjs";
import { figJourney, figArchitecture, figRequest, figSheet, figReport, figOutputs, figTrouble } from "./webinar-charts.mjs";

const S = "webinar-img/shots/", D = "webinar-img/drawings/", U = "webinar-img/ui/", K = "webinar-img/crops/";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

/* ── building blocks ── */
const img = (src, cap, cls = "") => `<figure class="shot ${cls}"><img src="${src}">${cap ? `<figcaption>${cap}</figcaption>` : ""}</figure>`;
const table = (head, rows, cls = "") => `<table class="${cls}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const steps = (items) => `<ol class="steps">${items.map(([t, d]) => `<li><b>${t}</b>${d ? `<span>${d}</span>` : ""}</li>`).join("")}</ol>`;
const note = (html, cls = "") => `<div class="note ${cls}">${html}</div>`;
const kpis = (items) => `<div class="kpis">${items.map(([v, l]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join("")}</div>`;
const chip = (t) => `<span class="chip">${t}</span>`;
const fig = (svg, cap) => `<div class="fig">${svg}${cap ? `<div class="cap">${cap}</div>` : ""}</div>`;

const PAGES = [];
const page = (part, title, lead, body, opt = {}) => PAGES.push({ part, title, lead, body, ...opt });

/* ═════════════ PAGES ═════════════ */

/* 2 — agenda is written after the list is complete (it needs page numbers) */

page("Overview", "What ANVIL DRAW 3D does",
  "You give it a 2D engineering drawing — an image, a PDF or an SVG — or a short description. It gives back an exact, editable 3D model, checked against the drawing callout by callout, ready to export.",
  `<div class="cols c2">
    <div>
      <h3>The problem it solves</h3>
      <p>Turning a drawing into a CAD model by hand means reading every view, section and note, sketching each profile, and then checking that nothing was missed. It is slow, and a missed hole or a wrong radius is easy to make and hard to see.</p>
      <h3>What happens instead</h3>
      <ul>
        <li>The <b>ARC engine</b> reads the whole drawing — views, sections, tables, notes, title block.</li>
        <li>It writes the model as a short <b>script</b>, one named parameter per callout, so every size stays editable.</li>
        <li>An <b>OpenCascade</b> CAD kernel builds the solid; <b>gates</b> refuse it if its size, holes or edges do not match.</li>
        <li>A <b>dimension report</b> lists every callout against the model — matches and mismatches alike.</li>
        <li>The model appears in your browser; you review it and export <b>STEP, STL, parametric FCStd, DXF, a 2D drawing</b> or the report as a PDF.</li>
        <li>Every finished part is filed in the <b>part library</b>, so the same drawing is recognised next time.</li>
      </ul>
      ${kpis([["189", "parts in the library"], ["88", "with a full dimension report"], ["3", "model types"], ["7", "output formats"], ["0.5 mm", "minimum edge radius"], ["1", "push per request"]])}
    </div>
    <div>
      <div class="pair">
        ${img(D + "casing-1.jpg", "Input · drawing sheet 1 of 2 (casing, 0702 03 01 01 01 001)")}
        ${img(K + "casing-view.jpg", "Output · the 3D model in the app, shaded with edges — checked against the drawing")}
      </div>
    </div>
  </div>`);

page("Overview", "The whole journey at a glance",
  "Three stages: you start the request, the ARC engine builds and checks the model unattended, and you review and take the files. The rest of this guide walks through each box.",
  fig(figJourney, "Figure 1 · From the app icon to the finished part"));

page("Overview", "How the system is put together",
  "Everything runs on one Windows PC. The web app and the backend talk over HTTP and a live stream; the ARC engine is started by the backend for each request and uses the same CAD kernel as your browser.",
  `${fig(figArchitecture, "Figure 2 · System architecture")}
   ${table(["Piece", "Where it runs", "What it does"], [
     ["Web app", "Browser · <code>localhost:5174</code>", "Chat, 3D viewer, top-bar menus. Builds every model itself with OpenCascade compiled to WebAssembly."],
     ["Backend", "Node · <code>localhost:4001</code>", "Request queue, live stream to every open tab, push gate, part library, parametric converter, Recent Projects."],
     ["ARC engine", "Started per request, no window", "Reads the drawing, writes the model script, runs the build checks, writes the report, pushes once."],
     ["Part library", "<code>backend/assets/references</code>", "One folder per part: script, drawing, target size, report, history."],
   ], "compact")}`);

/* ── PART 1 · getting started ── */
page("1 · Getting started", "Opening the app",
  "The app lives in your web browser. Two small servers run in the background; once they are up, the icon opens the app at <code>http://localhost:5174</code>.",
  `<div class="cols c2w">
    <div>
      ${steps([
        ["Start the backend", "In <code>reverse-cad/backend</code>: <code>npm run dev</code> → port 4001 (frees the port first)."],
        ["Start the web app", "In <code>reverse-cad/frontend</code>: <code>npm run dev</code> → port 5174."],
        ["Click the app icon", "A browser shortcut to <code>localhost:5174</code> (or type the address)."],
        ["Wait for the kernel", "The CAD kernel loads in the page in 20–50 s; Import STEP and Run unlock when it is ready."],
        ["Check the badges", "<b>ARC LIVE</b> — the engine is connected. <b>ENGINE</b> — the AI engine in use. <b>OPENCASCADE</b> — the kernel."],
      ])}
      ${note("<b>One tab is enough.</b> A model the engine pushes reaches every open tab. Reloading the page starts it clean — the last model is not replayed — and cancels a build that is still running, so avoid reloading while ARC is creating.")}
    </div>
    ${img(S + "01-welcome.png", "The app on first open. The chat (right) offers ready-made prompts; the badge ARC: BUILDING… and the overlay ARC IS CREATING… show while a request runs.")}
  </div>`);

const mark = (n, x, y) => `<span class="mk" style="left:${x}%;top:${y}%">${n}</span>`;
page("1 · Getting started", "A tour of the screen",
  "Four areas: the top bar (what kind of part, what goes out), the left panel (the model's tree, script, parameters, edit tools and your recent projects), the 3D viewport, and the chat.",
  `<div class="cols ctour">
    <div class="tour">
      <img src="${S}01-welcome.png">
      ${mark(1, 3.5, 6.6)}${mark(2, 27.5, 6.6)}${mark(3, 39, 6.6)}${mark(4, 49, 6.6)}${mark(5, 60, 6.6)}${mark(6, 68, 6.6)}${mark(7, 78, 6.6)}${mark(8, 85.5, 6.6)}${mark(9, 93, 6.6)}
      ${mark(10, 2.2, 10)}${mark(11, 8.5, 9)}${mark(12, 26, 9)}${mark(13, 67.3, 75)}${mark(14, 66.5, 85)}${mark(15, 76, 9)}${mark(16, 78, 41)}${mark(17, 76.5, 88)}${mark(18, 78.5, 95)}
    </div>
    ${table(["#", "Control", "What it is for"], [
      ["1", "Logo · name", "ANVIL DRAW 3D; the dashes show the engine's activity"],
      ["2", "ARC LIVE / BUILDING", "the ARC engine: connected, or working on a request"],
      ["3", "ENGINE", "the AI engine used for plain text prompts"],
      ["4", "TYPE", "Part design · Sheet metal · Assembly"],
      ["5", "EXPORT", "the files you can take (set by the Type)"],
      ["6", "IMPORT STEP", "open an existing STEP as an editable model"],
      ["7", "PARAMETRIC", "STEP or drawing → parametric FCStd; drawing check"],
      ["8", "REPORT", "the dimension report; download as PDF"],
      ["9", "DISPLAY", "shaded with edges · shaded · wireframe"],
      ["10", "Left panel", "Tree · Code · Params · Edit · Recent Projects"],
      ["11–12", "Script · Run", "the model's script; Run rebuilds it"],
      ["13–14", "View controls", "orbit arrows, fit to view, the view cube"],
      ["15", "AI Chat · Converter", "the chat, and the drawing converter"],
      ["16", "Quick prompts", "one click fills a typical request"],
      ["17", "AI / ARC · effort", "which engine answers; how hard it works"],
      ["18", "Message box", "the image icon attaches a drawing"],
    ], "compact tight")}
  </div>`);

page("1 · Getting started", "Choose what kind of part you are making",
  "The Type in the top bar travels with every request. It tells the engine how to build the part and decides which files the Export menu offers.",
  `<div class="cols c2w">
    <div>
      ${table(["Type", "Built as", "Typical parts", "Export adds"], [
        ["<b>Part design</b>", "one solid — pad, pocket, revolve, fillet, chamfer, draft", "machined, cast and moulded parts", "STEP · STP · STL · Parametric · 2D Drawing"],
        ["<b>Sheet metal</b>", "one thickness with bends (<code>sheet()</code>); no fillets", "brackets, covers, doors, trays", "the same + <b>DXF flat pattern</b>"],
        ["<b>Assembly</b>", "separate bodies, each with its own name and colour", "gearboxes, motors, weldments", "the same + a <b>parts list</b> in the 2D drawing"],
      ])}
      <h3>Good to know</h3>
      <ul>
        <li>The Type stays set between requests. When the model on screen plainly is sheet metal or an assembly, the app sets the Type for you.</li>
        <li>The Type cannot make a part something it is not: a rubber, plastic or cast part sent as sheet metal is still built as part design — with its draft and rounds — and the reply says so.</li>
        <li>An assembly built from a sheet-metal drawing tells you to switch the Type to Assembly for the right export menu.</li>
      </ul>
    </div>
    <div class="stack">${img(K + "type-menu.jpg", "Top bar ▸ TYPE: the three model types — it applies to the next object you make and sets the Export menu")}${img(K + "lock-view.jpg", "Sheet metal: the battery lock bracket, one 1.2 mm thickness with eight bends", "short")}</div>
  </div>`);

/* ── PART 2 · drawing → 3D ── */
page("2 · From drawing to 3D", "Step 1 — attach the drawing and send",
  "Everything starts in the chat box. Click the image icon, pick the drawing, switch the engine to ARC, and send a short prompt.",
  `<div class="cols c2w">
    <div>
      ${steps([
        ["Click the image icon", "in the message box (bottom right). Choose a drawing: <b>JPG / PNG</b>, a <b>PDF</b> (each page becomes a sheet, its text layer is read too) or an <b>SVG</b>."],
        ["Add every sheet", "a part drawn on two sheets needs both — the casing example sends sheet 1 and sheet 2 together."],
        ["Switch the engine to ARC", "the toggle under the chat. <b>AI</b> answers plain text prompts; <b>ARC</b> builds exact models from drawings."],
        ["Keep effort on HIGH", "accuracy comes before speed: the engine is never told to hurry."],
        ["Type or click a prompt", "e.g. <i>Create an exact model of this drawing with every dimension</i>, or <i>Create a sheet metal part from this drawing</i>."],
        ["Send", "the request is queued; the chat shows <b>ARC IS CREATING…</b> until the model arrives."],
      ])}
    </div>
    <div class="cols c2n">${img(U + "chat-building.jpg", "A real session: the drawings attached, earlier results and their report summaries, and the next request being built")}${img(K + "chat-panel.jpg", "The chat panel, enlarged")}</div>
  </div>`);

page("2 · From drawing to 3D", "What makes a good request",
  "The engine reads exactly what it is given. A clean, complete drawing and one sentence of intent give the best model on the first run.",
  `<div class="cols c3">
    <div>
      <h3>The drawing</h3>
      <ul>
        <li>Every sheet, upright, with the title block readable.</li>
        <li>A scan at 150–300 dpi; a vector PDF is better still (its text is read exactly).</li>
        <li>Do not crop away sections, detail views, tables or notes — they hold dimensions.</li>
        <li>A sheet turned 90° on the page is read with its title block upright first.</li>
      </ul>
    </div>
    <div>
      <h3>The prompt</h3>
      <ul>
        <li>Say what it is if the drawing does not: <i>“a die-cast housing”</i>, <i>“1.6 mm sheet metal”</i>.</li>
        <li>Give the <b>draft angle</b> for a plastic or cast part if you know it (<i>“1° draft”</i>) — otherwise the engine will ask.</li>
        <li>Set the Type first: Part design, Sheet metal or Assembly.</li>
        <li>One part per request. A new request ends the one still running.</li>
      </ul>
    </div>
    <div>
      <h3>Ready-made prompts</h3>
      <p>${["Create a 3D model of this image", "Create a 3D model of this 2D drawing", "Create an exact model of this drawing with every dimension", "Create a sheet metal part from this drawing", "Create a plastic part from this drawing"].map(chip).join(" ")}</p>
      <p>Without a drawing, the <b>AI</b> engine builds common parts from a description: ${["Flange", "L bracket", "Hex bolt", "Pulley", "Bearing housing", "Pipe elbow", "Gear", "Knob"].map(chip).join(" ")}</p>
    </div>
  </div>
  ${table(["You send", "What comes back"], [
    ["A drawing already in the library (same file)", "the stored model, checked again — typically 3–5 minutes"],
    ["A new single-part drawing", "a new model, report and library entry — typically 9–15 minutes"],
    ["A large assembly drawing (gearbox, motor)", "every part as its own body — 30 to 70 minutes; the engine keeps going even if the chat stops waiting at 45 minutes"],
  ], "compact")}
  <h3>Drawings that built first time — from the library</h3>
  <div class="gallery g4">${img(D + "door-1.jpg", "Sheet metal · battery box door")}${img(D + "lock-1.jpg", "Sheet metal · battery lock bracket")}${img(D + "relay-1.jpg", "ABS moulding · relay enclosure")}${img(D + "gearbox-1.jpg", "Assembly · reduction gearbox")}</div>`);

page("2 · From drawing to 3D", "The life of a request",
  "Every request follows the same fixed path. Two gates stop a model from reaching you before it is right: the build checks, and a report that must account for every callout.",
  fig(figRequest, "Figure 3 · One request, from Send to the library — numbered steps match the next page"));

page("2 · From drawing to 3D", "Inside the engine, step by step",
  "The ARC engine is Claude Code running headless with standing instructions written by the project. It may use only the project's tools; it never edits the app, and it asks you one kind of question only.",
  table(["#", "Step", "What happens", "Why it matters"], [
    ["1", "Queue", "The request — prompt, drawings, Type, effort — is stored in a queue file on the PC.", "Survives a backend restart; one request runs at a time."],
    ["2", "Claim", "The auto worker starts the engine in the project folder with its tools and instructions.", "Nothing is built by hand; every run follows the same rules."],
    ["3", "Read", "Every view, section, table and note is read. The library is checked first: the same drawing file starts from its stored script.", "A stored part comes back in minutes and is checked again, not trusted."],
    ["3a", "Draft", "A plastic or cast part with no draft angle in the prompt or on the sheet: the engine asks you in the chat.", "Moulded and cast parts always have draft on every wall."],
    ["4", "Script", "The model is written as a script — one <code>Param.number</code> per callout, every R as a real arc, holes counted.", "Every size stays editable from the Params panel."],
    ["5", "Gates", "<code>build-cli</code> builds the solid with the same kernel and checks size (±0.5 mm), every hole pattern, the minimum edge radius; it also measures.", "A model that does not measure like the drawing is not shown."],
    ["6", "Report", "One row per callout: the drawing's value, the model's, how it is known, and a status.", "The backend refuses the push while a row says <i>missing</i>."],
    ["7", "Push", "The model and its report go to every open tab — once. Then the part name and size.", "The page builds it locally; the report fills the Report button."],
    ["8", "Done", "The chat bubble closes; the backend files the part in the library under its name.", "Next time the same drawing is recognised."],
  ], "compact") + `<div class="cols c2">
    <div><h3>What the engine may use</h3>${table(["Tool", "For"], [
      ["The project's CAD tools", "the DSL reference, script validation, preview push, request status"],
      ["<code>build-cli</code> · <code>render-cli</code>", "build and check a script; render it as the app shows it"],
      ["Read · Write · Edit", "the drawing pages, its own script and report files"],
      ["<code>node</code> · <code>npx tsx</code> · <code>curl</code>", "run the project's tools and talk to the backend"],
    ], "compact")}</div>
    <div><h3>What it never does</h3><ul>
      <li>Edit the app, the backend or the tools — it runs unattended from a browser prompt.</li>
      <li>Ask you anything except the draft angle of a plastic or cast part.</li>
      <li>Push twice: after <b>done</b> the backend refuses further pushes for that request.</li>
      <li>Write a model value it did not get from its script or its own build.</li>
      <li>Hurry: no time limit is given in its instructions; a safety stop ends only a runaway run.</li>
    </ul></div></div>`);

page("2 · From drawing to 3D", "The gates: what must pass before you see a model",
  "The engine builds every candidate with the same OpenCascade kernel your browser uses, in Node, and reads the solid. A green exit is not enough on its own — the output is read line by line.",
  `<div class="cols c2">
    <div>
      ${table(["Gate", "Checks", "Fails when"], [
        ["<code>--expect=W×D×H</code>", "the overall size of the built solid, per axis", "any axis is more than 0.5 mm off the drawing"],
        ["<code>--expect-holes</code>", "every hole callout as radius × count", "a pattern has the wrong count — a missing hole fails"],
        ["<code>--min-radius=0.5</code>", "no sharp edges where a round fits", "an undimensioned edge has no 0.5 mm round"],
        ["<code>--measure</code>", "faces, radii, flat positions, tilted (draft) faces", "the report has nothing to quote"],
        ["<code>NOT AS WRITTEN</code>", "every fillet, chamfer and boolean did what the script says", "the kernel could not round or cut an edge"],
      ], "compact")}
      ${note("<b>Example · the casing (page 26):</b> size and holes passed at once; the minimum-radius gate reported 129 of 645 edges still sharp. That is not hidden — it becomes a <i>mismatch</i> row in the report.")}
    </div>
    <pre class="term">$ build-cli casing.dsl --expect=575x0x454 \\
    --expect-holes=R6.25x2,R4.25x16,R3.4x8,R2.5x1,R1.65x10,R4x1 \\
    --min-radius=0.5 --measure --volume

assembly bodies: 1
ok  205125t  x[0, 575] y[-227, 223] z[0, 454]  CASING
ROOT SIZE: 575.00 x 449.70 x 453.90 mm  (W x D x H)
DIMENSION CHECK PASSED (±0.5 mm)
  ok   W (X)  built  575.00  drawing  575.00  off by -0.00
  ok   H (Z)  built  453.90  drawing  454.00  off by -0.10
HOLE CHECK PASSED
  ok   R6.25  expected   2   found   2
  ok   R4.25  expected  16   found  16
  ok   R3.4   expected   8   found   8
  ok   R2.5   expected   1   found   1
  ok   R1.65  expected  10   found  10
  ok   R4     expected   1   found   1
VOLUME: 11446941.1 mm3
SHARP EDGE CHECK FAILED (minimum radius R0.5)
  FAIL 129 of 645 edges are sharp ...
MEASURED on the built solid (radius x how many):
  cylindrical faces  R227x3, R210x1, R200x1 ...
  tilted flat faces  2deg from Z x1, 30deg from Y x4 ...</pre>
  </div>`);

page("2 · From drawing to 3D", "While it builds: what the chat tells you",
  "The engine runs unattended — you can keep working. The chat and the top bar show where it is; typing <b>status</b> gives three lines: what is running, the step now, and the time to push.",
  `<div class="cols c2">
    ${table(["You see", "It means", "What to do"], [
      ["<b>ARC IS CREATING…</b>", "the engine has your request and is working", "nothing — or type <i>status</i>"],
      ["A question with suggested answers", "a plastic or cast part needs its draft angle", "click a suggestion or type the angle; the run's clock pauses while it waits"],
      ["<b>BUILDING GEOMETRY… n%</b>", "the model arrived; your browser is building it", "wait — a large part takes a minute or more"],
      ["<b>✓ Model created.</b> Dimension report: …", "done; the report summary is in the bubble", "open Report ▾ to see every row"],
      ["queued behind …", "another request is running", "wait — do not re-send"],
      ["Superseded by a newer request", "a newer prompt replaced this one", "nothing — the newest prompt wins"],
      ["claimed this request but never finished it", "the chat stopped waiting after 45 minutes", "the engine may still deliver; type <i>status</i>"],
    ], "compact")}
    <div>
      <h3>Typical times on this PC</h3>
      ${table(["Request", "Time"], [
        ["Stored drawing (same file)", "3–5 min"],
        ["Check a model against a drawing", "3–8 min"],
        ["New single part", "9–15 min"],
        ["Reduction gearbox, 23 bodies", "≈ 40 min"],
        ["Motor with internal gear, 69 bodies", "≈ 68 min"],
      ], "compact")}
      ${note("<b>status</b> — answered in exactly three lines:<br>1 · request #121 — “create a 3d model if these parts are available assemble it”<br>2 · running: full assembly build #2, 48 tool calls, 34 min<br>3 · time to push: past the typical run; the longest recent one took 31 min")}
      ${img(K + "report-menu.jpg", "Report ▾ — the count badge shows the report is ready")}
    </div>
  </div>`);

/* ── PART 3 · review ── */
page("3 · Review the model", "The model on screen",
  "The pushed model is built by your browser with the same kernel. Turn it with the mouse, use the view cube for standard views, and pick a display style.",
  `<div class="cols c2w">
    <div>
      ${table(["To", "Do"], [
        ["Orbit", "drag with the left mouse button, or the arrow pad"],
        ["Pan · zoom", "right-drag · mouse wheel"],
        ["Standard view", "click a face of the view cube: FRONT, RIGHT, TOP …"],
        ["Fit the part", "the centre button of the arrow pad"],
        ["Pick a face", "click it — Edit shows the face; sheet metal uses it to unfold"],
      ], "compact")}
      <h3>Display ▾</h3>
      ${table(["Style", "Shows"], [
        ["<b>Shaded with edges</b>", "faces plus every real edge — including where rounds end — in dark lines; no triangles or seams"],
        ["<b>Shaded</b>", "faces only (the default)"],
        ["<b>Wireframe</b>", "the mesh triangles"],
      ], "compact")}
      <p class="small">The choice is remembered. Edges are read from the model's faces, so they follow every move, explode and hide.</p>
    </div>
    <div class="cols c2e">
      ${img(K + "door-shaded.jpg", "Shaded — battery box door 2A041811B003")}
      ${img(K + "door-edges.jpg", "Shaded with edges — the same part; the bar below the part is the sheet-metal bar")}
    </div>
  </div>`);

page("3 · Review the model", "Display styles, parameters and the tree",
  "Every size of the model is a named parameter: change it and the part rebuilds. The Tree lists the script step by step, beside the part; the Code tab holds the script itself.",
  `<div class="cols c3p">
    ${img(K + "display-menu.jpg", "Display ▾ — three styles; the tick marks the one in use")}
    ${img(K + "params-panel.jpg", "Params — one slider per callout (relay enclosure, ABS, 1° draft)")}
    ${img(K + "gearbox-tree.jpg", "Tree — the feature tree of the gearbox script (220 steps), beside the assembly")}
  </div>
  <div class="cols c3 small">
    <p><b>Display</b> sets how the solid is drawn. Shaded with edges is the one to use for reviews and screenshots.</p>
    <p><b>Params</b> lists every <code>Param.number</code> of the script by its label — here <i>“Width OD 52”</i>, <i>“Wall THK 3”</i>, <i>“Draft angle 1 (given by …)”</i>. Drag or type a value: the part rebuilds in the browser.</p>
    <p><b>Tree</b> is the feature tree: every step of the script, in order (220 for the gearbox). <b>Code</b> shows the script; <b>Run</b> rebuilds after an edit. <b>Edit</b> holds the part list and the inspection tools.</p>
  </div>`);

page("3 · Review the model", "The dimension report — the drawing against the model",
  "Report ▾ in the top bar. Download PDF gives the whole table in one click; View report opens it in a window with the drawing, the model's own measurements and every callout.",
  `<div class="cols c2w">
    <div>
      ${table(["Status", "Means"], [
        ["<b>ok</b>", "the model has the drawing's value"],
        ["<b>mismatch</b>", "built, but different — always with the reason"],
        ["<b>missing</b>", "not built — the push is refused while one exists"],
        ["<b>unclear</b>", "a number that could not be read or confirmed"],
        ["corrected · added · removed", "changes made by a drawing check"],
      ], "compact")}
      ${table(["Basis", "How the value is known"], [
        ["<b>measured</b>", "read off the solid at the callout's own place"],
        ["<b>on the solid</b>", "the size exists somewhere on the part"],
        ["<b>parameter</b>", "the script's named value"],
        ["<b>engine</b>", "what the engine read and built"],
      ], "compact")}
      ${note("<b>Honest by design.</b> A row whose two numbers differ is shown as a mismatch whatever the engine wrote. Weight is compared only when the drawing names a material the app knows (steel grades such as IS 513 CR3, IS 2062 E250, CRCA, DC01, S355; stainless; aluminium alloys).")}
    </div>
    ${img(K + "report-window.jpg", "View report — battery box door: 2 of 65 dimensions do not match (both are the mass; see page 27)")}
  </div>`);

page("3 · Review the model", "How each report row is decided — and the direct fix",
  "The engine writes one row per callout while it builds. The app then re-measures what it can on the solid on screen, so a row can never claim more than the model shows.",
  `${fig(figReport, "Figure 4 · One callout becomes one report row")}
  <div class="cols c2">
    <div>
      <h3>Correct in the model (direct fix)</h3>
      <p>For every mismatching row the report plans an edit of the solid, or says why it cannot. <b>Fix N in the model</b> applies them and re-measures; <b>Export ▾ STEP</b> then gives the corrected file; <b>Undo the direct fix</b> restores it.</p>
      <ul>
        <li>Move flat faces at a position, with the rounds that blend into them.</li>
        <li>Make the part longer or shorter where its cross-section is constant.</li>
        <li>Resize a round face (a hole or a pin).</li>
      </ul>
    </div>
    <div>
      <h3>Refused, with the reason on the row</h3>
      <ul>
        <li>A fillet radius or an angle — change the script instead.</li>
        <li>A length with no named place on the part.</li>
        <li>A missing feature, or the weight.</li>
      </ul>
      <p>Every edit is proven by a trial build before it is kept. Nothing is edited by guess.</p>
    </div>
  </div>`);

/* ── PART 4 · sheet metal ── */
page("4 · Sheet metal", "Sheet metal: the class is read from the solid",
  "With sheet parts on screen, a bar appears under the viewport. Its label is the part's class, read from the real solid — so every cut made after bending and every joined part is included.",
  `${fig(figSheet, "Figure 5 · Which sheet parts unfold")}
  <div class="cols c2w">
    <div>
      ${table(["Class", "Read as", "Unfold / DXF"], [
        ["Bent sheet metal", "one thickness; flat pairs T apart; bends are coaxial cylinders R and R+T", "enabled"],
        ["Flat sheet", "one thickness, no bends", "already flat · DXF of the blank"],
        ["Formed sheet metal", "doubly-curved faces: beads, louvers, drawn corners", "disabled, with the reason"],
        ["Not sheet metal", "the thickness is not one value", "no buttons"],
      ], "compact")}
    </div>
    ${img(K + "formed-bar.jpg", "The battery box door is FORMED sheet metal (drawn corners, stamped channel, beads): the bar says “Sheet metal forming — it does not unfold”", "short")}
  </div>`);

page("4 · Sheet metal", "Unfolding a bent part",
  "Unfold asks which face stays put — the flat is read from that side. Largest face skips the pick. The flat pattern is drawn from the outline's own lines and arcs, never from mesh points.",
  `<div class="cols c3e">
    ${img(K + "lock-view.jpg", "1 · Battery lock bracket 2A041811B007 — BENT SHEET METAL, 1.2 mm, eight 75° bends")}
    ${img(K + "lock-pick.jpg", "2 · Unfold: click the face that stays in place, or press Largest face")}
    ${img(K + "lock-flat.jpg", "3 · Flat 164.0 × 86.2 · T1.2 · 8 bends (report: 164.04 × 86.21; drawing 164 × 86.2) — Fold and DXF in the bar")}
  </div>
  <div class="cols c2 small">
    <div>
      <h3>Rules for the pick</h3>
      <ul><li>A cut edge (the sheet's thickness) or a bend is refused, with the reason in the bar.</li><li>Esc or Cancel stops picking. Fold returns to the 3D part.</li><li>Exports stay folded; nothing downloaded while unfolded is stored in Recent Projects.</li></ul>
    </div>
    <div>
      <h3>DXF for the laser or the punch</h3>
      <ul><li>Layers <code>OUTLINE</code> · <code>CUT</code> · <code>BEND_UP</code> (red) · <code>BEND_DOWN</code> (blue) · <code>DIMENSIONS</code> · <code>NOTES</code> · <code>CENTER</code> (dash-dot axes).</li><li>Bend notes read <code>↑ ∠90° R2</code> / <code>↓ ∠90° R2</code>; bend lines are drawn as dashes, so every CAD reader shows them.</li></ul>
    </div>
  </div>`);

/* ── PART 5 · outputs ── */
page("5 · Outputs", "Export: the files you can take",
  "Export ▾ offers what fits the Type. Every file is generated from the model on screen, in the browser, and named after the part.",
  `${fig(figOutputs, "Figure 6 · Outputs by model type")}
  <div class="cols c2w">
    <div>
      ${table(["Format", "Use it for"], [
        ["<b>STEP / STP</b>", "any CAD system (ISO 10303) — the exact solid"],
        ["<b>STL</b>", "3D printing, viewers — a triangle mesh"],
        ["<b>Parametric</b>", "an FCStd in Part Design with constrained sketches — open in Anvil CAD and edit by dimension"],
        ["<b>2D Drawing</b>", "a multi-view engineering PDF with title block (and parts list / flat pattern pages)"],
        ["<b>DXF</b>", "sheet metal flat pattern with bend lines and notes"],
      ], "compact")}
    </div>
    ${img(K + "export-menu.jpg", "Export ▾ on a sheet-metal part — DXF is added for sheet metal", "short")}
  </div>`);

page("5 · Outputs", "Parametric: an editable model in Anvil CAD",
  "The Parametric menu turns the model — or a STEP file, or a drawing — into a Part Design FCStd: one feature per real feature, sketches fully constrained with drawing-style dimensions.",
  `<div class="cols c2w">
    <div>
      ${table(["Menu entry", "What it does"], [
        ["Convert imported STEP", "the STEP on screen → parametric FCStd"],
        ["STEP file → Parametric", "open a .step, convert, download"],
        ["2D drawing → Parametric", "image, PDF or SVG → build the 3D → download the FCStd"],
        ["Check against 2D drawing…", "compare the model's callouts with a drawing and correct them"],
        ["Check against the drawing it was built from", "the same, with the drawing of this session"],
        ["Modelling standard · skill file", "load the team's own modelling rules for the engine"],
      ], "compact")}
      <h3>What a parametric file contains</h3>
      <ul>
        <li>A Body of Pads and Pockets (revolutions, fillets, chamfers as features) — minimal and neat.</li>
        <li>Sketches with round, drawing-style dimensions, fully constrained — edit a value and the part follows.</li>
        <li>No frozen geometry: what could not be read as features is reported, not hidden.</li>
        <li>Open it in <b>Anvil CAD</b> (BNC CAD, on the desktop) to continue in a full CAD system.</li>
      </ul>
    </div>
    ${img(K + "parametric-menu.jpg", "Parametric ▾ — convert to Part Design, check against a drawing, modelling standard")}
  </div>`);

page("5 · Outputs", "Import STEP and Recent Projects",
  "Bring existing CAD in, and find everything you have taken out.",
  `<div class="cols c2w">
    <div>
      <h3>Import STEP — always editable</h3>
      <ul>
        <li>Top bar ▸ IMPORT STEP opens a .step / .stp as a model you can edit.</li>
        <li>Holes and simple features are read as features; geometry that cannot be read is kept exactly as an imported piece, so nothing is lost.</li>
        <li>The Report and the direct fix work on it too: a mismatch against a drawing can be corrected in the STEP itself.</li>
      </ul>
      <h3>Recent Projects</h3>
      <ul>
        <li>Every download is listed under the part's name — never “create-a-3d-model-…”.</li>
        <li>One card per object: repeated downloads are grouped, the newest stands for them.</li>
        <li>Add folders to watch (for example a shared drive): their files are listed, and are never written, renamed or removed.</li>
      </ul>
    </div>
    ${img(S + "19-recent.png", "Left panel ▸ RECENT PROJECTS")}
  </div>`);

page("5 · Outputs", "The part library — every finished part is kept",
  "When a drawing build finishes, the backend files it under the part's name. The next time the same drawing arrives, the engine starts from the stored script and checks it again.",
  `<div class="cols c2">
    <div>
      <h3>One folder per part</h3>
      <pre class="tree">backend/assets/references/
└─ battery-box-door-2a041811b003/
   ├─ cad/battery-box-door-2a041811b003.dsl   the script that was pushed
   ├─ image/…-1.jpg, …-1.txt                  the drawing sheets (+ PDF text)
   ├─ target.json                             name · W × D × H · mass · material
   ├─ report.json                             one row per callout
   ├─ SKILL.md                                how to show it · revision history
   └─ previous/                               older scripts, kept on change</pre>
      ${kpis([["189", "parts"], ["88", "with a report"], ["1", "folder per name"]])}
    </div>
    <div>
      <h3>How a drawing is matched</h3>
      ${table(["The drawing you send", "The library says"], [
        ["the same file as a stored part", "<b>hit</b> — start from its script, check it, push"],
        ["same pixel size, different bytes", "<b>possible match</b> — offered, compared by eye"],
        ["the same drawing in two folders", "<b>ambiguous</b> — reported, never guessed"],
        ["nothing alike", "<b>new part</b> — read and build from scratch"],
      ], "compact")}
      ${note("<b>Names are keys.</b> A folder is found by the part name alone, so names carry the drawing number — “Battery box door 2A041811B003”, “Casing 0702-03-01-01-01-001” — and generic names are qualified (“72x35 eye-rib bracket”). The library is never rewritten in bulk.")}
    </div>
  </div>
  <h3>A few of the 189 stored parts — the drawings they were built from</h3>
  <div class="gallery g6">${img(D + "door-1.jpg", "Battery box door")}${img(D + "lock-1.jpg", "Battery lock bracket")}${img(D + "zlock-1.jpg", "Z-lock plate")}${img(D + "relay-1.jpg", "Relay enclosure")}${img(D + "gearbox-1.jpg", "Reduction gearbox")}${img(D + "motor-1.jpg", "Motor with internal gear")}</div>`);

/* ── PART 6 · worked examples ── */
page("6 · Worked examples", "Example A — a two-sheet stainless casing: the input",
  "Drawing 0702 03 01 01 01 001, sheets 1 and 2 · stainless steel MDN-59 · a turned shell with a domed end, flange, two lugs, an end ring with spigot, and tapped holes on six bolt circles.",
  `<div class="cols c2e">
    ${img(D + "casing-1.jpg", "Sheet 1 — sections A-A and B-B, enlarged views X, Y, R, S, Q, K and the two contour tables (cubic spline points)")}
    ${img(K + "casing-2-upright.jpg", "Sheet 2 (scanned upside down, shown upright) — view on arrow T, the lugs, the flange notch R190, sections D-D to N-N")}
  </div>
  <div class="cols c4 small">
    <p><b>Size</b> 575 long, flange R227 (Ø454), body Ø420 / Ø400.</p>
    <p><b>Profile</b> dome R280 / R262 offset 31.2, R42 knuckle, both walls from point tables.</p>
    <p><b>Holes built</b> 2 × Ø12.5, 16 × M10, 8 × M8, 1 × M6, 10 × M4, a Ø8 pin hole.</p>
    <p><b>Notes</b> all sharp edges removed; unspecified chamfer 0.5 × 45°.</p>
  </div>`);

page("6 · Worked examples", "Example A — the result, and what the checks found",
  "The engine's own run read the drawing and wrote the script; joining the 220° lug then hung the CAD kernel. The model was finished by finding the step that hung and fixing it — and the checks still had the last word.",
  `<div class="cols c2w">
    <div>
      ${table(["Check", "Result"], [
        ["Overall length 575 ±0.6", "<b>575.00</b> — pass"],
        ["Flange Ø454 (R227)", "<b>453.9</b> — pass (±0.5)"],
        ["Hole patterns (6 sizes, 38 holes)", "<b>all counts found</b> — pass"],
        ["Named rounds and chamfers", "<b>every one built</b> (R10, R6, R3, R1, CH5, CH1 …)"],
        ["Minimum edge radius 0.5", "<b>129 of 645 edges still sharp</b> — fail, reported"],
        ["Report", "71 rows · 52 ok · 4 mismatch · 15 unclear"],
      ], "compact")}
      <h3>Three kernel lessons, kept with the part</h3>
      <ul>
        <li>Turn the revolved body 90° before the lugs join — the seam sat under the 220° lug.</li>
        <li>Break edges once, at the end — a body rounded first made every later cut take minutes.</li>
        <li>Let the lug pad run the full flange height — then all four R10 lug roots round.</li>
      </ul>
      ${note("<b>The four mismatches are stated, not hidden:</b> the end-ring R3 does not fit (built R1.9); 129 edges unbroken; note 2's 0.5 × 45° chamfer built as an R0.5 round; tapped holes as tap-drill bores.")}
    </div>
    ${img(S + "18-casing-view.png", "The casing in the app, shaded with edges — 575 × 450 × 454 mm: dome end, flange with two lugs, end ring with spigot and bolt holes", "tall")}
  </div>`);

page("6 · Worked examples", "Example B — battery box door: formed sheet metal",
  "Battery box door 2A041811B003 · IS 513 CR3, 1.6 mm · 236 × 331.6 × 14.8 mm · title-block mass 846 g. Tray flanges on three sides with drawn corners, a stamped 30-wide channel and two pressed beads.",
  `<div class="cols c2e">
    ${img(D + "door-1.jpg", "The drawing, sheet 1")}
    ${img(K + "door-edges.jpg", "The model — classed FORMED, so it does not unfold")}
  </div>
  <div class="cols c3 small">
    <p><b>Report: 2 of 65 do not match.</b> 61 callouts from the drawing plus the overall size and the weight. Every length, hole and bend is ok.</p>
    <p><b>Both mismatches are the mass.</b> Volume 114 440 mm³ × 7.85 g/cm³ = 898 g. The drawing's own flat blank, 246 × 337.2 less every cut-out, also gives ≈ 886 g — so the title block's 846 g is below its own blank.</p>
    <p><b>Whose mistake?</b> Three rows once mismatched: the app's density for “IS 513 CR3” (fixed — it is steel), a misread slanted 5.8 (fixed — section A-A at scale 4), and the drawing's mass (left, explained).</p>
  </div>`);

page("6 · Worked examples", "Example C — reduction gearbox: an assembly from one sheet",
  "Reduction gearbox, helical, 1 stage, 2.35 : 1 · ANV-12060-GB · 136 × 170 × 153 mm · 1460 g · gears 20MnCr5. Built with Type ▸ Assembly: every part is its own body with its own name.",
  `<div class="cols c2e">
    ${img(D + "gearbox-1.jpg", "The general-arrangement drawing")}
    ${img(K + "gearbox-view.jpg", "The assembly: housing, cover, z20 / z47 helical gears, output shaft, 6004 / 6202 bearings, oil seal, 15T sprocket, plugs, cover screws and the motor it bolts to")}
  </div>
  <div class="cols c3 small">
    <p><b>Report: 22 rows</b> · 18 ok · 1 mismatch · 3 unclear. Envelope 136 × 170 × 153 measured.</p>
    <p><b>An engineering conflict, resolved openly.</b> The gear table's helix angle β 30° cannot hold at the centre distance a = 44.50 with z 20/47 and mₙ 1.25. The gears are built to mesh at 44.50, which needs β = 19.79° — and the reply says so.</p>
    <p><b>The bigger sibling:</b> “Motor with internal gear 20-47” — all 32 parts-list items as 69 bodies, 215 × 145 × 165 mm, 5.4 kg, scaled from a 1 : 1.5 section where only three sizes are dimensioned.</p>
  </div>`);

page("6 · Worked examples", "Example D — relay enclosure: a plastic part with draft",
  "Relay enclosure bottom box 2A040114B005 · ABS · 52 × 131 × 20 mm · 27 g. Moulded, so every wall has draft. The angle was not on the drawing; the user gave it — 1° — and the engine built it on every wall.",
  `<div class="cols c2e">
    ${img(D + "relay-1.jpg", "The drawing, sheet 1 of a multi-page PDF")}
    ${img(K + "relay-view.jpg", "The model, shaded with edges: 1° draft on 70 faces, 11 holes, no sharp edges")}
  </div>
  <div class="cols c3 small">
    <p><b>Report: 41 rows, all ok.</b> 52 × 130.91 × 20 passes; all 11 holes (R2.75 × 2, R3 × 2, R1.75 × 2, R1.5 × 4, R5.5 × 1).</p>
    <p><b>Draft is geometry.</b> It is built with <code>draft()</code> on a neutral plane and checked on the solid — <code>--measure</code> lists the tilted faces.</p>
    <p><b>Recognised.</b> The same drawing arrived again as a re-encoded upload: the engine matched it to the stored part, rebuilt it and checked it again — unchanged.</p>
  </div>`);

/* ── PART 7 · rules and help ── */
page("7 · Rules and help", "The engineering rules every model follows",
  "Each rule came from a model that went wrong once. The reason is kept with the rule, so it can be applied to cases it does not name.",
  table(["Rule", "In practice", "Why"], [
    ["<b>Accuracy over speed</b>", "No time pressure on a build; effort High; the size gate is never skipped or softened.", "Chosen explicitly after seeing what it costs; a fast wrong model costs more."],
    ["<b>The model is the drawing</b>", "Every callout and dashed line is accounted for; holes told apart from gaps; arcs drawn as arcs; counts kept.", "A model can pass size and holes and still have a feature of the wrong kind."],
    ["<b>Validate in passes</b>", "Overlay the built model on the drawing; compare the outline station by station; look from outside and below.", "One build-and-check pass has never been enough."],
    ["<b>Draft on plastic and cast parts</b>", "Every wall; the angle from the prompt, the drawing, or one question to you.", "A moulded part without draft cannot be made."],
    ["<b>No sharp edges</b>", "Every undimensioned edge gets R0.5; drawn callouts keep their own form (fillet inside, chamfer on machined edges).", "Drawing note 1 on almost every sheet."],
    ["<b>Fix the cause</b>", "A defect is fixed in the kernel or the engine's rules, so the next drawing does not repeat it.", "One-off fixes came back on the next part."],
    ["<b>One push, honest report</b>", "The model is shown once; every deviation is a mismatch with its reason.", "Reviewers trust a report that shows its own errors."],
  ], "compact") + `<h3>The rules in action — from the examples</h3><div class="cols c3 cards">
    <div class="card"><b>Draft</b><p>The relay enclosure's sheet gives no draft angle. The user gave 1°, and it is built on all 70 walls — <code>--measure</code> lists the tilted faces.</p></div>
    <div class="card"><b>No sharp edges</b><p>The casing's minimum-radius gate found 129 edges still sharp. The model was shown — with that as a <i>mismatch</i> row, not a pass.</p></div>
    <div class="card"><b>Honest report</b><p>The battery box door's title-block mass is below its own flat blank. The report keeps it as a mismatch and says whose number it is.</p></div>
  </div>`);

page("7 · Rules and help", "When something looks wrong",
  "Most surprises are the state of the tab, not a fault. Start at the left of the chart.",
  `${fig(figTrouble, "Figure 7 · No model on screen")}
  ${table(["Message", "Meaning", "Do"], [
    ["The ARC engine claimed this request but never finished it", "the chat's 45-minute wait ran out; the run may still finish", "type <i>status</i>; keep the tab open"],
    ["The ARC worker never picked this up", "the worker is off, signed out or busy", "check the ARC badge; ask the administrator"],
    ["Superseded by a newer request", "a newer prompt ended this one", "nothing"],
    ["Push refused (409)", "the run is already done, or its report lists a missing callout", "the engine builds the feature and pushes again"],
    ["NOT AS WRITTEN :: fillet …", "the kernel could not round an edge as written", "the engine changes the order or the radius, and reports it"],
    ["Viewport empty after a reload", "a reload starts clean and does not replay the last model", "ask for the model to be pushed again"],
  ], "compact")}`);

page("7 · Rules and help", "Glossary",
  "",
  `<div class="cols c2">
    ${table(["Term", "Meaning"], [
      ["ARC engine", "the headless Claude Code worker that turns a drawing into a checked model"],
      ["AI engine", "the chat engine for plain text prompts (no drawing)"],
      ["Callout", "any dimension, radius, angle, count or size-stating note on the drawing"],
      ["DSL / script", "the short text program a model is written in; every size a named parameter"],
      ["Param.number", "a named, editable size in the script — shown in Params"],
      ["Gate", "a build check that must pass before a model is shown"],
      ["build-cli", "the command that builds a script with the kernel and runs the gates"],
      ["Push", "sending the model and its report to every open tab — once per request"],
    ], "compact")}
    ${table(["Term", "Meaning"], [
      ["Report", "one row per callout: drawing value, model value, basis, status"],
      ["Direct fix", "an edit of the solid that corrects a mismatching row"],
      ["OpenCascade", "the CAD kernel (B-Rep) used by the browser and the build checks"],
      ["STEP / STP", "the ISO exchange format for exact solids"],
      ["FCStd", "the Anvil CAD / FreeCAD file; “Parametric” = Part Design with constraints"],
      ["Formed sheet", "sheet metal with beads, louvers or drawn corners — it cannot unfold"],
      ["Draft", "the taper on walls of moulded or cast parts so they release from the tool"],
      ["Library", "the stored parts: script, drawing, target, report, history"],
    ], "compact")}
  </div>
  <div class="closing">
    <div><div class="kick" style="color:#7FC0AC">In one line</div><p class="cl-big">Open the app · choose the Type · click the image icon · ARC · send — then review the model and its report, and take STEP, STL, parametric FCStd, DXF or the 2D drawing.</p></div>
    <div class="cl-qa"><b>Questions?</b><span>Thank you for joining.</span></div>
  </div>`);

/* ═════════════ document ═════════════ */
const AGENDA = [
  ["Overview", "what it does · the journey · the system"],
  ["1 · Getting started", "opening the app · the screen · the Type"],
  ["2 · From drawing to 3D", "attach and send · the request · the engine · the gates"],
  ["3 · Review the model", "the viewer · parameters · the dimension report"],
  ["4 · Sheet metal", "classes · unfold · DXF"],
  ["5 · Outputs", "export · parametric · import · recent projects · library"],
  ["6 · Worked examples", "casing · battery box door · gearbox · relay enclosure"],
  ["7 · Rules and help", "engineering rules · troubleshooting · glossary"],
];

export function webinarHtml({ date }) {
  const FIRST = 3;                                      // cover = 1, agenda = 2
  const firstOf = {};
  PAGES.forEach((p, i) => { firstOf[p.part] ??= FIRST + i; });
  const total = FIRST - 1 + PAGES.length;
  const agendaRows = AGENDA.map(([part, about], i) => {
    const titles = PAGES.filter((p) => p.part === part).map((p) => p.title);
    return `<div class="ag"><div class="ag-n">${String(i).padStart(2, "0")}</div><div class="ag-t"><b>${part.replace(/^\d · /, "")}</b><span>${about}</span><em>${titles.map(esc).join(" · ")}</em></div><div class="ag-p">${firstOf[part]}</div></div>`;
  }).join("");

  const body = PAGES.map((p, i) => `
<section class="pg">
  <header><div class="kick">${esc(p.part)}</div><h1>${p.title}</h1>${p.lead ? `<p class="lead">${p.lead}</p>` : ""}</header>
  <div class="bd">${p.body}</div>
  <footer><span>ANVIL DRAW 3D · WEBINAR GUIDE</span><span>${esc(p.part.toUpperCase())}</span><span>${FIRST + i} / ${total}</span></footer>
</section>`).join("");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>ANVIL DRAW 3D — Webinar Guide</title>
<link rel="stylesheet" href="fonts.css">
<style>
@page { size: 297mm 210mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "IBM Plex Sans", "Segoe UI", sans-serif; font-size: 8.6pt; line-height: 1.45; color: ${C.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pg { width: 297mm; height: 210mm; padding: 10mm 13mm 0; position: relative; overflow: hidden; break-after: page; display: flex; flex-direction: column; }
.pg header { border-bottom: 2px solid ${C.g800}; padding-bottom: 4px; margin-bottom: 9px; }
.kick { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 7pt; letter-spacing: 1.6px; text-transform: uppercase; color: ${C.g700}; font-weight: 600; }
h1 { font-family: "Space Grotesk", "Segoe UI", sans-serif; font-size: 19pt; font-weight: 600; letter-spacing: -.3px; line-height: 1.15; margin: 1px 0 3px; color: ${C.g900}; }
.lead { margin: 0 0 3px; font-size: 9.6pt; line-height: 1.42; color: ${C.ink2}; max-width: 255mm; }
.bd { flex: 1; min-height: 0; }
.pg footer { position: absolute; left: 13mm; right: 13mm; bottom: 6mm; display: flex; justify-content: space-between; font-family: "IBM Plex Mono", Consolas, monospace; font-size: 6.3pt; letter-spacing: 1px; color: ${C.mute}; border-top: 1px solid #E3E8E5; padding-top: 3px; }
h3 { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 7pt; font-weight: 600; letter-spacing: 1.3px; text-transform: uppercase; color: ${C.g700}; margin: .7em 0 .35em; }
h3:first-child { margin-top: 0; }
p { margin: 0 0 .5em; }
ul { margin: 0 0 .55em; padding-left: 1.15em; } li { margin-bottom: .18em; }
b { font-weight: 600; }
code { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 7.6pt; background: ${C.soft}; padding: .3px 3px; }
.small { font-size: 8pt; line-height: 1.42; }
.cols { display: grid; gap: 14px; align-items: start; }
.c2 { grid-template-columns: 1fr 1fr; } .c2w { grid-template-columns: 0.92fr 1.08fr; } .c2e { grid-template-columns: 1fr 1fr; }
.c3 { grid-template-columns: 1fr 1fr 1fr; } .c3e { grid-template-columns: 1fr 1fr 1fr; } .c4 { grid-template-columns: repeat(4, 1fr); }
.ctour { grid-template-columns: 1.5fr .8fr; } .c2n { grid-template-columns: 1.55fr .75fr; } .c3p { grid-template-columns: 1.05fr .55fr 1.4fr; }
.c3p .shot img { max-height: 112mm; object-fit: contain; background: #0B0F0E; }
.c2n .shot img { max-height: 120mm; object-fit: contain; }
.shot.short img { max-height: 54mm; object-fit: contain; background: #0B0F0E; }
.shot.tall img { max-height: 132mm; object-fit: contain; background: #0B0F0E; }
.gallery { display: grid; gap: 6px; } .g4 { grid-template-columns: repeat(4, 1fr); } .g6 { grid-template-columns: repeat(6, 1fr); }
.gallery .shot img { height: 30mm; object-fit: cover; object-position: center; background: #fff; }
.g4 .shot img { height: 34mm; }
.cards .card { border: 1px solid #DDE3E0; border-top: 3px solid ${C.g500}; padding: 7px 9px; background: #FBFCFB; }
.cards .card b { font-family: "Space Grotesk", sans-serif; font-size: 10pt; color: ${C.g900}; display: block; margin-bottom: 3px; }
.cards .card p { margin: 0; font-size: 8pt; }
.cols + .cols { margin-top: 8px; }
table { width: 100%; border-collapse: collapse; font-size: 7.9pt; line-height: 1.36; margin: .2em 0 .7em; }
th { background: ${C.g800}; color: #fff; text-align: left; font-weight: 600; padding: 4px 7px; font-size: 7.4pt; letter-spacing: .2px; }
td { padding: 3.6px 7px; border-bottom: 1px solid #E3E8E5; vertical-align: top; }
tbody tr:nth-child(even) td { background: #F7F9F8; }
table.tight td { padding: 2.4px 6px; } table.tight { font-size: 7.5pt; }
td code { font-size: 7.1pt; white-space: nowrap; }
.note { background: ${C.paperL}; border-left: 3px solid ${C.g500}; padding: 6px 10px; margin: .4em 0 .6em; font-size: 8pt; line-height: 1.42; }
.shot { margin: 0; border: 1px solid #D5DDD9; background: #0B0F0E; }
.shot img { display: block; width: 100%; height: auto; }
.shot figcaption { background: #fff; font-family: "IBM Plex Mono", Consolas, monospace; font-size: 6.4pt; letter-spacing: .4px; color: ${C.ink2}; padding: 4px 6px 3px; line-height: 1.35; border-top: 1px solid #D5DDD9; }
.c2e .shot img, .c3e .shot img { height: 100%; max-height: 92mm; object-fit: contain; background: #0B0F0E; }
.c3e .shot img { max-height: 92mm; object-fit: contain; }
.pair { display: grid; grid-template-rows: auto auto; gap: 8px; }
.pair .shot img { max-height: 62mm; object-fit: cover; object-position: center; }
.fig { border: 1px solid #E3E8E5; padding: 8px 4px 4px; margin: 0 0 8px; }
.cap { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 6.4pt; letter-spacing: .7px; color: ${C.mute}; text-transform: uppercase; text-align: center; margin-top: 4px; }
.kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 5px; margin: .5em 0 .4em; }
.c2 .kpis { grid-template-columns: repeat(3, 1fr); }
.kpi { border: 1px solid #DDE3E0; border-top: 3px solid ${C.g500}; padding: 5px 6px 4px; }
.kpi b { display: block; font-family: "Space Grotesk", sans-serif; font-size: 13.5pt; line-height: 1.1; color: ${C.g800}; }
.kpi span { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 5.8pt; letter-spacing: .5px; text-transform: uppercase; color: ${C.mute}; }
.steps { list-style: none; counter-reset: s; padding: 0; margin: 0 0 .6em; }
.steps li { counter-increment: s; position: relative; padding: 0 0 6px 30px; margin: 0 0 4px; border-bottom: 1px dashed #E3E8E5; }
.steps li::before { content: counter(s); position: absolute; left: 0; top: 0; width: 20px; height: 20px; background: ${C.g800}; color: #fff; font-family: "IBM Plex Mono", monospace; font-size: 8pt; font-weight: 600; display: flex; align-items: center; justify-content: center; }
.steps li > b { display: block; font-family: "Space Grotesk", sans-serif; font-size: 9.4pt; color: ${C.g900}; }
.steps li span { display: block; color: ${C.ink2}; }
.chip { display: inline-block; font-family: "IBM Plex Mono", monospace; font-size: 6.6pt; letter-spacing: .4px; border: 1px solid ${C.g300}; color: ${C.g800}; padding: 1px 5px; margin: 0 2px 3px 0; background: #F3F8F6; }
pre { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 7pt; line-height: 1.42; margin: 0; white-space: pre-wrap; }
pre.term { background: #0B1412; color: #CFE7DD; padding: 9px 11px; border-left: 3px solid ${C.g500}; }
pre.tree { background: ${C.soft}; padding: 8px 10px; border-left: 3px solid ${C.g500}; font-size: 6.9pt; margin-bottom: 8px; }
.tour { position: relative; border: 1px solid #D5DDD9; }
.tour img { display: block; width: 100%; }
.mk { position: absolute; transform: translate(-50%, -50%); width: 15px; height: 15px; border-radius: 50%; background: ${C.g500}; color: #fff; font-family: "IBM Plex Mono", monospace; font-size: 7pt; font-weight: 700; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 0 2px #fff; }
.stack { display: grid; gap: 8px; }
.closing { margin-top: 14px; display: grid; grid-template-columns: 1fr 200px; gap: 0; background: linear-gradient(135deg, #000 0%, ${C.teal} 100%); color: ${C.paper}; padding: 14px 18px; }
.cl-big { font-family: "Space Grotesk", sans-serif; font-size: 12pt; line-height: 1.45; margin: 4px 0 0; color: #fff; }
.cl-qa { border-left: 1px solid rgba(236,231,208,.3); padding-left: 18px; display: flex; flex-direction: column; justify-content: center; }
.cl-qa b { font-family: "Space Grotesk", sans-serif; font-size: 20pt; color: ${C.g500}; line-height: 1.1; }
.cl-qa span { font-family: "IBM Plex Mono", monospace; font-size: 7pt; letter-spacing: 1px; text-transform: uppercase; color: ${C.g300}; margin-top: 4px; }
/* cover */
.cover { width: 297mm; height: 210mm; background: linear-gradient(135deg, #000 0%, ${C.teal} 100%); color: ${C.paper}; padding: 20mm 22mm 14mm; display: grid; grid-template-columns: 1.1fr .9fr; gap: 14mm; break-after: page; position: relative; overflow: hidden; }
.cover .brand { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 8.5pt; letter-spacing: 3.2px; color: ${C.g300}; }
.cover .t1 { font-family: "Space Grotesk", sans-serif; font-size: 37pt; font-weight: 600; letter-spacing: -1.4px; line-height: 1.02; color: #fff; margin-top: 26mm; }
.cover .t1 em { font-style: normal; color: ${C.g500}; }
.cover .rule { width: 70px; height: 5px; background: ${C.g500}; margin: 9mm 0 6mm; }
.cover .sub { font-size: 12pt; line-height: 1.5; max-width: 140mm; opacity: .94; }
.cover .meta { position: absolute; left: 22mm; bottom: 14mm; font-family: "IBM Plex Mono", Consolas, monospace; font-size: 7.2pt; letter-spacing: 1px; line-height: 1.8; color: ${C.g300}; }
.cover .art { display: grid; grid-template-rows: 1fr 1fr; gap: 6mm; margin-top: 6mm; height: 168mm; }
.cover .art div { border: 1px solid rgba(236,231,208,.25); background: #fff; overflow: hidden; position: relative; min-height: 0; }
.cover .art img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cover .art span { position: absolute; left: 0; bottom: 0; background: ${C.g800}; color: #fff; font-family: "IBM Plex Mono", monospace; font-size: 6.6pt; letter-spacing: 1px; padding: 3px 7px; }
/* agenda */
.ag { display: grid; grid-template-columns: 34px 1fr 40px; align-items: baseline; border-bottom: 1px solid #E3E8E5; padding: 7px 0 6px; }
.ag-n { font-family: "IBM Plex Mono", monospace; font-size: 9pt; color: ${C.g700}; font-weight: 600; }
.ag-t b { font-family: "Space Grotesk", sans-serif; font-size: 12.5pt; color: ${C.g900}; margin-right: 10px; }
.ag-t span { color: ${C.ink2}; font-size: 9pt; }
.ag-t em { display: block; font-style: normal; font-size: 7.4pt; color: ${C.mute}; margin-top: 2px; }
.ag-p { font-family: "IBM Plex Mono", monospace; font-size: 10pt; text-align: right; color: ${C.g800}; font-weight: 600; }
${CHART_CSS}
</style></head><body>
<section class="cover">
  <div>
    <div class="brand">ANVIL DRAW 3D · WEBINAR GUIDE</div>
    <div class="t1">From the first click<br>to the <em>finished part</em></div>
    <div class="rule"></div>
    <div class="sub">How a 2D engineering drawing becomes an exact, checked and editable 3D model — the app, the ARC engine, the checks, the report, sheet metal, the exports and the part library, with worked examples from real drawings.</div>
    <div class="meta">${date.toUpperCase()}<br>REVERSE-CAD · ARC ENGINE · OPENCASCADE KERNEL<br>FLOWCHARTS · SCREENSHOTS · ${PAGES.length + 2} PAGES</div>
  </div>
  <div class="art">
    <div><img src="${D}casing-1.jpg"><span>2D DRAWING IN</span></div>
    <div style="background:#0B0F0E"><img src="${S}18-casing-view.png" style="object-fit:cover;object-position:50% 45%"><span>3D MODEL OUT · CHECKED</span></div>
  </div>
</section>
<section class="pg">
  <header><div class="kick">Agenda</div><h1>What this webinar covers</h1><p class="lead">Seven parts, in the order you meet them when you use the app — from opening it to taking the finished files. Page numbers on the right.</p></header>
  <div class="bd">${agendaRows}</div>
  <footer><span>ANVIL DRAW 3D · WEBINAR GUIDE</span><span>AGENDA</span><span>2 / ${total}</span></footer>
</section>
${body}
</body></html>`;
}
