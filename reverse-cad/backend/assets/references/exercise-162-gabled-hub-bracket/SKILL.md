# exercise 162 gabled hub bracket

Folder `exercise-162-gabled-hub-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-10-05 04:32 by the ARC auto worker.

## Show it

Push `cad/exercise-162-gabled-hub-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/exercise-162-gabled-hub-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 79 × 65 × 47.5 mm (W × D × H)
- Source of the numbers: drawing (CAD CAM Tutorial Exercise 162) — material and mass not stated on the drawing; built volume 59348 mm3

## Revision history

- 2026-10-05 04:32 — request #107: built from the attached reference image (exercise-162-gabled-hub-bracket-1.jpg); pushed model saved as `cad/exercise-162-gabled-hub-bracket.dsl`; drawing dimensions 79 × 65 × 47.5 mm (W × D × H).
