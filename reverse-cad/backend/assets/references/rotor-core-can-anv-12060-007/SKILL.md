# Rotor core can ANV-12060-007

Folder `rotor-core-can-anv-12060-007` · 2D → 3D build from an uploaded drawing / image · created 2026-11-11 08:52 by the ARC auto worker.

## Show it

Push `cad/rotor-core-can-anv-12060-007.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/rotor-core-can-anv-12060-007-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 60 × 67.4 × 67.4 mm (W × D × H) · mass 560.7 g · AISI 1010 steel
- Source of the numbers: —

## Revision history

- 2026-11-11 08:52 — request #109: built from the attached reference image (rotor-core-can-anv-12060-007-1.jpg); pushed model saved as `cad/rotor-core-can-anv-12060-007.dsl`; drawing dimensions 60 × 67.4 × 67.4 mm (W × D × H) · mass 560.7 g · AISI 1010 steel.
