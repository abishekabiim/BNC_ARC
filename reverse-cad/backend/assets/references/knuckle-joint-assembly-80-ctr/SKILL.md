# knuckle joint assembly 80 ctr

Folder `knuckle-joint-assembly-80-ctr` · 2D → 3D build from an uploaded drawing / image · created 2026-10-01 08:39 by the ARC auto worker.

## Show it

Push `cad/knuckle-joint-assembly-80-ctr.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/knuckle-joint-assembly-80-ctr-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 215 × 40 × 74 mm (W × D × H) · mass 1250 g · Cast iron (fork/eye ends), stainless steel (pin, collar, taper pin)
- Source of the numbers: drawing title block — massG estimated from built volume 171.5 cm3 x ~7.3 g/cm3; fork spigot length 25 assumed (not dimensioned)

## Revision history

- 2026-10-01 08:39 — request #105: built from the attached reference image (knuckle-joint-assembly-80-ctr-1.jpg); pushed model saved as `cad/knuckle-joint-assembly-80-ctr.dsl`; drawing dimensions 215 × 40 × 74 mm (W × D × H) · mass 1250 g · Cast iron (fork/eye ends), stainless steel (pin, collar, taper pin).
- 2026-10-01 — user: "here it is a fillet". Where each rod's 24-long turned section (dia 26.8, the lines 6 in from the
  edges) runs back into the full 24 square, the drawing shows an R6 fillet; the build had a straight cone. Now a true
  R6 concave fillet (18 frusta), tangent to the turned cylinder and reaching the square's corners exactly at 24 from
  the shoulder, on both rod ends. Nothing else changed.
- 2026-10-06 — dimension test (TEST_REPORT.md). Fixed: the knuckle pin's shank top-edge R2 round sat 1 mm below the
  head and left a 0.27 deep groove under the head; the shank now runs 4 into the head so the round is buried.
  Everything else re-measured OK; pairwise overlap audit clean (8 pairs). Fork spigot 25 is still an assumption
  (not dimensioned; drawn about 20-24 long).
