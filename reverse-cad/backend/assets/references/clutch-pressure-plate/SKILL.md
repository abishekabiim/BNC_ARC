# clutch pressure plate

Folder `clutch-pressure-plate` · 2D → 3D build from an uploaded drawing / image · created 2026-09-22 09:18 by the ARC auto worker.

## Show it

Push `cad/clutch-pressure-plate.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/clutch-pressure-plate-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 116 × 106.93 × 10 mm (W × D × H) · mass 234 g · Steel
- Source of the numbers: drawing title block DAuto_A4_000 PRESSURE PLATE; mass = volume 29802 mm3 x 7.85 g/cm3

## Revision history

- 2026-09-22 09:18 — request #69: built from the attached reference image (clutch-pressure-plate-1.jpg); pushed model saved as `cad/clutch-pressure-plate.dsl`; drawing dimensions 116 × 106.93 × 10 mm (W × D × H) · mass 234 g · Steel.
- 2026-09-24 08:54 — request #90: built from the attached reference image (clutch-pressure-plate-2.jpg); pushed model saved as `cad/clutch-pressure-plate.dsl`; drawing dimensions 116 × 106.93 × 10 mm (W × D × H) · mass 208 g · Steel.
