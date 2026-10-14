# Building or fixing a 3D model from a 2D drawing

Read this before writing or changing a model script (DSL) by hand: a part the owner sent, a stored part to
correct, or a change to how the engine models. The unattended engine follows the same rules from
`reverse-cad/backend/worker/ARC_WORKER_PROMPT.md`; if a rule here changes, change it there too.

## Contents
1. What "done" means here
2. Read the drawing before modelling
3. Edges: fillet, chamfer, minimum radius
4. Plastic and cast parts: draft
5. Write the script the way the part is modelled by hand
6. The gates (commands) and what each one cannot see
7. Validate against the drawing: about five passes
8. Deliver
9. Kernel and DSL pitfalls (measured, do not rediscover)

## 1. What "done" means here

The delivered model IS the drawing, callout for callout: overall size, every hole, every radius, every
draft, every repeated feature in its count. The owner chose accuracy over speed explicitly ("accept
multi-minute builds for the accuracy"). So there is no time budget on a build, effort stays High, and the
size gate is never skipped or weakened. A model that passes the size and hole checks but has a feature of
the wrong KIND (a groove built as a rail, a gap built as a hole, an arc approximated by facets) is wrong to
them. A callout you know is not in the model means the model is not finished. Listing it as "missing" in
the report is not a delivery.

When a radius or feature cannot be made at the drawing's value, make the nearest that fits, then SAY so (in
the reply and as a mismatch row in the report). Example: on the Model Mania knob the boss-root round is
R0.9 against R1.0, because R1 does not fit beside the channel's own R1 corner.

## 2. Read the drawing before modelling

- **List every callout and every dashed line first**, and write which geometry each one controls. An
  unexplained number is a missing feature, not a spare one. Follow each dimension's extension lines (often a
  different colour from the outline) to see what it spans: on one sheet both "70" and "80" were true, of
  different things (a chain dimension). When two callouts disagree, one measures a feature you have not
  modelled yet.
- **Classify every closed curve** in every view before building: through hole, blind pocket, bore step,
  raised edge, or just a tangent/silhouette line. Concentric circles mean wall, step or chamfer; decide from
  the section view. **A gap is not a hole:** a hole has ink all round in the view that shows it, a gap runs
  off the end of the feature.
- **Sketches as drawn:** build profiles from the arcs and tangent lines actually drawn, at the stated radii.
  Do not use a rounded rectangle, a polygon, or a fillet added afterwards. Every R/Ø belongs to the curve its
  leader touches.
- **Count repeated features in every view.** One drawing showed 9 grooves; the first model had 8. A drawing
  may deliberately draw only ONE of a pattern; the others show as traces in another view.
- **Bracketed or section-only numbers are faces too** (`(8)` web end, `2.1` boss face).
- **The isometric is the authority on form** (raised vs recessed); **the orthographic views on numbers.**
- **The model's outline must be the same curve as the drawing's.** Digitise the drawing's outline (station
  along the axis → half-width), take the same table off the built mesh, and compare station by station until
  the mean gap is about 0.1–0.2 mm and nothing is more than about 0.5 mm off. Check the drawing's scale in
  BOTH directions (tutorial sheets are often anisotropic). A printed number the drawn outline contradicts is
  a misprint: use the drawn size and say so.
- **`target.massG` is the SHEET's mass**, never the model's own measured mass (once it compared the model
  with itself).
- **Zooming into the drawing:** crop and enlarge regions with `sharp`
  (`reverse-cad/backend/node_modules/sharp`) into a PNG, then read it. The unattended engine cannot run
  Python; `node` works.

## 3. Edges: fillet, chamfer, minimum radius

- **Reading the sheet:** fillet = `R` callout, arc tangent to both faces, smooth blend in the iso view.
  Chamfer = `C1`, `1 x 45°`, `a x b`, `d x angle`: a straight line across the corner, a flat band with two hard
  edges in the iso view. General notes ("ALL FILLETS R2", "BREAK SHARP EDGES 0.5") cover unlabelled edges.
- **Where each belongs:** inside corners, castings, forgings, mouldings, rib/boss roots, pocket corners and
  sheet bends get fillets. Machined outer edges, hole lead-ins, shaft ends and thread starts get chamfers
  (hex faces 30°, countersinks 90°). In a mating pair the hole gets the chamfer and the shaft the fillet. The
  drawing always overrides.
- **No sharp edges (owner's rule, 2026-10-12):** every edge the drawing does not dimension is rounded at the
  minimum edge radius, 0.5 mm unless a general note or the prompt says otherwise. Make it a parameter,
  `Param.number("Minimum edge radius 0.5", …)`, and apply it with `fillet(part, RMIN, "break")`: every sharp
  edge with room gets RMIN (RMIN/2 where the faces beside it are narrow); it never fails a build. Edges WITH
  a callout keep it (a chamfer stays a chamfer).
- **Order that works:**
  1. Round each simple solid's own edges BEFORE it is joined or cut.
  2. Treat the hollow as ONE solid (cavity minus ribs, minus bosses with their holes, minus webs, plus a slab
     under the open face) and give it one `fillet(hollow, RMIN, "break")`.
  3. Add features smaller than RMIN (0.2 grooves, 0.3 lettering) AFTER the edges are round.
  4. Make one `subtract(outside, hollow)`.
  5. Finish with one last `"break"` pass for the edges that cut made.

  Never cut a finished, rounded solid with a cutter face lying IN one of its faces: it leaves sliver edges.
  A rounded parting edge on a drafted block shrinks the widest section: widen the block by
  `RMIN * sin(a) / tan((90° − a) / 2)` per side.
- **"Every inside edge filleted"** = fillet the VOID solid in one operation (`fillet(shape, r, region[, r2,
  region2])` takes regions and mixed radii in one go).
- **Fillets in the DSL:** `fillet/chamfer(s, x)` hits every edge, so use it only on a sub-solid before a
  union. Use `filletEdges/chamferEdges(s, refs, x)` for named edges. Every R and C callout maps to exactly one
  feature. Always overlap solids, never join them tangent-only.

## 4. Plastic and cast parts: draft

- **The rule (owner, 2026-10-12):** every moulded or cast part has a draft angle on every wall along the pull
  direction, outside and inside. The angle comes from, in order: the prompt, then the drawing (bracketed or
  not, shown once in one section, e.g. `(1.5°)`), then **a question to the user**. A sheet without a draft
  callout is NOT permission for vertical walls. When you build such a part yourself and nothing states the
  angle, ask the user before building. The unattended engine asks through
  `npx tsx reverse-cad/mcp-server/src/ask-cli.ts <id> "<question>" --suggest=1,1.5,2 --unit=deg`; with no
  answer in 15 min it uses 1° (plastic) / 2° (casting) and says so. This is the only question the engine may
  ask.
- **How it is modelled:** plain block at the sheet's size → `fillet` the plan corners →
  `draft(s, { angle, direction: "z", neutral })` → `fillet` the top edge → cut. `neutral` is the plane where
  the sheet's size holds (the parting plane, shoulder or open face). A positive angle gets smaller towards
  +direction. Draft the cavity cutter with the same angle and neutral plane so the wall keeps its thickness.
  Cutters for features "x deep" in a drafted wall are rotated by the draft angle.
- **Verified only on the solid:** `build-cli --measure` must print `tilted flat faces 1.5deg from Z x8` (and
  the corner cones' half-angle). No such line means no draft, whatever the script says. The kernel's `draft()`
  once silently did nothing for weeks (a wrong constructor name, caught and ignored).

## 5. Write the script the way the part is modelled by hand

The script is also exported as a parametric feature tree (Export ▸ Parametric), and its style decides
whether that tree is clean:
- A sector is `revolve(sk, { angle: 33.4, axis: "y" })` (partial angles work, negative too), not a full turn
  cut down with `intersect()`.
- An arc the drawing shows is an arc: a profile with `sk.arc(...)` revolved or extruded. Use frusta stacks
  only where section 9 says so.
- A hemisphere is a quarter disc revolved. Trimming at a plane is one `subtract` of a box.
- Repeats are `circularPattern(feature, n, 360)` / `linearPattern` of ONE feature. A ring is one revolved
  rectangle.
- A hollow part is `subtract(outside, cavity)` ONCE, last. Ribs and bosses are subtracted from the CAVITY
  solid (so they end at its surface), never trimmed with `intersect(rib, outerBody)`.
- Named parameters for every callout: `Param.number("Hole diameter 6", 6, min, max)`; the label carries the
  drawing's value.
- The full DSL reference the engine reads is `reverse-cad/backend/src/dsl-spec.ts` (served by the MCP tool
  `get_dsl_reference`). Millimetres, Z up; `box`/`cylinder` stand on z=0; `sphere` is centred.

## 6. The gates and what each one cannot see

Run from `reverse-cad/mcp-server` (each builds with the app's own OpenCascade kernel in Node):

| Command | Proves | Blind to |
|---|---|---|
| `npx tsx src/validate-cli.ts x.dsl` | the script runs | geometry (it never builds) |
| `npx tsx src/build-cli.ts x.dsl --expect=WxDxH` | the solid builds, parts are not empty, overall size within ±0.5 mm (`--tol`) | shape |
| `… --expect-holes=R3x8,R4x2` | round holes by radius and count | slots (slot ends through sloped walls are undercounted: confirm slots by volume) |
| `… --min-radius=0.5` | `SHARP EDGE CHECK PASSED`: no sharp edge that has room for a round | — |
| `… --measure` | every round face's radius, flat faces by axis and position, tilted faces (draft), sharp edges | which callout a value belongs to |
| `… --volume` | volume | — |
| `npx tsx src/render-cli.ts x.dsl out.obj` | a mesh to overlay on the drawing | — |
| `npx tsx src/sharp-cli.mts x.dsl [boxes]` | where sharp edges are | — |
| `npx tsx src/occt-names.mts <Class>` | which OpenCascade constructors this build has | — |

Any line `NOT AS WRITTEN ::` means the kernel could not do something as written (a fillet left sharp, a
radius reduced, a draft or shell that failed). The model is then not the script, and build-cli fails.
Never report a match a gate did not give.

## 7. Validate against the drawing: about five passes

Build once and stop is never enough: across one run of requests nearly every model passed its size and hole
checks and was still visibly wrong. There is no ready-made script for these checks: get the mesh with
`render-cli.ts` (OBJ) and the drawing's pixels with `sharp` (Node), and write the comparison for the part in
hand. Each pass:
1. **Overlay:** rasterise the built mesh's projection into the drawing's own pixel grid (scale from a
   dimensioned feature, origin from a known plane) and paint it over the ink. Separate geometry from
   dimension ink with a strict threshold (`max(RGB) < 170`, blue excess ≤ 6). Fit lines to long edges to
   prove tapers and angles.
2. **Column diff:** write the outline your model implies as numbers, walk the drawing column by column, and
   print measured against predicted. One stretch that is off is the feature an orphan callout dimensions.
   This found a 10 × 5 notch in one pass after two rounds of fixing other things.
3. **Look from outside with edges drawn** (Display ▸ Shaded with edges) and from below: every line on the
   skin must be a line the drawing's views have.
4. **Shelled parts:** shoot vertical rays through the mesh at many radii and confirm each crosses exactly
   the two wall surfaces. Tangent or coplanar unions leave hidden faces that close a bowl; volume, size and
   build-cli all pass them.
5. Fix the largest disagreement, rebuild, repeat.

## 8. Deliver

- Check `GET /api/worker/status`: push only when `busy` is false and `pending` is 0 (see engine.md for why).
- Push ONCE: `POST http://localhost:4001/api/preview` with `{ "dsl": "...", "report": {...} }`. Read
  `clients` in the answer. 0 means no tab saw it (the app does not replay on reload): wait for a tab
  (`GET /api/preview/status`) and push again. When writing the JSON body, read the file as text in one go
  (in PowerShell `[IO.File]::ReadAllText`, never `Get-Content -Raw`).
- If the engine is busy, use `scripts/arc_status.mjs` for its ETA, tell the owner, and push when it is idle.
- The report that travels with the push has this shape (full rules: the dimension-report step in
  `ARC_WORKER_PROMPT.md`; parser `parseDrawingCheck` in `backend/src/drawing-check.ts`):
  `{ part: {name, w, d, h, source, note}, changed, summary, callouts: [{callout, what, parameter, model,
  drawing, basis: "measured"|"on the solid"|"parameter"|"engine", at: {axis, from, to} | {axis, overall: true},
  status: "ok"|"mismatch"|"missing"|…}] }`.
- A push made by hand is NOT filed in the library: the backend files only an active request's build. After a
  hand fix, update the part folder yourself, and send the reference size with
  `POST /api/preview/target {w, d, h, name, source, note}` so the Dimensions check has it (the report's
  `part` block also carries it).
- A stored part lives in `reverse-cad/backend/assets/references/<slug>/`:
  - `cad/<slug>.dsl`
  - `target.json` (`w, d, h, name, source, note`)
  - `report.json` (the dimension report)
  - `image/` (the drawing)
  - `SKILL.md` (revision history)
  - `previous/` (older scripts)

  When you change a stored part, keep the old script in `previous/` and add a dated entry to its
  `SKILL.md`.
- Never rework the library in bulk (see SKILL.md rules).

## 9. Kernel and DSL pitfalls (measured, do not rediscover)

- **A lofted cutter cut through a revolved ARC** comes back from the app's kernel with negative volume and
  no error. Only there, use a frusta stack (2–4° slope change per slice, a core cylinder through it, station
  heights rounded ONCE and differenced). Check scripts for the app with `build-cli --volume`; a script that
  FreeCAD builds right can still build wrong in the app.
- **`union(loftA, loftB)` as a subtract operand is silently ignored:** subtract each loft on its own. Joining
  overlapping cutters into one tool before a pattern also lost material. Cut one kind at a time.
- **`sk.arc` with DECREASING angles** builds inside-out (the kernel sweeps counter-clockwise) and `union`
  drops it. Always use increasing angles; draw profiles counter-clockwise.
- **`sk.roundedPoly`** builds in build-cli but the older preview executor rejects it. Use primitives or
  line + increasing-angle arcs.
- **A concave root fillet on a round boss:** a torus by `sweep` minus from a disc, then union. Proven in both
  executors.
- **Ops that "fail soft"** (`draft`, `shell`, `offset`) now leave a `NOT AS WRITTEN` note. If a feature is in
  the script and not in the model, look for a `return shape` after a `console.warn` in
  `reverse-cad/frontend/src/cad/kernel/occt/ops.ts`.
- **Seams:** the viewer does not draw the seam of a closed surface, so a revolved arc does not show a line.
  Do not replace arcs by frusta to "remove seams".
- **All-at-once fillets** succeed only with uniform radii (r or r/2, never graded).
- **Volume of free-form solids** has noise of about 1e-4 of the volume; the app reads partial-revolve solids
  about 0.02 % low. Compare skins, not the fourth digit.
- **A cabinet door (`cdoorN`) and other render-time tokens** (`flow*`, `robotarm*`, `fan`) are authored in
  their REST pose; the viewer animates them.
