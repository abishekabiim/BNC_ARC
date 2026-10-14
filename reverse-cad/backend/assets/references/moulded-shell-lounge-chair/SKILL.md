# moulded shell lounge chair

Folder `moulded-shell-lounge-chair` · 2D → 3D build from an uploaded drawing / image · created 2026-09-22 09:42 by the ARC auto worker.

## Show it

Push `cad/moulded-shell-lounge-chair.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/moulded-shell-lounge-chair-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 90 × 108.11 × 113.15 mm (W × D × H) · mass 276 g · ABS plastic
- Source of the numbers: drawing callouts 90 / 70 / 87 / 20 / 16 / 24 / 3 / R183 / R173 / R27 / R5; depth and height derived from the 87 back length at 10 deg lean; mass = 263.3 cm3 x 1.05 g/cm3 — sheet has no title block

## Revision history

- 2026-09-22 09:42 — request #70: built from the attached reference image (moulded-shell-lounge-chair-1.jpg); pushed model saved as `cad/moulded-shell-lounge-chair.dsl`; drawing dimensions 90 × 108.11 × 113.15 mm (W × D × H) · mass 276 g · ABS plastic.
- 2026-09-22 (single part) - shipped as THREE coloured parts (shell + two side frames) because
  color() was called on each sub-shape; every color() call declares a separate part. Unioned first,
  then one color() on the result, and assigned it (color() RETURNS the coloured shape - discarding
  the return gives `coloured parts: 0`). Verified as ONE FUSED body, not just one colour: the mesh
  welds to a single connected component. Dimensions unchanged at 90 x 108.11 x 113.15.
