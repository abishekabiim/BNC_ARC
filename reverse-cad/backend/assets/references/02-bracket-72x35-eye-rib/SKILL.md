# 02 bracket 72x35 eye rib

Folder `02-bracket-72x35-eye-rib` · 2D → 3D build from an uploaded drawing / image · created 2026-10-05 04:20 by the ARC auto worker.

## Show it

Push `cad/02-bracket-72x35-eye-rib.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/02-bracket-72x35-eye-rib-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 72 × 35 × 75 mm (W × D × H) · mass 350 g · Fe 410 WA IS 2062
- Source of the numbers: drawing title block — massG = finished weight 0.35 kg from title block; built volume 43934 mm3 x 7.85 g/cm3 = 345 g

## Revision history

- 2026-10-05 04:20 — request #106: built from the attached reference image (02-bracket-72x35-eye-rib-1.jpg); pushed model saved as `cad/02-bracket-72x35-eye-rib.dsl`; drawing dimensions 72 × 35 × 75 mm (W × D × H) · mass 350 g · Fe 410 WA IS 2062.
