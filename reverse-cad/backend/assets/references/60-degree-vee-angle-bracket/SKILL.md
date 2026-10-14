# 60 degree vee angle bracket

Folder `60-degree-vee-angle-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-23 06:06 by the ARC auto worker.

## Show it

Push `cad/60-degree-vee-angle-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/60-degree-vee-angle-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 148.38 × 40 × 180 mm (W × D × H) · mass 1382 g · Steel
- Source of the numbers: — — mass from built volume 176064 mm3 x 7.85 g/cm3; drawing states no material or mass

## Revision history

- 2026-09-23 06:06 — request #76: built from the attached reference image (60-degree-vee-angle-bracket-1.jpg); pushed model saved as `cad/60-degree-vee-angle-bracket.dsl`; drawing dimensions 148.38 × 40 × 180 mm (W × D × H) · mass 1382 g · Steel.
