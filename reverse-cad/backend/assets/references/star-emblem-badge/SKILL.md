# Star emblem badge

Folder `star-emblem-badge` · 2D → 3D build from an uploaded drawing / image · created 2026-09-11 05:40 by the ARC auto worker.

## Show it

Push `cad/star-emblem-badge.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/star-emblem-badge-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 19.02 × 18.09 × 1 mm (W × D × H) · mass 1.6 g · Stainless steel
- Source of the numbers: drawing — W/D are the extents of the drawing's Dia-20 circumscribed pentagon; H = 1.0 total (0.5 base plate + 0.5 star emboss), rim offset 0.4, star inner radius 3.9. Material and mass are not stated on the dra

## Revision history

- 2026-09-11 05:40 — request #22: built from the attached reference image (star-emblem-badge-1.jpg); pushed model saved as `cad/star-emblem-badge.dsl`; drawing dimensions 19.02 × 18.09 × 1 mm (W × D × H) · mass 1.6 g · Stainless steel.
