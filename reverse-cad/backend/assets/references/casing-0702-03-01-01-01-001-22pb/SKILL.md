# Casing 0702-03-01-01-01-001-22PB

Folder `casing-0702-03-01-01-01-001-22pb` · 2D → 3D build from an uploaded drawing / image · created 2026-11-12 08:53 by the ARC auto worker.

## Show it

Push `cad/casing-0702-03-01-01-01-001-22pb.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

- Prompt: Create a 3D model of this image
- Images: `image/casing-0702-03-01-01-01-001-22pb-1.jpg`, `image/casing-0702-03-01-01-01-001-22pb-2.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 575 × 420 × 420 mm (W × D × H) · Stainless steel MDN-59
- Source of the numbers: drawing title block

## Revision history

- 2026-11-12 08:53 — request #123: built from the attached 2 reference images (casing-0702-03-01-01-01-001-22pb-1.jpg, casing-0702-03-01-01-01-001-22pb-2.jpg); pushed model saved as `cad/casing-0702-03-01-01-01-001-22pb.dsl`; drawing dimensions 575 × 420 × 420 mm (W × D × H) · Stainless steel MDN-59.
