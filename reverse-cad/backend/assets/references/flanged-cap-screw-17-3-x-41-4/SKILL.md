# flanged cap screw 17.3 x 41.4

Folder `flanged-cap-screw-17-3-x-41-4` · 2D → 3D build from an uploaded drawing / image · created 2026-10-01 06:51 by the ARC auto worker.

## Show it

Push `cad/flanged-cap-screw-17-3-x-41-4.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/flanged-cap-screw-17-3-x-41-4-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 17.3 × 17.3 × 41.4 mm (W × D × H) · mass 30.9 g · Steel
- Source of the numbers: drawing (06. Cap Screw, The Designer Parvez) — massG = built volume 3930 mm3 x 7.85 g/cm3 (steel assumed; drawing gives no material/mass)

## Revision history

- 2026-10-01 06:51 — request #101: built from the attached reference image (flanged-cap-screw-17-3-x-41-4-1.jpg); pushed model saved as `cad/flanged-cap-screw-17-3-x-41-4.dsl`; drawing dimensions 17.3 × 17.3 × 41.4 mm (W × D × H) · mass 30.9 g · Steel.
- 2026-10-06 — dimension test. Added the dia 9.7 circle of the top view: a 90 deg countersink at the hex socket
  mouth (a chamfer, as on ISO socket screws). Tip chamfer 0.8 -> 1.0 (measured 1.0 on the side view; not dimensioned).
  41.4 / 29.5 / 2.3 / dia 17.3 / dia 9.7 shank / 7.7 hex / 1.0 x 45 head chamfer all re-measured.
