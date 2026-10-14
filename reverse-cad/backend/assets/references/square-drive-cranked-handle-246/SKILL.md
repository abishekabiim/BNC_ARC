# square drive cranked handle 246

Folder `square-drive-cranked-handle-246` · 2D → 3D build from an uploaded drawing / image · created 2026-10-01 07:06 by the ARC auto worker.

## Show it

Push `cad/square-drive-cranked-handle-246.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/square-drive-cranked-handle-246-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 246 × 44 × 48 mm (W × D × H) · mass 463 g · Steel (assumed)
- Source of the numbers: drawing 08. Handle — mass = built volume 58931 mm3 x 7.85 g/cm3 steel; drawing gives no material or mass

## Revision history

- 2026-10-01 07:06 — request #103: built from the attached reference image (square-drive-cranked-handle-246-1.jpg); pushed model saved as `cad/square-drive-cranked-handle-246.dsl`; drawing dimensions 246 × 44 × 48 mm (W × D × H) · mass 463 g · Steel (assumed).
- 2026-10-06 — dimension test: pin offset 12 -> 12.4 from the square (this sheet has zero-decimal precision; the
  lock lever it engages has its dia 4.3 hole at 12.4, and at 12 the dia 4 pin overlapped the hole wall by 0.25).
  Width 44 follows the top view's R22 hub; the side view's "43" conflicts with it (flagged, not changed).
