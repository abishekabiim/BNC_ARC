# Slat 900 x 242 x 40 RFQ26026-SLT-001

Folder `slat-900-x-242-x-40-rfq26026-slt-001` · 2D → 3D build from an uploaded drawing / image · created 2026-11-11 04:53 by the ARC auto worker.

## Show it

Push `cad/slat-900-x-242-x-40-rfq26026-slt-001.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
`target.json` so the app's Dimensions check can verify it.
When `report.json` is here (every callout of the drawing against this model), send its content as `report`
in the body of the push, so the app's Report button shows the table for this model.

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

- Prompt: (reference image only — model the attached image)
- Images: `image/slat-900-x-242-x-40-rfq26026-slt-001-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 900 × 242 × 40 mm (W × D × H) · mass 6610 g · IS 2062 E250 / CRCA 3 mm, powder coated
- Source of the numbers: —

## Revision history

- 2026-11-11 04:53 — request #99: built from the attached reference image (slat-900-x-242-x-40-rfq26026-slt-001-1.jpg); pushed model saved as `cad/slat-900-x-242-x-40-rfq26026-slt-001.dsl`; drawing dimensions 900 × 242 × 40 mm (W × D × H) · mass 6610 g · IS 2062 E250 / CRCA 3 mm, powder coated.
