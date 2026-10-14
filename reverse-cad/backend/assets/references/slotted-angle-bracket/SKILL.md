# Slotted angle bracket

Folder `slotted-angle-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-17 09:58 by the ARC auto worker.

## Show it

Push `cad/slotted-angle-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/slotted-angle-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 72 × 146 × 90 mm (W × D × H) · mass 2512 g · Steel (assumed)
- Source of the numbers: drawing — Drawing has no title block; name is descriptive. Mass = computed volume ~320 cm3 x 7.85 g/cm3 assumed steel.

## Revision history

- 2026-09-17 09:58 — request #42: built from the attached reference image (slotted-angle-bracket-1.jpg); pushed model saved as `cad/slotted-angle-bracket.dsl`; drawing dimensions 72 × 146 × 90 mm (W × D × H) · mass 2512 g · Steel (assumed).
- 2026-09-17 — **validated, no change needed.** Measured against the sheet; no defect found.

| feature | drawing | measured |
|---|---|---|
| block | 72 × 90 | 72.0 × 89.1 |
| overall depth | 110 + 36 = 146 | 145.1 |
| R30 recess | R30 | chord 47.1 at z = 65.2, rise to 77.7 → **centre z = 47.7**, r = 30 |
| bore | Ø24 at 48 | tangents at z = 35.3 / 58.9 → centre 47.1, Ø23.6 |
| groove | 24 from the top | chord lines at z = 24 and 65.2 |
| slot | 24 wide, 62 long | edges at 24.6 / 47.6 (centred on 36), length 61.4 |
| arm | 110 | 109.4 |

  - **The R30 is centred on the bore axis**, not on the groove: the arc's chord and rise give a centre height of 47.7 against the bore's 48. The model builds it that way.
  - **Measurement trap on this sheet**: the dimension lines are drawn in a *pale blue-grey* (142,140,164) — only ~22 above the RGB max, so the usual `B − max(R,G) > 30` blue test lets them through as geometry. They contaminated three measurement passes (the block read 109 mm tall instead of 90, and the view edges looked asymmetric) before I dropped the threshold to 12. Check the actual line colour before trusting an ink mask on a new drawing.
