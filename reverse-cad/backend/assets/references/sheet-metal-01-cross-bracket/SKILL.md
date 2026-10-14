# sheet metal 01 cross bracket

Folder `sheet-metal-01-cross-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-10-06 11:09 by the ARC auto worker.

## Show it

Push `cad/sheet-metal-01-cross-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/sheet-metal-01-cross-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 83.5 × 53.7 × 31 mm (W × D × H) · mass 66.8 g · Plain Carbon Steel
- Source of the numbers: drawing title block — t=1.5 mm inferred from flat pattern (110.9/119.7 reproduce with R1.4, K=0.5); 80.5 and 50.7 taken as inside spans; massG = built volume 8.508 cm3 x 7.85 g/cm3

## Revision history

- 2026-10-06 11:09 — request #123: built from the attached reference image (sheet-metal-01-cross-bracket-1.jpg); pushed model saved as `cad/sheet-metal-01-cross-bracket.dsl`; drawing dimensions 83.5 × 53.7 × 31 mm (W × D × H) · mass 66.8 g · Plain Carbon Steel.
