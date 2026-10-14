# barrel top bearing block

Folder `barrel-top-bearing-block` · 2D → 3D build from an uploaded drawing / image · created 2026-09-23 06:14 by the ARC auto worker.

## Show it

Push `cad/barrel-top-bearing-block.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/barrel-top-bearing-block-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 90 × 60 × 60 mm (W × D × H) · mass 967 g · Steel
- Source of the numbers: drawing — 90 long, 60 wide, R30 barrel top on 30 straight walls, O48 bore, O15 and O10 through-holes at 20 from each end; no title block, material assumed steel, mass = 123236 mm3 x 7.85 g/cc

## Revision history

- 2026-09-23 06:14 — request #77: built from the attached reference image (barrel-top-bearing-block-1.jpg); pushed model saved as `cad/barrel-top-bearing-block.dsl`; drawing dimensions 90 × 60 × 60 mm (W × D × H) · mass 967 g · Steel.
