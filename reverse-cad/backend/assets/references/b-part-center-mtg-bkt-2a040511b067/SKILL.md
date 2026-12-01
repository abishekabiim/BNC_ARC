# B Part Center Mtg Bkt 2A040511B067

Folder `b-part-center-mtg-bkt-2a040511b067` · 2D → 3D build from an uploaded drawing / image · created 2026-11-17 04:00 by the ARC auto worker.

## Show it

Push `cad/b-part-center-mtg-bkt-2a040511b067.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/b-part-center-mtg-bkt-2a040511b067-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 39 × 65.5 × 26.5 mm (W × D × H) · mass 51 g · IS 513, THK 2.5 mm
- Source of the numbers: drawing title block

## Revision history

- 2026-11-17 04:00 — request #142: built from the attached reference image (b-part-center-mtg-bkt-2a040511b067-1.jpg); pushed model saved as `cad/b-part-center-mtg-bkt-2a040511b067.dsl`; drawing dimensions 39 × 65.5 × 26.5 mm (W × D × H) · mass 51 g · IS 513, THK 2.5 mm.
