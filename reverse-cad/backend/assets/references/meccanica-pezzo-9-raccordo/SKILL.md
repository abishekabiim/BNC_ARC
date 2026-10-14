# meccanica pezzo 9 raccordo

Folder `meccanica-pezzo-9-raccordo` · 2D → 3D build from an uploaded drawing / image · created 2026-10-05 06:18 by the ARC auto worker.

## Show it

Push `cad/meccanica-pezzo-9-raccordo.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/meccanica-pezzo-9-raccordo-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 80.56 × 50 × 50.56 mm (W × D × H) · mass 127.5 g · Aluminium (assumed)
- Source of the numbers: drawing title block (Meccanica pezzo 9, raccordi R2, scale 1:1) — Overall W/H derived from 65 base + 45deg flange at 37.83 centre height (36x36x4). Mass = 47220 mm3 x 2.70 g/cm3, aluminium assumed (no material in title block).

## Revision history

- 2026-10-05 06:18 — request #112: built from the attached reference image (meccanica-pezzo-9-raccordo-1.jpg); pushed model saved as `cad/meccanica-pezzo-9-raccordo.dsl`; drawing dimensions 80.56 × 50 × 50.56 mm (W × D × H) · mass 127.5 g · Aluminium (assumed).
