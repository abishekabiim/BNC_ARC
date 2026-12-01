# ANVIL DRAW 3D — Prompt or 2D drawing → 3D Model

(Named BNC ARC until 2026-10-15. The old name stays inside the code — the MCP server `bnc-arc-cad`, storage
keys, temp folders — and the engine is still called ARC; only the name people see changed.)

Type a prompt (e.g. **"Create a coffee mug"**) → an LLM adapter emits CAD DSL code → the
browser executes it → a CSG solid renders live in a Three.js viewer. Edit the code and
press Run to regenerate.

```
prompt ─► /api/generate (LLM adapter: Anthropic | mock) ─► DSL code
       ─► runtime executor (DSL → IR tree, in browser)
       ─► CSG evaluator (IR → Three.js mesh via three-bvh-csg)
       ─► R3F viewer (orbit, grid, auto-fit)
```

## Stack
- **Frontend:** React, TypeScript, Vite, Three.js, @react-three/fiber, @react-three/drei, three-bvh-csg
- **Backend:** Node.js, Express, TypeScript
- **LLM:** Anthropic Claude (Messages API) with a deterministic **mock** fallback

## The DSL
Millimetres, Z up. `box`/`cylinder` base on z=0, `sphere` centered at origin.
```js
box(width, depth, height)
cylinder(height, radius)            // also cylinder(height, rBottom, rTop)
sphere(radius)
union(a, b)        a.union(b)
subtract(a, b)     a.subtract(b)
shape.translate(x, y, z)
shape.rotateX(deg)  shape.rotateY(deg)  shape.rotateZ(deg)
// end with: return <shape>;
```
Example (coffee mug):
```js
const outer = cylinder(95, 42);
const inner = cylinder(88, 36).translate(0, 0, 8);
const body  = outer.subtract(inner);
const ringOuter = cylinder(14, 26).rotateX(90);
const ringInner = cylinder(20, 17).rotateX(90);
const handle = ringOuter.subtract(ringInner).translate(54, 0, 52);
return body.union(handle);
```

## LLM adapter
- **No key →** `mock` provider: pattern-matches the prompt (mug/cup, box, sphere, tube, bowl, …) to a built-in DSL template. Works fully offline.
- **`ANTHROPIC_API_KEY` set →** real Claude (`claude-sonnet-4-6` by default, override with `LLM_MODEL`). The DSL spec is sent as the system prompt so output is runnable.
- Force a provider with `LLM_PROVIDER=mock|anthropic`.

## Run

**Backend** (http://localhost:4001):
```bash
cd backend
npm install
npm run dev
# optional real LLM:  set ANTHROPIC_API_KEY=sk-ant-...   (PowerShell: $env:ANTHROPIC_API_KEY="...")
```

**Frontend** (http://localhost:5174, proxies `/api` → 4001):
```bash
cd frontend
npm install
npm run dev
```
Open the frontend, type a prompt, click **Generate** (it also auto-loads a mug on first open).
Edit the DSL in the side panel and press **▶ Run** (or Ctrl/Cmd+Enter).

**ARC engine — prompts fulfilled by Claude Code, no API key**

Switch the chat's engine toggle to **ARC**. Prompts are queued at `POST /api/mcp-request` and
picked up automatically by the backend's auto worker, which runs the Claude Code CLI headlessly
with the `bnc-arc-cad` MCP tools (`.mcp.json` at the repo root) and pushes the model into your
tab over SSE. One-time setup: Claude Code must be logged in on this machine (`claude` in a
terminal → `/login`, or put `CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token` in
`backend/.env`). The **ARC** badge in the top bar shows whether the worker is Live, Building, or
missing a login; `GET /api/worker/status` has the details. Worker settings are documented in
`backend/.env.example` (`ARC_*`). A Claude Code session can still claim requests by hand with
the `get_pending_request` MCP tool; pause the worker first with
`POST /api/worker/enabled {"enabled":false}` so they don't race.

## API
`POST /api/generate` — `{ "prompt": "Create a coffee mug" }` → `{ code, model, provider }`
`GET /api/health` → `{ "status": "ok", "provider": "mock" }`

## Layout
```
reverse-cad/
├── backend/src/
│   ├── index.ts            # express: POST /api/generate
│   ├── dsl-spec.ts         # DSL description (LLM system prompt)
│   └── llm/
│       ├── index.ts        # provider factory
│       ├── provider.ts     # interface + code extraction
│       ├── anthropic.ts    # Claude Messages API
│       └── mock.ts         # offline templates
├── frontend/src/
│   ├── App.tsx             # prompt input + code editor + viewer
│   ├── api.ts              # POST /api/generate
│   ├── cad/
│   │   ├── dsl.ts          # Shape + builders -> IR
│   │   ├── executor.ts     # run DSL code -> IR
│   │   └── evaluate.ts     # IR -> Three.js mesh (CSG)
│   └── components/Viewer.tsx
└── frontend/verify-cad.ts  # headless pipeline check (npx tsx verify-cad.ts)
```

## Display: shaded with edges, shaded, wireframe

The top bar's **Display** menu sets how the model is drawn, as in a CAD program. The choice is
kept for the next model and the next visit; the Edit tab's display buttons are the same choice.

- **Shaded with edges** — the faces, and every edge of the part over them in dark lines (light
  lines on a part too dark for dark ones). Edges are the borders between the solid's faces:
  sharp ones and tangent ones (where a fillet ends). The seam of a cylinder or a revolved face is
  not an edge of the part and is not drawn, and neither are the triangles the faces are made of.
- **Shaded** — the faces alone (what the app showed before; still the default).
- **Wireframe** — no faces. This one still shows the mesh's triangles, not the part's edges.

How it works, for whoever changes it:

- The edges are read from the mesh itself (`frontend/src/cad/feature-edges.ts`), not from a
  separately sampled curve, so a line lies exactly on the triangles it borders. The kernel meshes
  face by face and no vertex is shared between two faces: a triangle side used once is on a
  face's outline; where two different faces meet there it is an edge, where a face meets itself
  it is a seam. A mesh without faces (an STL) gets a line where two triangles meet at more than
  30 degrees.
- The lines are a child of the mesh they belong to (`components/featureEdgeLines.ts`), so they
  follow a part that is moved, hidden, exploded or resized. A part faded by selection or X-ray
  has its edges faded too.
- `polygonOffset` does nothing in this viewport: it uses a logarithmic depth buffer, the depth
  is written by the shader, and an offset applied before that is lost. The face shaders are
  patched instead to step back by one pixel of their own depth slope while edges are shown
  (`pushFacesBack`). In the other styles the depth is exactly what it was.
- Pictures taken of the viewport (the report PDF, the 2D drawing views) show the edges when they
  are on; the cards of Recent Projects never do.

## Type: part design, sheet metal, assembly

The top bar's **Type** menu says what kind of object is made, as a CAD program asks before a new file. The
choice goes with every request to the engines, decides the Export menu, and is kept between visits; a model
that plainly is sheet metal (it has `sheet()` parts) or an assembly (`assembly(body(…), …)`) sets it.

| Type | Built as | Export menu |
|---|---|---|
| **Part design** | one solid from features: extrude / revolve / loft, holes, pockets, fillets | STEP · STL · Parametric · STP · 2D Drawing |
| **Sheet metal** | `sheet(T, R, K)`: one thickness, bent; **no fillets** (refused) | the same + **DXF** (flat pattern) |
| **Assembly** | `assembly(body("name", shape, colour), …)`: every part a body of its own, in place | STEP · STL · Parametric · STP · 2D Drawing |

**Sheet metal** (`frontend/src/cad/sheetmetal.ts`, `SheetPart` in `cad/dsl.ts`):
- A bent part is `sm.profile([[x, z], …], width, side)` — the virtual-sharp corners of one face, every corner a
  bend of inside radius R (or its own: `[x, z, r]`), any angle; a tray is `sm.base()` + `sm.flange()`. Holes, slots and cut-outs go on
  their face (`sm.hole(seg, u, y, dia)`, `sm.slot`, `sm.cutout`) and appear in the folded part and the flat.
- **Whether it unfolds is decided by its class**, read from the SOLID on screen (`cad/sheet-unfold.ts`), so
  every cut made after bending and every part joined to it is in the flat pattern:

  | Class (sheet-metal bar) | How it is recognised | Unfold · DXF |
  |---|---|---|
  | **Bent sheet metal** (normal) | one thickness T everywhere: planes in pairs T apart, bends as coaxial cylinder pairs R and R+T | yes — the faces of one side are unrolled about the bends at R + K·T |
  | **Flat sheet** | one thickness, no bends | already flat; DXF of the blank |
  | **Formed sheet metal** (forming) | an emboss, louver, dimple or draw: doubly curved faces, or `sm.emboss` / `sm.louver` / `sm.formed("why")` / `formedSheet(shape, T)` | no — greyed out with the reason |
  | **Not sheet metal** | the thickness is not one value (a block, a machined part) | no — the bar says so |

  The unrolled faces are joined into ONE blank with its holes and cut-outs; the bend table is read off the
  bends (angle, inside R, BA = angle × (R + K·T), up/down). For a part made by `sheet()` alone this is the bend
  table's own flat (checked to 0.01 mm in `sheet-unfold.kernel.test.ts`). The bar has **Unfold / Fold** and
  **DXF**; the 2D drawing gains a FLAT PATTERN page (blank to scale, bend lines up/down, bend table). An
  assembly or a multi-part model keeps the flat patterns of its `sheet()` parts.
- **Unfold asks for the face to unfold from**, as a sheet-metal CAD program does:
  - Click **Unfold**, then click a flat wall of the part. The face under the cursor is highlighted.
  - That face stays where it is, and the blank lies flat in its plane around it.
  - The flat pattern, DXF and drawing are read from that face's side, so bends read up or down as seen
    from it.
  - **Largest face** unfolds from the biggest wall. **Cancel** or Esc stops picking.
  - A cut edge (the sheet's thickness) or a bend is refused, with the reason.
- **The blank is smooth.** Every unrolled edge becomes one line or one arc, and pieces that run straight on
  across a bend are merged. A curve that is neither (a slot cut through a bend after bending) becomes a few
  arcs within 0.05 mm. A rounded corner is therefore ONE round face of the blank, and the DXF is lines and arcs.
- `fillet()` / `chamfer()` of anything containing a sheet part is refused: the bends carry the radius and the
  edges stay as cut. For the engine the minimum-edge-radius rule and the draft question do not apply.
- Parametric export: the bent profile becomes ONE Pad of a fully constrained sketch (straight runs and bend
  arcs) plus a Pocket per cut-out.
- DXF (`flatPatternsToDxf`): AutoCAD R12, in mm, with the blank's lower-left corner at the origin. Layers:
  OUTLINE and CUT (the blank, lines and arcs), BEND_UP (red) / BEND_DOWN (blue), DIMENSIONS (yellow) and NOTES
  (green). The owner had dimensions removed and asked for them back on 2026-10-22, with symbols for the bend
  direction instead of the words: each bend note reads `↑ ∠90° R2` (up) or `↓ ∠90° R2` (down), and the title
  block keys the symbols. Dimensions and notes are DRAWN as polylines (`cad/flatDimensions.ts`, a stroke font),
  and each bend line is drawn as its dashes, separate LINE pieces (`dashesOf`): ANVIL CAD skips TEXT and
  DIMENSION entities and draws every line type solid. A laser shop switches DIMENSIONS and NOTES off.
  Every extension line starts ON its feature — the bend line's end, the end of the hole's axis line, the blank's
  own edge — so each dimension can be followed to what it measures (owner: "every line should be complete").
  The CENTER layer (magenta) holds the axis lines of every hole and cut-out, dash-dot as pieces; holes on one
  line share one axis. A note along a vertical bend line is turned with it, so its arrow is chosen to point up
  or down THE PAGE (`pageArrow`: "→" is page-up in a note turned 90°), as the level key under the title does.
  The blank's own steps (a notch, a tab, a knuckle gap: straight outline edges off its border, 2 mm or longer)
  are dimensioned from the datum edges too.
- One bend is one bend line: faces unrolled round one axis together are one bend, and bends turned the same way
  about one axis with one radius, lying edge to edge in the flat, are joined (`joinCurls` in `sheet-unfold.ts`).
  A hinge curl made of three 100° corners about one centre therefore reads `↑ ∠300° R2.5`, as its drawing does
  (it had shown as three `∠100°` lines: the solid has 0.02 mm flat slivers between the arcs).
- And the curl is BUILT as one: in `solveProfile`, bends turned the same way about one centre with a straight run
  under max(0.05, 0.02·T) between them `continue` into each other and are drawn as ONE arc through their whole
  turn (one inside and one outside face, no line across the knuckle — the owner had seen three); a free end
  closer than that to its bend is trimmed to the bend. The bend table counts the curl as one bend. A curl of a
  full turn or more is refused.

**Assembly:** each body is its own part in STEP (named), in Parametric (a PartDesign body each) and in the
parts list — a 2D drawing page of item, name, quantity and size (`lib/partsList.ts`); identical parts share a
name and are counted.

The ARC engine is told the type in its task (`MODEL_TYPE_RULES` in `backend/src/mcp-worker.ts`, "Model types"
in `worker/ARC_WORKER_PROMPT.md`); `build-cli` prints a `SHEET METAL` line per part (flat size, bends, or why it
cannot unfold) and a `SHEET CLASS (from the solid)` line — the class the app will show (add `--sheet` to read
a model made without `sheet()`). The engine's tools (`.mcp.json`) point at this checkout's `mcp-server`, whose script checker
knows the sheet-metal commands.

## Report: the 2D drawing against the 3D model

The top bar's **Report** button opens the dimension report of the model on screen:

- **2D drawing** — the sheet as it was given, its overall size, material and weight where
  stated, and how many callouts were read off it.
- **3D model** — what the app measures on the built solid: size, volume, surface area, weight,
  the radius of every round face and circular edge, where its flat faces lie along X, Y and Z,
  and the script's parameters as they stand in PARAMS.
- **Drawing against model** — one row per callout: the drawing's value, the model's, the
  difference, the result, and how the row is known. *Measured*: the kernel measured it on the
  solid at a known place — the overall size, the distance between two flat faces the row names
  (`at`), a hole in the callout's count. *On the solid*: a face or an edge of that radius
  exists on the solid (it does not say where). *Parameter*: the script's parameter holds it —
  the PARAMS value as it stands now, so an edit shows as a mismatch at once. *Engine*: stated
  by the ARC engine from its reading of the drawing and not confirmed by a measurement. A row
  the engine calls "ok" whose own two figures differ is shown as a mismatch, and so is one
  whose named faces measure another distance.

Where the table comes from:

- A **2D → 3D build** writes it before its push (step 4a of the task, `--measure` on its
  build-cli run), the backend sends it to the browser with the model, and it is filed in the
  reference library beside the model as `report.json`.
- **Compare with a drawing** (in the report window) asks the engine to hold the model on
  screen against a drawing and report what differs — nothing is changed
  (`POST /api/mcp-request` with `kind: "drawing-check", reportOnly: true`). **Correct the
  model** runs the correcting check described below.
- `POST /api/preview` accepts a `report` beside `dsl` and `target`, so a stored model can be
  shown with its `report.json`. A report's `part` block (name, w/d/h, weight, material) is
  taken as the model's target when the push carries none, and the drawing sheets kept in the
  part's library folder are shown beside it (`GET /api/reference-sheet/<slug>/<file>`).

**Report ▸ Download PDF** (top bar, available whenever a model is on screen) makes the report
as a PDF: the verdict, the drawing's sheets beside pictures of the model (front, top, right,
isometric), both sets of figures, the comparison table with mismatches printed dark, the
parameters. **Report ▸ View report** opens the same on screen, where the model can be compared
with a drawing and the table taken as CSV.
Code: `frontend/src/cad/dimension-report.ts` (the rows and verdict),
`frontend/src/cad/model-facts.ts` (what the solid has — shared with
`build-cli --measure`), `frontend/src/cad/export/reportPdf.ts` (the PDF),
`frontend/src/components/ReportPanel.tsx`, `backend/src/drawing-check.ts`.

## Parametric export of a model built here

Export ▸ Parametric writes the model's own script as a PartDesign feature tree
(`backend/tools/parametric/arc_parametric.py`, in the BNC CAD kernel): sketch-based shapes as
Pad / Pocket / Revolution / Groove, `circularPattern` of one shape as that feature and a
PolarPattern, every sketch fully constrained. Since 2026-10-12:

- **Fillets on chosen edges export as Fillets.** `fillet(shape, r, region)` and the mixed-radius
  form are picked on the rebuilt body by the app kernel's own rule (sharp edges whose middle
  lies in a region) and kept when they reproduce the model's solid. Before, such a model came
  out as "NOT parametric: solids kept as fixed geometry".
- **Radii that meet at a corner are one operation** (R1 with R0.9 at a boss root): a PartDesign
  Fillet has one radius, so that blend is one Part Fillet, each edge at its radius, on a body
  that holds the features under it. The report's notes say so.
- **One free-form body minus another is a Part Cut of the two bodies** (the rounded outside of
  a shell minus its rounded cavity): a PartDesign Boolean of two such bodies does not finish in
  this kernel — the plain cut takes under a second.
- How a script is written decides how it exports: see "Write the script the way the part would
  be modelled by hand" in `backend/worker/ARC_WORKER_PROMPT.md`. The stored Model Mania knob is
  the worked example: 2 bodies, 8 Revolutions, 3 Pockets, a Groove, a PolarPattern, a Pad,
  3 Fillets, 13 sketches with 0 degrees of freedom.

## Draft angle: built, checked, asked for

Plastic (moulded) and cast parts are modelled with a draft angle on every wall along the pull direction.

- **Built** with `draft(shape, { angle, direction, neutral })`: the walls tilt about the plane at `neutral`
  (where the drawing's size holds); a positive angle narrows the shape towards +direction. The hollow is
  drafted with the same angle and plane, so the wall keeps its thickness.
- **Checked**: `build-cli --measure` prints `tilted flat faces  1.5deg from Z x8` and the corner cones'
  half-angle; the Report marks the angle row "on the solid". A 2D → 3D run cannot push a model whose report
  lists a callout as `missing`.
- **Asked for** when neither the prompt nor the drawing states it. The engine puts ONE question into the chat
  of the request and waits:

      npx tsx reverse-cad/mcp-server/src/ask-cli.ts <request id> "<question>" --suggest=1,1.5,2 --unit=deg

  `POST /api/mcp-request/:id/question` stores it, the chat shows it with the suggestions as buttons, the
  user's choice or typed answer goes to `POST /api/mcp-request/:id/answer`, and the engine's held
  `GET /api/mcp-request/:id/answer?wait=100` returns it (`ANSWER: 1.5`). The wait does not count against the
  run's time limit. No answer in 15 minutes (`ARC_ASK_TIMEOUT_MIN`): the engine builds with 1° (plastic) or
  2° (casting) and says the angle was assumed.

Code: `backend/src/ask.ts`, `mcp-server/src/ask-cli.ts`, step 2a of the task in `backend/src/mcp-worker.ts`,
"PLASTIC AND CAST PARTS MUST HAVE A DRAFT ANGLE" in `backend/worker/ARC_WORKER_PROMPT.md`,
`frontend/src/components/ChatPanel.tsx` (`ChatQuestion`).

## No sharp edges: a minimum edge radius on every part

No part is built with knife-sharp edges. Every edge the drawing or prompt does not dimension is rounded at a
minimum edge radius — 0.5 mm unless a general note on the sheet ("BREAK ALL SHARP EDGES 0.3") or the prompt
gives another. It is a slider on the model: `Minimum edge radius 0.5`.

- **Built** with `fillet(part, RMIN, "break")`: every sharp edge that has room for a round gets one — at RMIN,
  at RMIN/2 where the faces beside the edge are narrow (the tip of a thin rib), none on a step smaller than
  that (a 0.2 deep grip groove, raised lettering). It never fails a build and leaves the script's own radii
  alone. An edge with a callout keeps its callout.
- **In this order**: each simple solid's own edges before it is joined or cut; a hollow as ONE solid (cavity
  minus ribs and bosses, plus a slab under the open face) rounded in one operation; features smaller than the
  radius after that; one cut of the hollow from the outside; one last pass for the edges that cut made.
- **Checked** — a gate, like `--expect`: `build-cli … --min-radius=0.5` prints `SHARP EDGE CHECK PASSED` or
  fails the build, naming the sharp edges that have room for a round. `--measure`, the Report window and the
  PDF show how many edges are still sharp and how much face the roomiest of them has beside it;
  `mcp-server/src/sharp-cli.mts <file.dsl> [x0,x1,y0,y1,z0,z1 …]` says where they are.

Stored models are not re-worked in bulk: the rule applies to what is built from now on, and to a stored model
when its drawing is built again.

Code: `breakEdges` / `sharpEdgeSummary` in `frontend/src/cad/kernel/occt/ops.ts`, `sharpEdgeCheck` in
`frontend/src/cad/model-facts.ts`, step 3a of the task in `backend/src/mcp-worker.ts`, "NO SHARP EDGES" in
`backend/worker/ARC_WORKER_PROMPT.md`; tests `frontend/src/cad/kernel/occt/break-edges.test.ts`.

## Imported STEP: always editable — and a parametric download is parametric

Two rules, both the user's (2026-10-12): *"every imported step files should be editable"* and
*"if user convert to parametric it only should download in parametric only"*.

**Every imported STEP comes back as an editable script** (`POST /api/import/step-script`). What
the converter reads as features — pads, turned profiles, holes, patterns, lofts through sections
— has parameters, as before. What it cannot read is no longer dropped, and the import no longer
fails with "could not be made editable": the script names the piece,

    solid1 = box(393.682, 55.171, 91.305, "imported:842ca2cd8f38f704")

and the piece's own STEP — exactly as it is in the file — is kept by the backend
(`backend/assets/imported-solids/<key>.step`, served at `GET /api/imported-solid/<key>`). The
three numbers are only the piece's size; the key is the SHA-1 of its STEP data. The kernel builds
the real geometry there (browser worker and `build-cli` alike), so nothing shown in the app is an
approximation. Before a part is kept whole, its **round holes are read on their own**
(`by_holes`): each full cylinder is filled and cut out again as a feature, so even a moulding
nothing else is read from gets `Hole diameter …` parameters. The status line says what is
parametric and what is kept as it is; `report.script_fixed` lists the kept pieces.

**A parametric FCStd holds no fixed geometry.** For the file, a piece no pad, turned profile or
loft says is read by its **layers** (`by_layers`): sliced along the direction most of its surface
runs along (draft allowed for), each slice drawn as the cut shows it — lines, arcs, circles,
splines, holes included, in one fully constrained sketch — and extruded over its own layer;
slices with one outline are one pad. Walls that run along the axis come out exact; leaning or
curved walls as steps of thin pads, and the report says how far that is from the part
(`match: "explained"`, the volume and area deviation, `stats.layers`). A model's own feature tree
that would leave a piece as fixed geometry is read from its solid the same way. And the app does
not hand over a file that still holds fixed geometry: it says "Not downloaded: …" instead
(`notParametric`, `frontend/src/cad/export/parametricPayload.ts`).

The script is built once in the app's own kernel before it is offered, as before. Should the
features not rebuild into the part there, the app still gets an editable part: the converter also
hands over the part **kept whole** (`report.script_kept` — every solid as it is, its size the one
parameter), and the route falls back to that (`report.script_features_not_rebuilt` says why).

Measured on production mouldings, none of which had any reading before (2026-10-12):

| STEP | faces | as a script (import) | as a parametric file |
|---|---|---|---|
| 208 KB | 84 | 80 s · `Hole diameter 3.5` (3 holes) · rebuilt to 0.05 % | 33 pads + 3 pockets · 36 / 36 sketches constrained · 0.57 % by volume · 2.5 min |
| 257 KB | — | — | 32 pads + 3 pockets · 35 / 35 · 0.55 % · 4 min |
| 640 KB | — | — | 32 pads · 32 / 32 · 0.22 % · 3.5 min |
| 5.2 MB | 1670 | 4 min · four hole diameters (6 slanted holes) · rebuilt to 0.003 % | not run |

The slice count (`StepRecogniser.LAYERS`, 32) is a measured value: at 40 the same parts were not
uniformly closer, and at 66 a Part Design pad stops fusing onto the thin one below it. The default
modelling standard allows 0.5 % by volume; a sliced part just outside that is reported as such.

Code: `DslWriter.fixed`, `StepRecogniser.by_holes` / `by_layers` / `outline_as_cut`,
`SketchBuilder.build_wires` in `backend/tools/parametric/arc_parametric.py`;
`backend/src/imported-solids.ts`; `frontend/src/cad/imported-solids.ts`, the `imported` node in
`frontend/src/cad/dsl.ts`, `OcctOps.importedSolid`. Tests: `backend/src/imported-solids.test.ts`,
"a part no pad, turned profile or loft is read from" in `backend/src/parametric-export.test.ts`,
`frontend/src/cad/imported-solids.test.ts`, "a piece of an imported part that no feature was read
for" in `frontend/src/cad/step-script.test.ts`.

### "The CAD kernel keeps stalling on this file" — what it was (2026-10-13)

A STEP exported from this app (a moulded cover: every edge rounded, lettering, 516 faces) was
imported again and sent to Parametric ▸ Convert imported STEP. After nine minutes: *"STEP →
parametric failed: The CAD kernel keeps stalling on this file. Its geometry may be damaged"*.
The file was sound and the kernel was not hung. Four things were wrong, and each is a rule now:

1. **A sign of life in every phase.** The backend ends a kernel run whose progress file has not
   been touched for four minutes. The file was touched only while features were *read*; building
   them, checking and writing touched nothing. It is now touched every few seconds from a thread
   of the kernel's own (`alive()` in `arc_parametric.py`) — which only runs between two calls
   into the kernel, so silence means one call that does not come back — and it says the phase
   (`reading` · `building` · `checking` · `writing`). The backend starts a run again only where
   that can help (a solid that could not be *read* is then read by its slices) and otherwise
   ends at once and says where (`afterStall` in `backend/src/parametric-export.ts`). It never
   says a file is damaged: a kernel that does not answer says nothing about the geometry.
2. **A slice's free curves are held by one Block constraint each**, not by two dimensions on
   every pole of every spline: slices of 140 – 190 edges came to 2 100 – 2 900 constraints and
   took 35 – 117 s *each* to solve (36 of them). Blocked, the same sketches solve in 0.2 s. An
   arc is held by its centre, its radius and one coordinate of each end — both ends and the
   radius leave a half circle (lettering) one constraint the solver calls redundant.
3. **A slice the kernel's join leaves out is found out.** PartDesign's Pad, joining a slice that
   lies flat on the body with part of its outline within a micrometre of the one below, hands
   the body back *unchanged* — no error; the part is short by a slice (two of 36 on that cover,
   4 % of its volume). After every slice-pad the body must have grown by it; if not, the pad is
   given 0.002 mm of reach below its own plane ("Two lengths"), which the kernel takes, and the
   body is measured again (`BodyBuilder.joined`). The report says how many pads that was.
   Measured beside it, so as not to try again: an overlap between ALL slices makes the stack
   wrong (35 % off); edges are only called "the same as the one below" within 5 µm
   (`LAYER_SAME`) — at 23 µm, about one slice's draft on that cover, slices came out alternately
   snapped and not.
4. **The reference build of a stack is plain geometry.** For a PartDesign file the slices were
   also joined as 35 chained fuse *features* (4½ minutes; each names every face of a stack that
   has thousands) and a Cut feature that ended in "a fatal error occurred when running boolean
   operation" — only to be removed again once the body stood. They are joined once, as geometry,
   its seams cleaned (`removeSplitter`), and that solid is what the body is held against.

The same file now: 36 pads + 1 pocket in one body, 37 of 37 sketches fully constrained, nothing
kept as fixed geometry, volume within 0.15 % of the STEP, in about 9 minutes. It is still a
stack of slices — the report says so (`match: "explained"`) — because a STEP carries no
features; the same model converted from its own script (Parametric ▸ from the model) has them.

## Direct fix: the STEP edited where the drawing says it differs

The user's question (2026-10-13): *"can we edit STP directly based on mismatches identified"*.
Yes — the Report window (top bar ▸ Report ▸ View report) has a section **Correct in the
model**. Once the model has been compared with its drawing, every mismatching row is either
planned as an edit of the solid itself, or listed with the reason it cannot be one; **Fix N in
the model** makes the edits, the rows are measured again on the edited solid, and **Export ▾ →
STEP** gives the corrected file. **Undo the direct fix** puts the model back.

A part imported from a STEP file has no history, so there is no dimension to change: the solid
is edited as it stands. Three edits, each a form of `offset()` in the script (so they are
visible there, and removable):

| In the script | What it does | Used for |
|---|---|---|
| `offset(part, d, "z", 12)` | the flat faces at Z 12 move to Z 12 + d — with the rounds that blend into them (a filleted pocket floor goes deeper with its fillets, a rounded boss grows with its round-over); the walls beside them are continued, or cut where the face now is | a length between two flat faces: a thickness, a step, a boss height, a slot width, an overall size that ends in a flat face |
| `offset(part, d, "x", 140, "above")` (or `"below"`) | the part is cut at X 140 and everything above moves by d: longer with the cross-section at the cut, or shorter by what is taken out | an overall size of a part with no flat end; chain dimensions where everything beyond must move too |
| `offset(part, d, "r", 3.5)` | every FULL round face of radius 3.5 (a hole, a pin) gets radius 3.5 + d: a hole is cut wider, or filled and cut again; a pin is clad or turned down | a diameter no parameter holds |

plus the fourth, which is no edit of geometry: a row a `Param.number` holds is corrected by
setting the parameter (the label keeps carrying the value: `Hole diameter 3.5` → `3.6`).

**How a row gets its edit** (`frontend/src/cad/direct-fix.ts`, `planDirectFix`): the row must
say where it is measured — the comparison's `at` (`{axis, from, to}` between two flat faces,
or `{axis, overall}`), or it is one of the app's own overall-size rows. Where several edits
would put the row right (move the far face, move the near face, stretch between them), the one
is taken that leaves the most OTHER rows agreeing with the drawing — that is how chain
dimensions decide which face moves — and, all else equal, the least change (one face). A
diameter is resized only when the solid has exactly the callout's count of full round faces of
that size.

**What it does not do, and says so per row:** a round between two faces (a fillet radius), an
angle (draft, taper, chamfer), a length whose place the comparison does not give, a feature
the model does not have, a weight. Those stay mismatches, to be corrected in the script or by
the ARC engine's "Correct the model". A part is shortened only where its cross-section is
constant; with draft (up to 5°) it is only lengthened (the piece put in is straight).

**Nothing is taken on trust:**
- every edit is proven by a build before it is kept (`applyDirectFixChecked`); one the kernel
  cannot make, or makes with a flaw it notes (a step at a joint), is left out and named;
- the kernel throws when the solid does not have the face, the radius or the material an edit
  names, and lists what it has;
- an overall size that ends in a curve is read off triangles on screen, a few hundredths
  short — before such a part is stretched the kernel measures its surfaces
  (`TopologyMap.exactBox`), and the edit is planned from that;
- afterwards the report measures each row again at its (moved) place: a correction that did
  not land is a mismatch, whatever was intended.

The ARC engine's correcting drawing check uses the same three forms on a piece kept from an
imported file (`backend/worker/ARC_WORKER_PROMPT.md`, "`box(w, d, h, "imported:<key>")` is NOT
a block"); they are extra arguments of `offset()` and not new words because the engine's
validator knows `offset()` and refuses names it does not.

Measured on a real 393 mm moulding (208 KB STEP, 79 faces, kept exactly as in the file): import
100 s; a comparison with five mismatches gave three edits (a screw boss 1 mm longer, a rim face
0.5 mm in, three holes Ø3.5 → Ø3.6 by their parameter) and two reasons (no flat end and no
constant cross-section along X for the overall length; a blend radius); the fix took 22 s; the
exported STEP, read back, has flat faces at Z −228.19 and Y 72.30 and three R1.8 holes.

Code: `OcctOps.moveFaces` / `stretch` / `resizeRound` in
`frontend/src/cad/kernel/occt/ops.ts`; the `offset` node in `frontend/src/cad/dsl.ts`;
`frontend/src/cad/direct-fix.ts`; the "Correct in the model" section of
`frontend/src/components/ReportPanel.tsx`; `onFixDirectly` in `frontend/src/App.tsx`. Tests:
`frontend/src/cad/kernel/occt/direct-edit.test.ts` (the three edits on blocks, pockets with
fillets, rounded and drafted bosses, a piece read from a STEP),
`frontend/src/cad/direct-fix.test.ts` (report → plan → edited script → rebuilt solid → report
again), "corrects a piece kept from an imported STEP by a direct edit" in
`backend/src/mcp-worker.test.ts`.

## Parametric: editable STEP, modelling standard, drawing check
Three things the top bar's **Parametric** menu and **Import STEP** do, all on the backend's
CAD kernel (BNC CAD / FreeCAD, `backend/tools/parametric/arc_parametric.py`):

- **A STEP becomes editable.** A STEP has no history. When one is shown — imported, or the
  result of a 2D → 3D build — its features are read back out of the solid and returned as the
  app's own script with its dimensions as parameters (`POST /api/import/step-script`): that
  fills PARAMS. The script is built once with the app's kernel before it is offered
  (`backend/src/script-check.ts`); only one that rebuilds to the STEP's volume is used.
- **A modelling standard (skill file) governs the output.** `backend/assets/standards/SKILL.md`
  is the default and documents every rule; `EXAMPLE-company-standard.md` is one to edit. A
  standard is Markdown with a fenced ```` ```json standards ```` block: names of features and
  sketches, parameter labels, a parameter table in the FCStd that the features take their
  values from, arcs for facets or not, and what a finished file must satisfy. Load one from
  Parametric ▸ *Load standards file…* (`GET/POST/DELETE /api/standards`,
  `backend/src/standards.ts`); it then applies to every conversion, and the export's status
  line says what was applied and what the file does not meet.
- **A model is checked against its 2D drawing.** Parametric ▸ *Check against 2D drawing…* sends
  the model on screen (its script, with the PARAMS values as they stand) and the drawing to the
  ARC engine as a `drawing-check` request. The engine lists the drawing's callouts, holds each
  against the script's parameters, corrects only what differs, pushes the corrected model, and
  writes the comparison the chat then shows (`backend/src/drawing-check.ts`, the task in
  `backend/src/mcp-worker.ts`). This is how a wrong 2D → 3D result, or a part that only exists
  as a STEP, is put right without building it again. A loaded standard is handed to the engine
  with every request.

## Recent Projects: the objects that were downloaded
The left nav's **Recent Projects** fills the content area with every model the
user has downloaded, newest first, grouped by month, each under its object's name with a
picture, its date, size and place. A card is opened in the workbench, downloaded again, renamed
or taken off the list; the search box and the format keys narrow it.

- **Two sources, one list** (`backend/src/recent-projects.ts`). Every download the app makes is
  recorded: the file, the object's name, a picture of what was on screen, and — for a model built
  here — its script with the PARAMS values it was exported at (`POST /api/recent-projects`, sent
  from `triggerDownload` in `frontend/src/App.tsx`). And the folders the user keeps downloads in
  are read in place; they are added on the page ("Where your downloads are"). An entry is a
  file, known by its content (SHA-1): a download that later turns up in a watched folder is one
  entry, and its name and picture follow the file when it is renamed or moved.
- **Each object once.** Every STEP export is a new file (its header carries the time), so the same
  part downloaded again is another entry. The list shows one card per object (same name, case and
  punctuation aside): the newest download, with "N downloads" when there are more. Remove and
  rename act on the whole object, or the next older download would take the card's place. Files
  with no name ("Unnamed object") are never merged.
- **Nothing downloaded while a sheet-metal part is unfolded is kept** (its picture would be the flat
  blank on screen): `rememberDownloadRef` in `App.tsx` returns while `unfolded`.
- **Nothing in a watched folder is ever changed.** A name given on the page is kept beside the
  list; "remove" hides the entry (and can be undone); only the app's own copy of a download is
  ever deleted, and that is asked about first. The store is `backend/assets/recent-projects/`
  (`index.json`, `files/`, `thumbs/`, `scripts/` — not under version control); the newest 100
  downloads keep their file there.
- **The object's name.** A download is called after the object, not after the request: the
  engine's name for a part it built from a drawing, else the name of the file that was imported
  or the project that was opened, else — as before — the typed prompt (`objectName` in
  `App.tsx`). In the list, a file called after a request ("create-a-3d-model-of-this-image-…")
  or after nothing ("bnc-arc-model-…") is an *Unnamed object* until it is given a name.
- **Opening.** An entry with a script opens as the model it was (parameters and all); a STEP
  opens the way Import STEP opens it; an STL as the mesh it is. Other formats are downloaded.
- **Pictures** are rendered in a throwaway offscreen context (`frontend/src/lib/thumbCapture.ts`),
  never in the viewport: at the moment of a download, and by *Render previews* for files that
  came from a folder.

Page: `frontend/src/components/RecentProjectsPage.tsx`, read-out helpers in
`frontend/src/lib/recentProjects.ts`, styles `.rproj-*` in `styles.css`. Tests:
`backend/src/recent-projects.test.ts`, `frontend/src/lib/recentProjects.test.ts`.

## Scope
Minimum BNC ARC workflow only: prompt → DSL → execute → render, with box/cylinder/sphere/
union/subtract (+ transforms). **No** STEP import, feature recognition, or reconstruction.

> Note: the browser executor runs generated code via the Function constructor — fine for a
> local tool, not hardened. A Web Worker sandbox is the production path (out of scope here).
```
