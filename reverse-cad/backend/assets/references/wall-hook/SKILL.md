# Wall Hook

Folder `wall-hook` · 2D → 3D build from an uploaded drawing / image · created 2026-09-11 06:03 by the ARC auto worker.

## Show it

Push `cad/wall-hook.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/wall-hook-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 20 × 22 × 29.97 mm (W × D × H) · mass 8 g · Stainless Steel
- Source of the numbers: drawing dimensions; no title block, mass = volume x 7.9 g/cm3 — H derived from R15/R9 tangency; drawing states no overall height

## Revision history

- 2026-09-11 06:03 — request #23: built from the attached reference image (wall-hook-1.jpg); pushed model saved as `cad/wall-hook.dsl`; drawing dimensions 20 × 22 × 29.97 mm (W × D × H) · mass 8 g · Stainless Steel.
