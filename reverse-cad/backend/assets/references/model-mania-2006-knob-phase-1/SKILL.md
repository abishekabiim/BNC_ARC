# Model Mania 2006 knob phase 1

Folder `model-mania-2006-knob-phase-1` · 2D → 3D build from an uploaded drawing / image · created 2026-10-09 06:21 by the ARC auto worker.

## Show it

Push `cad/model-mania-2006-knob-phase-1.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
`target.json` so the app's Dimensions check can verify it.
`report.json` is this model's dimension report (every callout of the drawing against the model, measured
2026-10-09): send its content as `report` in the body of the push, so the app's Report button shows the table.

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
- Images: `image/model-mania-2006-knob-phase-1-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 92 × 60 × 32 mm (W × D × H)
- Source of the numbers: drawing title block — Overall 92 long x 60 wide (R30 dome) x 32 high (R32 ridge). Volume 36164.3 mm3 from the kernel build; no material or weight on the drawing, so no mass given.

## Revision history

- 2026-10-09 06:21 — request #1: built from the attached reference image (model-mania-2006-knob-phase-1-1.jpg); pushed model saved as `cad/model-mania-2006-knob-phase-1.dsl`; drawing dimensions 92 × 60 × 32 mm (W × D × H).
- 2026-10-09 09:43 — request #2: built from the attached reference image (model-mania-2006-knob-phase-1-2.jpg); pushed model saved as `cad/model-mania-2006-knob-phase-1.dsl`; drawing dimensions 92 × 60 × 32 mm (W × D × H).
- 2026-10-09 — user: "see the sketch, each and everything should be same for every object". The request-2 model
  (kept as `previous/model-mania-2006-knob-phase-1.request-2.dsl`) measured 92 x 60 x 32 and was not the drawing:
  - the hub and the three ribs were trimmed with the OUTER body, so their ends lay on the outside skin and their
    outline could be traced on the dome;
  - the "2X R4" that points at the handle's tip corner in the plan view was built as a corner-only round. The end
    view shows the ridge's top corners rounded: it is the ridge's two long top edges, all the way round;
  - the tip was two crossed cylinders (R20 in the side view, R32 in plan) with a crease between them. The drawing's
    tip is one smooth surface, tangent to the top (the thin line across the handle is a tangent line);
  - of "ALL EDGES ON THE INSIDE R1" only the ribs' own edges were rounded - not the rim, not where ribs meet wall,
    ceiling and boss.
  What the drawing says, and how this model is built:
  - The ridge is ONE section - an R32 arc across the 32 width with its two corners rounded R4 - carried along the
    side view's outline: R32 about the hub axis, the tangent arc "R" (92.667 from tangency to R32 and R20, centre
    60.667 below the base), then R20 down to the tip. Three revolved pieces of the same sketch, one per arc, each
    cut to its sector; they meet tangent. That gives the plan's R32 tip arc and R32 right end without being told.
  - Dome R30 about the same axis; "2X R4" where the ridge runs into it: `fillet(outer, 4, region above the base)`.
  - 4.00 wall: the cavity is the same construction 4 in (R28 section, 12 half width; R26 dome; R8 blend). The
    ridge's R4 corners come to a sharp corner inside, rounded R1 in the section sketch.
  - Boss dia 12 bore / 4 wall and three 4-thick ribs at 0 / 120 / 240 deg, from 4 above the base, subtracted from
    the CAVITY (so they end at its surface); a slab under the base makes the rim an edge; then
    `fillet(cavity, 1, partSpace, 0.9, bossRoot)` rounds all 61 inside edges in one operation.
  - One deviation, stated: round the boss's root R1 does not fit - the ceiling between the boss (dia 20) and the
    channel's own R1 corner (24 wide) is 1.41 mm where they are closest and R1 in that 69 deg corner needs 1.45.
    It is R0.9 (five short arcs, hidden above the boss).
  Measured in the CAD kernel on the built solid: 92.000 x 60.000 x 32.000; R32 right end and ridge top; "R" =
  92.667 about (0, -60.667); tip R20.000 about (-40, 0); plan tip arc R32.000 about (-28, 0); dome R30.000; wall
  4.000 on every large inside face (4.08 on one blend); boss 6.000 / 10.000; ribs 4.000 at 0, 120, 240 deg; rib
  and boss recess 4.000. Volume 36164.3 mm3. build-cli: --expect=92x60x32 --expect-holes=R6x1 passes, no
  NOT AS WRITTEN line. Needs the kernel of 2026-10-09 (fillet with a region; booleans merge same-surface faces).
- 2026-10-12 — user: "fix this" (Export ▸ Parametric answered "NOT parametric: 2 solids kept as fixed geometry").
  The script is rewritten the way the part is modelled by hand; the SOLID is the same (its skin lies within
  0.00005 mm of the 2026-10-09 one at 1,500 points measured each way; that script is kept as
  `previous/model-mania-2006-knob-phase-1.2026-10-09.dsl`):
  - each arc of the ridge outline is the section revolved THROUGH THAT ARC'S ANGLE about its own centre
    (A 90 deg, B 33.4, C 56.6) instead of a full turn cut down with a wedge; the dome is a quarter disc
    revolved; what lies under the base is one `subtract` of a box; the boss is one revolved ring and the ribs
    one box under `circularPattern`, both taken out of the cavity; `subtract(outer, hollow)` is the last line.
  - It now exports as a parametric tree: body (4 Revolutions, a Pocket at the base, Fillet R4) and cut-out
    body (4 Revolutions, Pocket, Fillet R8, Groove, Pocket + PolarPattern x3, Pad) - 13 sketches, 0 degrees
    of freedom, 37 dimensions - then ONE Part Fillet (R1 on 62 edges, R0.9 on the 5 round the boss root: sizes
    that meet are one operation, a PartDesign Fillet has one size) and a Part Cut of the two bodies (a
    PartDesign Boolean of them does not finish in BNC CAD). BNC CAD measures that tree at 36165.1 mm3.
  - The app's own volume figure for this script reads 36157.8 (its integration over partial-revolve faces is
    coarser than over the full tori of the earlier script); the part did not change.
  build-cli: --expect=92x60x32 --expect-holes=R6x1 passes, no NOT AS WRITTEN line.
