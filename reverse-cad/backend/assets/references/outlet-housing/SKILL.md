# Outlet Housing

Folder `outlet-housing` · 2D → 3D build from an uploaded drawing / image · created 2026-10-01 06:03 by the ARC auto worker.

## Show it

Push `cad/outlet-housing.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/outlet-housing-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 70.5 × 152.4 × 152.4 mm (W × D × H)
- Source of the numbers: drawing title block — 01. Outlet Housing; material and mass not given on the drawing

## Revision history

- 2026-10-01 06:03 — request #96: built from the attached reference image (outlet-housing-1.jpg); pushed model saved as `cad/outlet-housing.dsl`; drawing dimensions 70.5 × 152.4 × 152.4 mm (W × D × H).
- 2026-10-06 — dimension test against the full drawing set (Water Control Valve PDF). Every callout matches
  (70.5, 37.5, 14.9, 16.5, 168 deg, dia 152.4 / 95.3 / 127.0 / 50.8, lobes dia 39.9, 85.3 square, dia 19.1 and 13.3 holes,
  3.2 bore chamfers both ends) EXCEPT the two neck fillets: the drawing writes "dia 3.0", and this designer's "dia" on a
  fillet is the fillet DIAMETER (proven on the lock lever, whose 62.4 overall only works with R3.2 for "dia 6.4"), so the
  fillets are now R1.5 (were R3), built as exact 10-slice arcs tangent to the cone / neck and the flange / ring faces.
  The drawing's "0.8" (right view) could not be located at the sheet's resolution and is not modelled.
