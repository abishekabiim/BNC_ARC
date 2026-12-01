# Rear mudguard mtg bkt 2A041511B003

Folder `rear-mudguard-mtg-bkt-2a041511b003` · 2D → 3D build from an uploaded drawing / image · created 2026-10-23 11:28 by the ARC auto worker.

## Show it

Push `cad/rear-mudguard-mtg-bkt-2a041511b003.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/rear-mudguard-mtg-bkt-2a041511b003-1.jpg`, `image/rear-mudguard-mtg-bkt-2a041511b003-2.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 197.5 × 106.4 × 257.2 mm (W × D × H) · mass 188 g · E34 steel sheet, THK 1.6
- Source of the numbers: —

## Revision history

- 2026-10-23 11:28 — request #34: built from the attached 2 reference images (rear-mudguard-mtg-bkt-2a041511b003-1.jpg, rear-mudguard-mtg-bkt-2a041511b003-2.jpg); pushed model saved as `cad/rear-mudguard-mtg-bkt-2a041511b003.dsl`; drawing dimensions 197.5 × 106.4 × 257.2 mm (W × D × H) · mass 188 g · E34 steel sheet, THK 1.6.
