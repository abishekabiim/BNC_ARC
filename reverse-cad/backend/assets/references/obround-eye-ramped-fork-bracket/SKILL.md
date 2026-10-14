# obround eye ramped fork bracket

Folder `obround-eye-ramped-fork-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-21 07:22 by the ARC auto worker.

## Show it

Push `cad/obround-eye-ramped-fork-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/obround-eye-ramped-fork-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 84 × 36 × 30 mm (W × D × H) · mass 242 g · Steel
- Source of the numbers: drawing (no title block); mass = built volume 30870.8 mm3 x 7.85 g/cm3 — 84x36x30 plate: R18 eye end, 24x12 obround slot with CH 2x2 top chamfer, 164deg ramp x=24 to 45, 30 tall boss from x=48, 9 wide x 6 deep underside recess, R7.5 fork notch

## Revision history

- 2026-09-21 07:22 — request #57: built from the attached reference image (obround-eye-ramped-fork-bracket-1.jpg); pushed model saved as `cad/obround-eye-ramped-fork-bracket.dsl`; drawing dimensions 84 × 36 × 30 mm (W × D × H) · mass 242 g · Steel.
