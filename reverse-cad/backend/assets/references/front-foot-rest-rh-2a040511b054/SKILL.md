# Front Foot Rest RH 2A040511B054

Folder `front-foot-rest-rh-2a040511b054` · 2D → 3D build from an uploaded drawing / image · created 2026-11-16 11:44 by the ARC auto worker.

## Show it

Push `cad/front-foot-rest-rh-2a040511b054.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
`target.json` so the app's Dimensions check can verify it.
When `report.json` is here (every callout of the drawing against this model), send its content as `report`
in the body of the push, so the app's Report button shows the table for this model.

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

- Prompt: (reference image only — model the attached image)
- Images: `image/front-foot-rest-rh-2a040511b054-1.jpg`, `image/front-foot-rest-rh-2a040511b054-2.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 90 × 186 × 10 mm (W × D × H) · mass 271 g · E34, THK 2 mm
- Source of the numbers: drawing title block

## Revision history

- 2026-11-16 11:44 — request #139: built from the attached 2 reference images (front-foot-rest-rh-2a040511b054-1.jpg, front-foot-rest-rh-2a040511b054-2.jpg); pushed model saved as `cad/front-foot-rest-rh-2a040511b054.dsl`; drawing dimensions 90 × 186 × 10 mm (W × D × H) · mass 271 g · E34, THK 2 mm.
