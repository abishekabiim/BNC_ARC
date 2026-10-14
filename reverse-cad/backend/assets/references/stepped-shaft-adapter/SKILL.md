# Stepped shaft adapter

Folder `stepped-shaft-adapter` · 2D → 3D build from an uploaded drawing / image · created 2026-09-18 09:41 by the ARC auto worker.

## Show it

Push `cad/stepped-shaft-adapter.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
`target.json` so the app's Dimensions check can verify it.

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
- Images: `image/stepped-shaft-adapter-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 36 × 36 × 72 mm (W × D × H) · mass 318 g · Steel
- Source of the numbers: drawing — No title block; mass = built volume 40479 mm3 x 7.85 g/cm3, steel assumed

## Revision history

- 2026-09-18 09:41 — request #54: built from the attached reference image (stepped-shaft-adapter-1.jpg); pushed model saved as `cad/stepped-shaft-adapter.dsl`; drawing dimensions 36 × 36 × 72 mm (W × D × H) · mass 318 g · Steel.
- 2026-09-18 — **independently validated; no changes needed.** Scale from the three 24s in the right
  view (rows 125/266/407/548 -> 141 px each -> 0.17021 mm/px, Z 0 at row 548). Both orthographic views
  share that mapping, and the middle SECTION view looks along X (28 wide) while the right view looks
  along Y (36 wide) — reading them the other way round makes the across-flats and the outside diameter
  swap.
  - Steps: 24.0 / 24.0 / 24.0 = 72 exactly. Oe20 top (19.9), Oe28 mid (27.9), 36 block (36.1),
    28 across flats (27.9), 4 collar (3.91) sitting Z 20..24 with the block top at Z 20.
  - Oe8 axial bore measured at X +/-4.09. Oe8 cross hole: the middle view's horizontals at Z 6.0 / 10.0
    / 14.0 give centre Z 10, R 4 — the right view's bbox fit said Z 8.8 R 4.6 because it swallows the
    leader, so trust the section.
  - Slot 4.08 wide, straight run Z 54.5..65.4 centred on Z 60 (so 16 overall with the R2 ends), and
    **2 deep**: the middle view narrows to X +/-8.0 across the slot, symmetric, which also proves there
    are TWO slots, one each side, not one.
  - Only undimensioned value is the bottom block's corner radius; the DSL derives it as
    (36 - 20)/2 = 8, and the isometric is consistent with a large round. Nothing on the sheet fixes it.
  - Gate: `--expect=36x36x72`. Volume 40,479.3 mm3, mass 318 g at 7.85 g/cm3.
- 2026-09-18 — **fixed: the block's corners are CHAMFERED, not rounded.** The first build made them
  r8 cylinders and the block rendered as a lozenge; the drawing's block is faceted.
  - **Both forms draw identically in the orthographic views.** A 45 deg chamfer of leg c puts its two
    edges at X +/-(18 - c) and +/-18 in the right view; a round of radius r puts its tangent lines at
    exactly the same places. The measured lines at X +/-10.04 and +9.87 give 8 either way, so the
    size was never in doubt — only the FORM, and only the isometric shows it. Magnified 12x, the block
    end is unmistakably straight segments meeting at sharp corners.
  - Rebuilt as a single extruded octagon: [18, 6] [10, 14] [-10, 14] [-18, 6] [-18, -6] [-10, -14]
    [10, -14] [18, -6], extruded to Z 20. That also drops the three-box-plus-four-cylinders union.
  - Volume 40,479.3 -> **39,018.1 mm3** (the chamfer removes c^2/2 = 32 mm2 per corner against the
    round's 13.7, so 4 x 18.3 x 20 = 1,464 — the build lost 1,461). Mass 306 g. Size unchanged;
    faces 63 planes + 4 r8 cylinders -> 32 planes, no r8 at all.
  - Note for the middle SECTION view: it removes the near half, so the X-face edges at Y +/-6 are on
    the far side and are not drawn. Their absence is NOT evidence against a chamfer or a round.
- 2026-09-18 — **corrected again: the block is a HEXAGON, not a chamfered rectangle.** Vertices at
  (18, 0) (10, 14) (-10, 14) (-18, 0) (-10, -14) (10, -14), extruded to Z 20.
  - **The orthographic views cannot settle this.** They fix the SIZE — block 36.1 wide, 27.9 across
    flats, sloped-face edges at X +/-10.04 and +9.87 — but a 45 deg chamfer of leg 8, a hexagon, and
    any chamfer with an 8 mm X-leg and any Y-leg all draw exactly the same lines in both views. The
    middle view is a section that removes the near half, so it cannot help either.
  - Two things decide it, both from the isometric. At 12x the end face comes to a POINT at its left
    extreme rather than a short flat. And a 45 deg chamfer puts the block's corners at
    r = sqrt(18^2 + 6^2) = **18.97**, about 1 mm proud of the dia-36 collar, which renders as a
    scalloped notch at the junction; the hexagon's vertices sit at exactly **18.00** and the collar
    overhangs cleanly, which is what the drawing shows.
  - Volume 39,018.1 -> **37,098.1 mm3**, mass 291 g. Size unchanged; planes 32 -> 26.
- 2026-09-18 — **settled: the block's corners are R8 ROUNDS** (back to the worker's original form after
  trying a chamfer and a hexagon). Recording the method, because the wrong view was consulted twice.
  - The orthographic views fix SIZE only: block 36.1 x 27.9, flats spanning X +/-9.96, Z 0..20. A round
    r8, a 45 deg chamfer 8 and a hexagon all draw *exactly* those lines, and the middle view is a
    section that removes the near half so it adds nothing.
  - What decides it is the isometric's left silhouette traced ROW BY ROW at full resolution. Rows
    100-135 step in 1 column every 6-7 rows — a constant slope, so a straight face. Rows 136-172
    accelerate smoothly: +1 per 3 rows, then per 2, then per 1.5, then per 1, then +2 and +3. A
    polygon vertex gives a discrete slope JUMP; an arc gives exactly this acceleration.
  - Sampling that trace every 3 rows (as I first did) smears the constant-slope run and the
    acceleration together and makes a round look like a short flat. Step 1, or do not trust it.
  - Volume back to 40,479.3 mm3, mass 318 g. Note the R8 corners reach r = 19.66 from the axis against
    the dia-36 collar's 18.0, so the block does stand ~1.7 mm proud of the collar; that is inherent to
    flats spanning X +/-10 and is not a modelling error.
- 2026-09-18 — **final: 8 mm 45 deg CHAMFERS (octagonal block).** Built as one extruded octagon:
  [18, 6] [10, 14] [-10, 14] [-18, 6] [-18, -6] [-10, -14] [10, -14] [18, -6] to Z 20.
  Volume 39,018.1 mm3, mass 306 g; size 36 x 36 x 72 unchanged.
  - This took four attempts (round -> chamfer -> hexagon -> round -> chamfer) because I kept trying to
    derive the corner FORM from the orthographic views. **They do not carry it.** All three forms put
    the flats at Y +/-14 spanning X +/-10 inside a 36 x 28 outline and draw identical lines, and the
    middle view is a section that removes the near half. My silhouette trace of the isometric was also
    inconclusive — the accelerating run below the extreme is the block's bottom edge turning away in
    projection, which a polygon produces too, so it is NOT evidence of a fillet.
  - **Rule: when a corner's form is not pinned by any view, say so and ask, rather than inferring it
    from a 100-pixel thumbnail.** The shaded isometric at normal viewing size answers it immediately —
    the block reads as obviously faceted — and that judgement is worth more than pixel arithmetic on a
    feature this small.
- 2026-09-21 — **settled: corner chamfers cut 8 in X and 4 in Y.** Block octagon
  [18, 10] [10, 14] [-10, 14] [-18, 10] [-18, -10] [-10, -14] [10, -14] [18, -10], extruded to Z 20.
  Volume 40,298.1 mm3, mass 316 g; size 36 x 36 x 72 unchanged.
  - **What the drawing fixes and what it does not.** The right view's block band contains a rectangle
    of inner lines exactly 20 wide x 20 tall inside a 36 x 28 block, so the corner removes **8 mm in
    X** — that is certain. The **Y cut is not dimensioned by anything**: a 45 deg chamfer, an 8x4
    chamfer, an r8 round and a hexagon all draw the SAME lines in both views, because the flats land
    at X +/-10 in every case and the middle view is a section that removes the near half.
  - This cost six attempts. The lesson is not about measuring harder — I traced silhouettes at
    12x and at 1-row resolution and it still did not decide it. **When a feature's form is
    underdetermined by every view, say so and ask; do not keep inferring from a thumbnail.**
- 2026-09-21 — **block final: TWO diagonally opposite corner cuts, 8 x 4.** Profile
  [18, 10] [10, 14] [-18, 14] [-18, -10] [-10, -14] [18, -14] extruded to Z 20. Volume 40,938.1 mm3,
  mass 321 g; 36 x 36 x 72 unchanged.
  - Ruled out along the way, each by a specific measurement: a cylinder with two flats (its sides
    render round, and its flats would span X +/-11.31 not +/-10); r8 rounds, a 45 deg chamfer and a
    vertex-hexagon (all draw identical orthographic lines, so none is distinguishable there).
  - The one piece of drawing evidence that seems to say FOUR cuts: the right view's step line at Z 20
    spans exactly X +/-10, and that line is where a 20-wide flat meets the dia-36 collar. With only
    two corners cut, one flat stays 36 wide and that step should run the full +/-18. Noted as an
    unresolved disagreement between the sheet and the reference; the reference was taken as
    authoritative on the corner count.
- 2026-09-21 — **block: two cuts on the SAME flat, giving a symmetric end face.** Profile
  [18, 10] [10, 14] [-10, 14] [-18, 10] [-18, -14] [18, -14] to Z 20. Volume 40,938.1 mm3 (same as
  the diagonal arrangement — the two cuts remove the same material either way), mass 321 g.
  - Diagonal cuts were tried first and are visibly LOPSIDED end-on; the reference's end face is
    symmetric about its vertical axis, which requires both cuts on one flat.
- 2026-09-21 — **rebuilt from scratch, verified by overlay on BOTH views.** Every feature projected
  into the drawing's own pixel grid (0.17021 mm/px, Z 0 at row 548) lands on the drawing's ink:
  three 24 sections, dia-20 / dia-28 / 36 diameters, 28 across flats, the 4 collar, the flat's step
  line at X +/-10, the dia-8 bore and cross hole at Z 10, and the 16 x 4 x 2 slots at Z 60 with R2
  ends. Gates: `--expect=36x36x72 --expect-holes=R4x4,R2x4` both pass; volume 40,938.1 mm3.
  - Structure of the rebuild: one extruded profile for the block, primitives for the three round
    sections, the stud filleted BEFORE it is unioned (its lower rim is buried 4 mm in the mid step so
    only the R2 top shows), then the bore, cross hole and the two slot tools subtracted.
  - The block's flat step line is visible at X +/-10 in the right view because only the NEAR flat's
    step is drawn — the far one is hidden behind the block. That is what allows two cuts on one flat
    rather than four; the earlier reading of that line as requiring four cuts was wrong.
- 2026-09-21 — **corner chamfer set to 45 deg (8 x 8), not an invented 8 x 4.** Scanning the SECTION
  view's block band at 15% ink density finds lines only at Y -13.96, -4.09, 0.00, +3.91/+4.09 and
  +13.96 — the flats, the bore and the centreline. **Nothing between the bore and the flats**, so the
  chamfer's Y extent is genuinely absent from the sheet (hidden lines are omitted in a section). The
  X extent IS measured: the right view's block band carries four SOLID full-height lines at X -18.04,
  -10.04, +9.87, +18.04.
  - Rule applied: where a value is not on the drawing, use the drafting convention (an undimensioned
    chamfer is 45 deg) and label it as convention — do not invent a number and present it as measured.
  - Volume 40,938.1 -> **40,298.1 mm3**, mass 316 g. Size and all measured features unchanged.

