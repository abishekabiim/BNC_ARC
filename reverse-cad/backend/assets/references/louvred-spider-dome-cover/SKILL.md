# louvred spider dome cover

Folder `louvred-spider-dome-cover` · 2D → 3D build from an uploaded drawing / image · created 2026-09-22 07:04 by the ARC auto worker.

## Show it

Push `cad/louvred-spider-dome-cover.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/louvred-spider-dome-cover-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 250 × 250 × 70 mm (W × D × H) · mass 1715 g · Aluminium
- Source of the numbers: drawing: 250 envelope, 70 overall, R250 dome, 3 mm wall — no title block; mass = built volume 635.3 cm3 x 2.70 g/cm3

## Revision history

- 2026-09-22 07:04 — request #68: built from the attached reference image (louvred-spider-dome-cover-1.jpg); pushed model saved as `cad/louvred-spider-dome-cover.dsl`; drawing dimensions 250 × 250 × 70 mm (W × D × H) · mass 1715 g · Aluminium.
- 2026-09-24 07:45 — request #89: built from the attached reference image (louvred-spider-dome-cover-2.jpg); pushed model saved as `cad/louvred-spider-dome-cover.dsl`; drawing dimensions 250 × 250 × 70 mm (W × D × H) · mass 432 g · Aluminium.
