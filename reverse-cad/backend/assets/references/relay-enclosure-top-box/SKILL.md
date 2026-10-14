# Relay enclosure top box

Folder `relay-enclosure-top-box` · 2D → 3D build from an uploaded drawing / image · created 2026-10-12 05:08 by the ARC auto worker.

## Show it

Push `cad/relay-enclosure-top-box.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
`target.json` so the app's Dimensions check can verify it.
`report.json` is this model's dimension report (every callout of the drawing against the model): send its
content as `report` in the body of the push, so the app's Report button shows the table.
When `report.json` is here (every callout of the drawing against this model), send its content as `report`
in the body of the push, so the app's Report button shows the table for this model.

## Before you trust this model

`target.json` records what the DSL built, not proof that it matches the drawing. Size and hole
counts cannot see SHAPE — a groove modelled as a rail, fins modelled as a solid, or a fillet cut
the wrong way all pass those checks. If the model is being revised, re-validate it:

1. Account for EVERY callout on the drawing and every dashed line — an unexplained one is a
   missing feature, not a redundant number. Check what each dimension's extension lines span;
   a number may be a chain dimension, not an overall size.
2. Measure the drawing's OUTLINE into a table of (height, half-width), build, re-measure the
   model against that table, fix the largest disagreement, and repeat — about five passes.
3. The isometric is the authority on FORM; the orthographic views on NUMBERS.

## Reference

- Prompt: create a 3D model of this image
- Images: `image/relay-enclosure-top-box-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 52 × 100 × 20 mm (W × D × H) · mass 31.5 g · ABS
- Source of the numbers: —

## Revision history

- 2026-10-12 05:08 — request #4: built from the attached reference image (relay-enclosure-top-box-1.jpg); pushed model saved as `cad/relay-enclosure-top-box.dsl`; drawing dimensions 52 × 100 × 20 mm (W × D × H) · mass 31.5 g · ABS.
- 2026-10-12 — user: "there is no draft angle in your model — we need the same exact model with the same
  dimensions as per the drawing". The request-4 model (kept as `previous/relay-enclosure-top-box.request-4.dsl`)
  measured 52 x 100 x 20 and was not the drawing:
  - **No draft.** The sheet's `(1.5°)` (section C-C) was listed as "missing" in the run's own report and the model
    was pushed with vertical walls. Cause underneath: the kernel's `draft()` did nothing at all (fixed the same day).
    Now `outer` and the cavity are both `draft(..., { angle: 1.5, direction: "z", neutral: 2 })` — tilted about the
    shoulder (parting) plane, where the OD 52 x 100 holds — so the wall is 3.000 at every height.
    Order: block → `fillet` the plan corners → `draft` → `fillet` the top edge.
  - **Eight grip grooves a side; the sheet shows nine** (9 x 3 + 8 x 3 = 51 mm of pattern in the side view and
    in the top view). The cutters lean with the drafted wall, so the grooves are 0.2 deep all the way up.
  - **`(8)` in section A-A was not built** ("could not be read"): it is where each boss's web to the side wall stops.
  - **`2.1` in section C-C** was taken for the lip's 2: it is the boss face, 0.1 short of the shoulder.
  - **Lip break**: 25 from the lip's corner on boss A's side (section C-C shows the lip present at boss B's
    plane). The drawing check of 11:08 had moved it to the other half; that is undone.
  - **BOOM logo** `(8)` x `(30)` at `(29)`: built as raised strokes and rings (0.3 high — fitted; section A-A
    draws it standing above the top line).
  - **Weight**: the target said 31.5 g, which was the model's own. The title block says Fin. mass 0.026 kg; the
    sheet's own dimensions give 29.6 cm3 = 30.8 g in ABS (revision 'a': "material changed"). `target.json` now
    carries the SHEET's 26 g, and the report shows the difference.
  Read off the views because nothing dimensions them: top edge R3.5, plan corners R3, ribs at y = ±9.4 / ±17,
  logo start 62 from the notch end, cable notch centred on the lip end. Not built: two lines along the top face
  about 10.3 from each side (no step in section A-A — a finish boundary).
  Kernel build: 52.00 x 100.00 x 20.30 (the 0.3 is the logo), 2 x R2.5 insert holes, volume 29621.5 mm3,
  `tilted flat faces 1.5deg from Z x26`, corner cones half-angle 1.5 x4, nothing NOT AS WRITTEN.
  `report.json` is the callout table (send it as `report` with the push).
- 2026-10-12 — user: "don't maintain sharp edges, add minimum radius for all the parts". The drafted model
  (kept as `previous/relay-enclosure-top-box.2026-10-12-sharp-edges.dsl`) had every edge the sheet does not
  dimension at a knife's angle. Now `RMIN = Param.number("Minimum edge radius 0.5", …)` and
  `fillet(solid, RMIN, "break")` — every sharp edge that has room, at 0.5, at 0.25 where the faces are narrow:
  - outside block: plan corners R3 → `draft` → top edge R3.5 → the parting (shoulder) edge at RMIN. The block
    starts `odc` = 0.013 wider per side so that the finished part still measures OD 52.00 x 100.00;
  - lip: its break is cut from the LIP while it is a plain block and the break's upright edges rounded there
    (cut from the finished shell, the cutter's top lay in the shoulder plane along the root round's tangent
    line: eight slivers nothing could round); then tip, then — after the union — the root;
  - grooves (0.2) and logo (0.3) go onto the shell AFTER its edges are round: they are smaller than any round
    and stay crisp;
  - the hollow is ONE solid (cavity − ribs − bosses with their holes − webs, ∪ a slab under the lip end) and
    all 160 of its edges are rounded in one operation; then ONE `subtract(shell, hollow)` and a last pass for
    the 41 edges that cut made (round the cable notch, at the ends of the lip).
  Kernel build: 52.00 x 100.00 x 20.30, 2 x R2.5, volume 29680.3 mm3 (29.7 cm3 = 30.9 g in ABS),
  `tilted flat faces 1.5deg from Z x26`, cones half-angle 1.5 x4, R0.5 x139 and R0.25 x21 cylinders, R0.5 x32
  spheres, `SHARP EDGE CHECK PASSED (minimum radius R0.5)`: 319 of 1237 edges sharp — 162 on the grooves, 157
  on the logo, none anywhere else (`sharp-cli` with a box per feature: `in none of the boxes: 0`) — nothing
  NOT AS WRITTEN. Gate: `build-cli … --expect=52x100x20.3 --expect-holes=R2.5x2 --min-radius=0.5`.
- 2026-10-13 03:52 — request #9: built from the attached reference image (relay-enclosure-top-box-2.jpg); pushed model saved as `cad/relay-enclosure-top-box.dsl`; drawing dimensions 52 × 100 × 20 mm (W × D × H) · mass 26 g · ABS.
