# triple saddle ribbed bar

Folder `triple-saddle-ribbed-bar` · 2D → 3D build from an uploaded drawing / image · created 2026-09-23 07:23 by the ARC auto worker.

## Show it

Push `cad/triple-saddle-ribbed-bar.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/triple-saddle-ribbed-bar-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 260 × 60 × 32.5 mm (W × D × H) · mass 247 g · Aluminium 6061
- Source of the numbers: drawing; mass from built volume 91507 mm3 x 2.70 g/cm3 (no title block on sheet)

## Revision history

- 2026-09-23 07:23 — request #80: built from the attached reference image (triple-saddle-ribbed-bar-1.jpg); pushed model saved as `cad/triple-saddle-ribbed-bar.dsl`; drawing dimensions 260 × 60 × 32.5 mm (W × D × H) · mass 247 g · Aluminium 6061.
