# Valve body three-flange 166

Folder `valve-body-three-flange-166` · 2D → 3D build from an uploaded drawing / image · created 2026-10-05 06:32 by the ARC auto worker.

## Show it

Push `cad/valve-body-three-flange-166.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/valve-body-three-flange-166-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 166 × 194 × 161 mm (W × D × H) · mass 9606 g · AISI 316L
- Source of the numbers: drawing title block — Title block weight 9.606 kg; built volume 1,204,995 mm3 x 7.98 g/cm3 = 9.62 kg (0.1% off). d = branch face (-116) to top-flange end (+78); h = run-flange bottom (-73) to top face (+88).

## Revision history

- 2026-10-05 06:32 — request #113: built from the attached reference image (valve-body-three-flange-166-1.jpg); pushed model saved as `cad/valve-body-three-flange-166.dsl`; drawing dimensions 166 × 194 × 161 mm (W × D × H) · mass 9606 g · AISI 316L.
