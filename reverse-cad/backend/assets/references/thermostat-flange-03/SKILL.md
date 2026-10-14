# Thermostat flange 03

Folder `thermostat-flange-03` · 2D → 3D build from an uploaded drawing / image · created 2026-10-01 06:34 by the ARC auto worker.

## Show it

Push `cad/thermostat-flange-03.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/thermostat-flange-03-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 48.3 × 92.5 × 10.9 mm (W × D × H) · mass 210.8 g · Steel (assumed)
- Source of the numbers: drawing title block — Title block: 03. Thermostat Flenge. Material not stated; mass = 26852.6 mm3 x 7.85 g/cm3 (steel assumed).

## Revision history

- 2026-10-01 06:34 — request #98: built from the attached reference image (thermostat-flange-03-1.jpg); pushed model saved as `cad/thermostat-flange-03.dsl`; drawing dimensions 48.3 × 92.5 × 10.9 mm (W × D × H) · mass 210.8 g · Steel (assumed).
