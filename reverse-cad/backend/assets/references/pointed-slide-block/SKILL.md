# Pointed slide block

Folder `pointed-slide-block` · 2D → 3D build from an uploaded drawing / image · created 2026-09-17 10:32 by the ARC auto worker.

## Show it

Push `cad/pointed-slide-block.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/pointed-slide-block-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 96 × 76 × 188 mm (W × D × H) · mass 4017 g · Steel
- Source of the numbers: drawing — No title block on drawing; name descriptive. Mass computed from volume ~511.8 cm3 x 7.85 g/cm3 (steel assumed).

## Revision history

- 2026-09-17 10:32 — request #43: built from the attached reference image (pointed-slide-block-1.jpg); pushed model saved as `cad/pointed-slide-block.dsl`; drawing dimensions 96 × 76 × 188 mm (W × D × H) · mass 4017 g · Steel.
- 2026-09-17 — **validated, no change needed.** Every callout measured off the sheet; no defect found.

| feature | drawing | measured |
|---|---|---|
| overall | 96 × 76 × 188 | 96.0 / 75.7 / 187.4 |
| column | 56 wide × 44.8 deep, flush at the back | 56.0 (scale check) / 44.9 |
| base top | 44.8 | 44.7 |
| point | 60° included | shoulder at z = 139.0 vs 48.5 mm of point height from 60° → 139.5 |
| tip step | 30.4 high × 17.6 deep | bottom at z = 157.0 (157.6); back face at y = 48.9 (31.2 + 17.6) |
| cross hole | Ø20, 55.2 above base | centre z = 99.6 (44.8 + 55.2 = 100), tangents 89.6 / 109.6 |
| front pocket | 40 × 16 × 28.8 | ±19.9 wide, 16.2 deep |
| bottom slot | 56 wide | top at z = 16.0 (44.8 − 28.8) |

  - Scale was cross-checked on two independent features before trusting it: 96 mm across the base gives 0.4638 mm/px and 56 mm across the column gives 0.4628 — agreeing to 0.2%, which is the check that would have caught the mask problem on #42.
  - The odd decimals (44.8, 31.2, 30.4, 17.6, 55.2, 22.4, 28.8) are **genuine callouts on the sheet**, not pixel-derived values — worth noting because they look like scaled numbers at first glance.
