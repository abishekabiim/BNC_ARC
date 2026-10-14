# mini crank case

Folder `mini-crank-case` · 2D → 3D build from an uploaded drawing / image · created 2026-10-05 09:30 by the ARC auto worker.

## Show it

Push `cad/mini-crank-case.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/mini-crank-case-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 22 × 21.5 × 17 mm (W × D × H) · mass 6.5 g · Aluminium 6061 (assumed)
- Source of the numbers: drawing title block — Title Mini Crank Case. 22 x 15 x 17 block + 6.5 rear boss (Y 21.5). Mass = built volume 2395.6 mm3 x 2.70 g/cm3; material not legible on sheet, aluminium assumed.

## Revision history

- 2026-10-05 09:30 — request #119: built from the attached reference image (mini-crank-case-1.jpg); pushed model saved as `cad/mini-crank-case.dsl`; drawing dimensions 22 × 21.5 × 17 mm (W × D × H) · mass 6.5 g · Aluminium 6061 (assumed).
- 2026-10-05 09:36 — request #120: built from the attached reference image (mini-crank-case-2.jpg); pushed model saved as `cad/mini-crank-case.dsl`; drawing dimensions 22 × 21.5 × 17 mm (W × D × H) · mass 6.1 g · Aluminium 6061 (assumed).
