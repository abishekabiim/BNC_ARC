# octagonal mug 45h 43.8af

Folder `octagonal-mug-45h-43-8af` · 2D → 3D build from an uploaded drawing / image · created 2026-09-23 09:31 by the ARC auto worker.

## Show it

Push `cad/octagonal-mug-45h-43-8af.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/octagonal-mug-45h-43-8af-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 64 × 43.8 × 45 mm (W × D × H) · mass 37 g · Porcelain (assumed)
- Source of the numbers: drawing — w = body 43.8 across flats + handle 20.2 (front view); massG = 15408 mm3 x 2.4 g/cm3 assumed porcelain, drawing gives no material

## Revision history

- 2026-09-23 09:31 — request #84: built from the attached reference image (octagonal-mug-45h-43-8af-1.jpg); pushed model saved as `cad/octagonal-mug-45h-43-8af.dsl`; drawing dimensions 64 × 43.8 × 45 mm (W × D × H) · mass 37 g · Porcelain (assumed).
