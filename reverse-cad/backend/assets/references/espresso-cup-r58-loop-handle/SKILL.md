# espresso cup R58 loop handle

Folder `espresso-cup-r58-loop-handle` · 2D → 3D build from an uploaded drawing / image · created 2026-09-23 09:18 by the ARC auto worker.

## Show it

Push `cad/espresso-cup-r58-loop-handle.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/espresso-cup-r58-loop-handle-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 61.9 × 48 × 30.5 mm (W × D × H) · mass 29.4 g · Porcelain (assumed)
- Source of the numbers: drawing callouts — No title block. Rim dia48/43, inner floor dia31, depth 28, R58 side, R5 foot, R1 rim edges, handle R9/R7 loop, 6 offset, 16 leg, 5 wide, R2 plan ends. Wall/base 2.5 = (48-43)/2; handle centre height 2

## Revision history

- 2026-09-23 09:18 — request #83: built from the attached reference image (espresso-cup-r58-loop-handle-1.jpg); pushed model saved as `cad/espresso-cup-r58-loop-handle.dsl`; drawing dimensions 61.9 × 48 × 30.5 mm (W × D × H) · mass 29.4 g · Porcelain (assumed).
