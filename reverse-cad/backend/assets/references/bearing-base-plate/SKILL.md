# Bearing base plate

Folder `bearing-base-plate` · 2D → 3D build from an uploaded drawing / image · created 2026-09-12 09:31 by the ARC auto worker.

## Show it

Push `cad/bearing-base-plate.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/bearing-base-plate-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 90 × 60 × 45 mm (W × D × H) · mass 1382 g · Mild steel (assumed)
- Source of the numbers: drawing — 80 from the R20 nose face to the right face, +R30 = 90 overall long; 60 deep; 45 high. No title block; mass = 176.0 cm3 x 7.85 g/cm3 assuming mild steel.

## Revision history

- 2026-09-12 09:31 — request #30: built from the attached reference image (bearing-base-plate-1.jpg); pushed model saved as `cad/bearing-base-plate.dsl`; drawing dimensions 90 × 60 × 45 mm (W × D × H) · mass 1382 g · Mild steel (assumed).
