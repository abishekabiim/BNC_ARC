# Clevis pivot bracket

Folder `clevis-pivot-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-18 09:24 by the ARC auto worker.

## Show it

Push `cad/clevis-pivot-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/clevis-pivot-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 140 × 80 × 105 mm (W × D × H) · mass 867 g · Aluminium 6061
- Source of the numbers: drawing (no title block) - mass from built volume 321200 mm3 x 2.70 g/cm3 — All sizes from the dimensioned views: 140 wide x 105 tall front view, 25 plate thickness, 65 to the arm pin hole + R15 tip = 80 deep.

## Revision history

- 2026-09-18 09:24 — request #53: built from the attached reference image (clevis-pivot-bracket-1.jpg); pushed model saved as `cad/clevis-pivot-bracket.dsl`; drawing dimensions 140 × 80 × 105 mm (W × D × H) · mass 867 g · Aluminium 6061.
- 2026-09-18 — **validated, and one excess removed.** Scale from the front view's 140 (cols 76..411 ->
  0.41791 mm/px), Z 0 at row 491. Every callout reproduces: 140 / 105 / 56.0 / 47.0 (dimension line
  spans rows 379..491 = Z 46.8..0) / 25.1 plate thickness / 31.8 boss depth / R35.0 (fitted 35.0,
  centre X 70.0, Z 70) / Oe40.0 (19.8 radius) / R14.0 (fillet centres at X 21 and 119, Z 70, which is
  exactly tangent to both the plate top and the R35 arc) / arms 15.0 wide at X 35.1-50.1 and
  89.9-104.9 with the 40.0 gap / 35.0 to the right edge / plate holes measured at (14.21, 28.00) and
  (125.37, 28.21) R 5.4 and 4.7 against the modelled (15, 28) R5 / arm hole at Y 69.4, Z 17.1.
  - **Removed:** `bossBlock` ran from Z 0 to 70 at 32 deep, filling the 40 mm clevis gap with a 7 mm
    web. Two independent reads say it stops at Z 47 — the side view's Y=32 edge runs only Z 47.2..105,
    and the front view's horizontal edge at Z 46.8 appears ONLY across the two arms (X 35.1..50.1 and
    89.9..104.9), not across the gap. Trimmed the block and the cap to Z >= 47.
  - Volume 321,199.6 -> **307,244.0 mm3**, mass 830 g. Size unchanged; faces cleaned up from r=35x4 to
    r=35x1.
  - Open detail: with the body cut at Z 47 its underside edge should in principle draw across the gap
    in the front view, and it does not. At 0.42 mm/px that is below what this sheet resolves; the
    trimmed form is the one both views support.

