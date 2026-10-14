# Mercedes G-Class G63 AMG W463 5-door

Folder `mercedes-g-class-g63-amg-w463-5-door` · 2D → 3D build from an uploaded drawing / image · created 2026-10-05 05:18 by the ARC auto worker.

## Show it

Push `cad/mercedes-g-class-g63-amg-w463-5-door.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/mercedes-g-class-g63-amg-w463-5-door-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 4763 × 2056 × 1938 mm (W × D × H) · Steel body
- Source of the numbers: drawing dimensions — Length 4763 includes the spare wheel; width 2056 over mirrors (1855 body over flares); height 1938. Wheelbase 2850, overhangs 821/821, track 1501. No title block or mass on the drawing; massG omitted 

## Revision history

- 2026-10-05 05:18 — request #109: built from the attached reference image (mercedes-g-class-g63-amg-w463-5-door-1.jpg); pushed model saved as `cad/mercedes-g-class-g63-amg-w463-5-door.dsl`; drawing dimensions 4763 × 2056 × 1938 mm (W × D × H) · Steel body.
