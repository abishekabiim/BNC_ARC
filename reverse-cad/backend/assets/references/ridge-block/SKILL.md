# ridge block

Folder `ridge-block` · 2D → 3D build from an uploaded drawing / image · created 2026-09-11 09:24 by the ARC auto worker.

## Show it

Push `cad/ridge-block.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/ridge-block-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 56.0 × 18.0 × 25.68 mm (W × D × H) · mass 131 g · Mild steel (assumed)
- Source of the numbers: drawing dimensions; no title block, mass = 16.67 cm3 x 7.85 g/cm3

## Revision history

- 2026-09-11 09:24 — request #26: built from the attached reference image (ridge-block-1.jpg); pushed model saved as `cad/ridge-block.dsl`; drawing dimensions 56 × 18 × 20 mm (W × D × H) · mass 131 g · Mild steel (assumed).
- 2026-09-16 (this session) — **corrected**: the centre feature is a GROOVE, not a rail - the plan's middle 6-wide strip is 47 long while the outer strips are 36, so the middle sits lower. Height corrected 20 -> 25.68: the '13' callout is the vertical end face, not the base height. Dimensions were 56 × 18 × 20 mm, now 56.0 × 18.0 × 25.68 mm as the DSL actually builds.
