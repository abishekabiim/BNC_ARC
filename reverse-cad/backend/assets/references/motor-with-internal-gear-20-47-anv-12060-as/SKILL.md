# Motor with internal gear 20-47 ANV-12060-AS

Folder `motor-with-internal-gear-20-47-anv-12060-as` · 2D → 3D build from an uploaded drawing / image · created 2026-11-12 05:54 by the ARC auto worker.

## Show it

Push `cad/motor-with-internal-gear-20-47-anv-12060-as.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

- Prompt: create a 3d model if these parts are available assemble it
- Images: `image/motor-with-internal-gear-20-47-anv-12060-as-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 215.1 × 145.04 × 164.62 mm (W × D × H) · mass 5400 g
- Source of the numbers: drawing title block

## Revision history

- 2026-11-12 05:54 — request #121: built from the attached reference image (motor-with-internal-gear-20-47-anv-12060-as-1.jpg); pushed model saved as `cad/motor-with-internal-gear-20-47-anv-12060-as.dsl`; drawing dimensions 215.1 × 145.04 × 164.62 mm (W × D × H) · mass 5400 g.
- 2026-11-14 04:16 — request #127: built from the attached reference image (motor-with-internal-gear-20-47-anv-12060-as-2.jpg); pushed model saved as `cad/motor-with-internal-gear-20-47-anv-12060-as.dsl`; drawing dimensions 215.1 × 145.04 × 164.62 mm (W × D × H) · mass 5400 g.
