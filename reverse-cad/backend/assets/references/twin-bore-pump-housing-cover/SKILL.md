# twin bore pump housing cover

Folder `twin-bore-pump-housing-cover` · 2D → 3D build from an uploaded drawing / image · created 2026-09-22 05:16 by the ARC auto worker.

## Show it

Push `cad/twin-bore-pump-housing-cover.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/twin-bore-pump-housing-cover-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 261 × 122 × 90 mm (W × D × H) · mass 1233 g · Cast aluminium
- Source of the numbers: drawing dimensions; mass = modelled volume 456506 mm3 x 2.7 g/cm3 — three views plus offset section A-A; drawing carries no title-block part name

## Revision history

- 2026-09-22 05:16 — request #66: built from the attached reference image (twin-bore-pump-housing-cover-1.jpg); pushed model saved as `cad/twin-bore-pump-housing-cover.dsl`; drawing dimensions 261 × 122 × 90 mm (W × D × H) · mass 1233 g · Cast aluminium.
- 2026-09-24 09:13 — request #91: built from the attached reference image (twin-bore-pump-housing-cover-2.jpg); pushed model saved as `cad/twin-bore-pump-housing-cover.dsl`; drawing dimensions 261 × 122 × 90 mm (W × D × H) · mass 1031 g · Cast aluminium.
