# hexagonal boss junction block

Folder `hexagonal-boss-junction-block` · 2D → 3D build from an uploaded drawing / image · created 2026-09-23 05:43 by the ARC auto worker.

## Show it

Push `cad/hexagonal-boss-junction-block.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/hexagonal-boss-junction-block-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 160 × 138.56 × 90 mm (W × D × H) · mass 1266 g · Aluminium 6061
- Source of the numbers: drawing; mass from built volume 468905 mm3 x 2.70 g/cm3

## Revision history

- 2026-09-23 05:43 — request #75: built from the attached reference image (hexagonal-boss-junction-block-1.jpg); pushed model saved as `cad/hexagonal-boss-junction-block.dsl`; drawing dimensions 160 × 138.56 × 90 mm (W × D × H) · mass 1266 g · Aluminium 6061.
