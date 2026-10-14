# Shaft support bracket

Folder `shaft-support-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-17 05:47 by the ARC auto worker.

## Show it

Push `cad/shaft-support-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

- Prompt: create a 3D model of this object
- Images: `image/shaft-support-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 135 × 90 × 75 mm (W × D × H) · mass 2135 g · Steel
- Source of the numbers: drawing — No title block; name descriptive. Mass = approx volume 272 cm3 x steel 7.85 g/cm3 (material assumed).

## Revision history

- 2026-09-17 05:47 — request #39: built from the attached reference image (shaft-support-bracket-1.jpg); pushed model saved as `cad/shaft-support-bracket.dsl`; drawing dimensions 135 × 90 × 75 mm (W × D × H) · mass 2135 g · Steel.
- 2026-09-17 — **validated, no change needed.** Every callout on the sheet was measured and accounted for; no defect found.

| feature | drawing | measured off the sheet |
|---|---|---|
| base | 135 × 90 × 10 | 135.0, 90.0, 10.3 |
| upright width | 75 | 75 (scale basis) |
| centre step | 10 above the plate | 20.1 total from z=0 |
| underside slot | 55 | ±27.4 (front), ±27.4 (top) |
| rib | 6 | 6.07 (front), 6.1 (top) |
| gusset | 6 thick at 37 from the front | 36.6 + 6.0 |
| bore height | 45 | 44.2 |
| boss | R20, Ø20 | tangent to the back edge, centre 20 in |
| bolt holes | Ø12 | Ø12.2; pitch 105.0 × 50.2 |

  - **The nested 55 / 94 / 117 / 135 chain**: 55 is the slot and 135 the base, but `94` and `117` are the bolt-hole **edges**, not centres — the front view carries a dash-dot centreline midway between them at ±52.5. So the pitch is (94 + 117)/2 = **105.5**, which is the undimensioned number the model uses, and the hole diameter falls out as 117 − 94 = 23 → Ø11.5, rounding to the stated Ø12. Confirmed independently in the top view: hole centres 224 px apart = 105.0 mm.
  - Features the size and hole gates cannot see were probed directly by intersecting the solid with a small box at a known point: slot centre EMPTY, foot SOLID, rib SOLID at (0, −20, 30), gusset SOLID at (−50, −5, 12) and EMPTY at (−50, +20, 12), boss SOLID, bore EMPTY. All seven as expected.
