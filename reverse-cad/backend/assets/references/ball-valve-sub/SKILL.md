# Ball valve sub

Folder `ball-valve-sub` · 2D → 3D build from an uploaded drawing / image · created 2026-10-01 06:37 by the ARC auto worker.

## Show it

Push `cad/ball-valve-sub.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/ball-valve-sub-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 50.8 × 33.6 × 137.7 mm (W × D × H) · mass 527 g · Brass (assumed)
- Source of the numbers: drawing title block — Name from title block 04. Ball Valve Sub. Mass = built volume 62046 mm3 x 8.5 g/cm3 brass (material not stated on drawing).

## Revision history

- 2026-10-01 06:37 — request #99: built from the attached reference image (ball-valve-sub-1.jpg); pushed model saved as `cad/ball-valve-sub.dsl`; drawing dimensions 50.8 × 33.6 × 137.7 mm (W × D × H) · mass 527 g · Brass (assumed).
- 2026-10-06 — dimension test: the stem cylinder ran 0.5 into the square drive (union overlap), so the square was
  only 30.5 long and the visible stem 59.8. The stem now stops at the shoulder: square 31.0, stem 59.3, total 137.7.
  Note: the 33.6 is not a separate flat - a dia 50.8 sphere with a dia 38.1 through-bore is exactly 33.6 long.
