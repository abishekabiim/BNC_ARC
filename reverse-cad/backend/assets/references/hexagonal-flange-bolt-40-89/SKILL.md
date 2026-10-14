# hexagonal flange bolt 40.89

Folder `hexagonal-flange-bolt-40-89` · 2D → 3D build from an uploaded drawing / image · created 2026-10-01 06:54 by the ARC auto worker.

## Show it

Push `cad/hexagonal-flange-bolt-40-89.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/hexagonal-flange-bolt-40-89-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 24.64 × 24.64 × 40.89 mm (W × D × H) · mass 63.4 g · Steel
- Source of the numbers: drawing title block (07. Hexagonal Bolt) — massG = built volume 8074.9 mm3 x steel 7.85 g/cm3; drawing gives no mass or material

## Revision history

- 2026-10-01 06:54 — request #102: built from the attached reference image (hexagonal-flange-bolt-40-89-1.jpg); pushed model saved as `cad/hexagonal-flange-bolt-40-89.dsl`; drawing dimensions 24.64 × 24.64 × 40.89 mm (W × D × H) · mass 63.4 g · Steel.
