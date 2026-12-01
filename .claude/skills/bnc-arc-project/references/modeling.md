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
- **Before calling two numbers contradictory, measure the profile on the most magnified view of it.** Use a
  section or detail at its own scale, calibrated on the sheet thickness. An aligned dimension on a bent leg
  can run from one skin to the other.
  - On the battery box door (#38, owner 2026-10-24: "make it match and correct the mistake"), section B-B's
    5.8 on the 35° leg was reported as a mismatch against 6.28.
  - Section A-A at scale 4 draws the flange as 3.58 rise, 6.24 corner to corner and 5.88 upright, as the model
    has it.
  - The 5.8 runs from the base's top-face corner to the flange's outer corner (5.77). The fix was to the report,
    not to the model.
- **When every size but one is scaled, read line CENTRES to 0.1 px** (darkness-weighted, averaged over 10–40
  rows), for the reference callout and for each size alike, and build at that reading to two decimals. The
  Report calls 0.05 mm a mismatch, and a whole-pixel read at about 15 px/mm is off by 0.05–0.1. Breathing plug
  2A011814B005 (owner, 2026-10-29: "solve the mismatch and make the model accurate"): whole pixels gave a hex
  of 17.93 and a height of 14.6; centres gave 17.98 and 14.75.
- **A pictorial's ellipses give sizes too.** Fit one ellipse fully, then the other concentric curves as scaled
  copies of it (ratio, plus a shift along the axis). The ratio of the axes gives the view angle, the Ø-known
  ellipse gives px/mm, and the shift gives depth. The breathing plug's vent bore came out Ø7.6 with a 0.3
  mouth chamfer this way, and "no floor drawn" put its depth beyond 5.8.
- **When notes would put a step into a line the drawing draws straight, the drawn line wins** (owner,
  2026-10-30, stator lamination #72: "why this step, fix this").
  - The notes gave "opening 2", "R41.7 tip underside", "1.2", a "20° taper" and "R0.3". Built literally, they
    left an 8.5° step on every tooth flank.
  - Detail B and the SVG's own paths draw each flank as one 5.0° line from the R0.5 bottom corner to the
    R0.5 tip corner. Build that, and report the notes that cannot hold as mismatches.
  - When the sheet came as an SVG, the original file has the exact profile in its paths (polylines, mm in
    the 1:1 view). Read it from there rather than from pixels; the user's copy is usually in Downloads.
- **`target.massG` is the SHEET's mass**, never the model's own measured mass (once it compared the model
  with itself).
- **Zooming into the drawing:** crop and enlarge regions with `sharp`
  (`reverse-cad/backend/node_modules/sharp`) into a PNG, then read it. The unattended engine cannot run
  Python; `node` works.
- **Read a scanned PDF at the scan's own resolution, not the 1600 px copy the engine gets.** A scanned PDF holds
  each page as one `/DCTDecode` image stream: write the stream bytes out as a .jpg (casing SCR0856: 4950 x 3510,
  3x the upload). Then, per view, take px/mm and the centre from two known sizes, lay a millimetre grid with the
  candidate circles over the crop, and see which circle the drawn line follows. Unwrap round views into an
  angle-versus-radius strip (sample along rays from the centre): interrupted rings, tabs and sector features show
  up as plateaus. Casing 0702-03-01-01-01-001 (owner 2026-11-12: "measure deeply by each and every dimension"):
  this found an eccentric flange (centre 20 off the axis), lugs on the other side of datum Y, and a Ø342 "ring"
  that is four 40-wide tabs. Two engine runs and one hand build had missed all three. Tools:
  `scripts/drawing/` (`extract-pdf-scans.cjs`, `crop.cjs`, `probe.cjs`, `grid.cjs`, `unwrap.cjs`). The full callout
  list is in that part's `DIMENSIONS.md`; write one for any part read this deeply.
- **Before a long kernel build, stop orphan builds.** Hung build-cli / sharp-cli runs survive cancel and TaskStop
  as node.exe at 100% of a core (check `Get-Process node`, sample CPU over 1.5 s). On 2026-11-12, four of them
  had 4 cores busy for hours.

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
| `… --expect-holes=R3x8,R4x2` | round holes by radius and count; a drafted (cored) hole — a cone of up to 3° — counts at its mouth radius (since 2026-10-29) | slots (slot ends through sloped walls are undercounted: confirm slots by volume) |
| `… --min-radius=0.5` | `SHARP EDGE CHECK PASSED`: no sharp edge that has room for a round; edges on a thread's form (faces a helix bounds) are listed apart, left as they are (since 2026-10-29) | — |
| `… --measure` | every round face's radius, flat faces by axis and position, tilted faces (draft), sharp edges | which callout a value belongs to |
| `… --volume` | volume | — |
| `npx tsx src/render-cli.ts x.dsl out.obj` | a mesh to overlay on the drawing | — |
| `npx tsx src/render-cli.ts x.dsl out.png [--view=front\|top\|right]` | the model as the app first shows it (Z up, front-right-top corner): it must read like the pictorial, same way up | numbers |
| `npx tsx src/sharp-cli.mts x.dsl [boxes]` | where sharp edges are | — |
| `npx tsx src/occt-names.mts <Class>` | which OpenCascade constructors this build has | — |

Any line `NOT AS WRITTEN ::` means the kernel could not do something as written (a fillet left sharp, a
radius reduced, a draft or shell that failed). The model is then not the script, and build-cli fails.
Never report a match a gate did not give.

## 7. Validate against the drawing: about five passes

Build once and stop is never enough: across one run of requests nearly every model passed its size and hole
checks and was still visibly wrong. There is no ready-made script for these checks: get the mesh with
`render-cli.ts` (OBJ) and the drawing's pixels with `sharp` (Node), and write the comparison for the part in
hand. Before the first pass, **stand the part the way the drawing stands it**:
- Read the sheet upright: a scan is often turned 90° on the page (title block and text sideways). The cell
  base rubber 1A031821B002 (2026-10-29) was, and was built on its edge; read upright it lies flat.
- The pictorial's vertical is Z.
- The front view is the orthographic view with that same vertical, and its face looks −Y.
- The top view is below the front view in first angle and above it in third angle.
- Build in whatever frame is convenient, then turn the part at the end with `rotateX`/`rotateY`/`rotateZ`.
- Run `render-cli.ts x.dsl view.png`: it must show the pictorial's way up.

The seat bracket 2A041511B001 was the right shape lying on its back: the web flat, the arms standing 145 instead of
rising 160.7. Every gate passed it.

Each pass:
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
- **Threads: `thread({ majorDiameter, pitch, length })`** is a real ISO thread since 2026-10-29. Until then it
  silently returned a plain cylinder: its helix constructor does not exist in this OpenCascade build, and a
  catch swallowed that. Two things keep it usable:
  - `refine()` leaves the crest strip's pieces unmerged. UnifySameDomain took over 3 minutes on them, and 6 ms
    with them kept.
  - The sharp-edge gate sets the thread's form apart.

  An M12 x 1.5 x 5 thread builds in about 10 s. A thread callout is built as the sheet DRAWS it. If it
  is drawn plain, model a plain cylinder at the major diameter with a 0/1 "Cut the thread" Param to
  `thread()`; the report row is ok/parameter. The owner compared a cut thread with the plain spigot
  of the drawing: "create a model exactly in the reference image" (breathing plug, 2026-10-29). A
  thread is not drafted. The parametric (BNC CAD) converter does not carry `thread` yet.
- **A solid that reaches into a thread's groove** (a seat or collar overlapping the threaded length) made
  the next cut silently drop the vent bore, with no error and no change to the bounding box. Join parts to
  a thread at its end face, and check `--expect-holes` / `--volume` on the threaded variant too.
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

## 10. Sheet metal and assemblies (top bar ▸ Type)

The owner's rule (2026-10-21): the object is built as the type chosen in the app. Here is what each type means
when you build by hand.

**Sheet metal** is `sm = sheet(T, R, K)`. Everything is in `backend/src/dsl-spec.ts` ▸ SHEET METAL.
- **A bent part** is `sm.profile([[x, z], …], width, "left"|"right")`.
  - The points are the virtual-sharp corners of ONE face, in the XZ plane. The metal lies on the given side
    as you walk them.
  - Every corner is a bend of inside radius R, or of its own radius when written `[x, z, r]` (a large loop
    beside small ear bends). Any angle works, except a 180° hem.
  - Segments are numbered from 0.
- **A tray** is `sm.base(L, W)` plus `sm.flange(edge, H)`, with 90° flanges.
- **Cut-outs:** `sm.hole(seg, u, y, dia)`, `sm.slot(…)`, `sm.cutout(…)`.
  - `u` is the distance along the segment from its first corner; `y` is across the width.
  - A cut-out cannot cross a bend; the DSL refuses it.
- **Name:** `sm.name("…")`.
- **The model** is `sm.solid()`.
- **No fillet or chamfer on a sheet part.** The DSL throws, `"break"` included. The minimum-edge-radius rule,
  its `--min-radius` gate and the draft question do not apply to sheet metal.
- **A plain part must unfold.** `build-cli` prints `SHEET METAL <name>: … flat L x W, n bends (up/down) …
  unfoldable` for each `sheet()` part. It also prints `SHEET CLASS (from the solid): …`, which is the class
  the app shows and unfolds by. That line must read **Bent sheet metal**, with the bends, holes and cut-outs
  you expect, and no WARNING:
  - Cuts made after `sm.solid()` and parts joined with `union` count.
  - Join ears flush, in the same thickness.
  - A step in thickness makes the part **Not sheet metal**.
  - A doubly curved face makes it **Formed**.

  Check the flat length against a flat-pattern view or the flat length on the drawing.
- **Formed parts** use `sm.emboss`, `sm.louver`, `sm.formed("why")` or `formedSheet(shape, T)`. Use them only
  when the drawing shows a formed feature. Such a part has no flat pattern, and saying so is correct.
- **Bend radius and K-factor** come from the drawing. Otherwise use R = T (or the material's minimum radius
  if it is larger) and K from the R/T table, stated as assumed. R = T gives K 0.41; the 0.44 used until
  2026-11-14 is the value for R/T = 1.5. Always pass both to `sheet(T, R, K)`, because the DSL's own default
  K is 0.38 at any R/T. Stored models built with 0.44 are left as they are (no library-wide changes).
- **The forming reference** is `reverse-cad/backend/worker/SHEET_METAL_FORMING.md`. On 2026-11-14 the owner
  gave three PDFs and asked that models use them:
  - Boljanovic, *Sheet Metal Forming Processes and Die Design*;
  - Altan & Tekkaya, *Sheet Metal Forming: Fundamentals* (ASM; its glossary pages are missing from the PDF);
  - MIT 2.810 *Sheet Metal Forming*.

  The file covers:
  - gauge → mm;
  - the minimum radius by material (high-strength steels included), the K table and flat length;
  - hem, joggle, flange and dimple forms;
  - blanks of drawn shells, trim allowance, draw radii and limiting draw ratio (LDR);
  - hole-flange pre-holes;
  - clearance, punch and die proportions for press-tool models, and fitting a die to the press;
  - material data, including r-values and bulge-test flow curves;
  - drawing terms and their synonyms;
  - every misprint found in the books.

  The books' own worked examples contain errors (Boljanovic's springback, die-block and blank-holder-pressure
  formulas among them). Recompute an example before trusting it.

  Read it for any sheet-metal, stamped, drawn or press-tool job. The engine is told to do the same in
  ARC_WORKER_PROMPT.md and the task text in mcp-worker.ts. Its values fill gaps only. They are never a
  reason to change a drawn value, and never a DFM review: the owner had DFM taken out of the app on
  2026-10-15.
- **Verified** (2026-10-21):
  - The folded volume equals the cross-section × width to 3 decimals, and holes go through the right face
    (`sheetmetal.kernel.test.ts`).
  - Flat lengths match the textbook OSSB/BA formula (`sheetmetal.test.ts`).
  - Parametric export gives one Pad from the profile sketch plus a Pocket per cut-out, all sketches fully
    constrained.

**Assembly** is `assembly(body("Part name", shape, "#colour"), …)`.
- Every component is its own body; never union parts. Each sits in place.
- Above 48 bodies (`MERGE_PART_LIMIT`, cad/evaluate.ts) neither the app nor build-cli fuses the bodies into
  one solid. That join is roughly quadratic in body count: the 183-body HM-254 GA (#91, 2026-11-02) sat at
  0% in the browser for 20+ min and took 21 min in build-cli. Before the fix, `buildMultiBody` had no limit
  and build-cli read an assembly as `coloured parts: 0`. Now build-cli prints `assembly bodies: N`, checks
  each body, and measures the size from the bodies' boxes (113 s for #91). Lost above the limit: edge/face
  picking in the viewer.
- Names come from the drawing's parts list. Identical parts share a name, because the parts list counts by
  name.
- Each part follows its own kind's rules.
- STEP keeps the part names. Parametric gives one PartDesign body per part. The 2D drawing gains a PARTS LIST
  page.
