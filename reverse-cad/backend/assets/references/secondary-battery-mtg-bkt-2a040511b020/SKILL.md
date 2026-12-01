# Secondary Battery Mtg Bkt 2A040511B020

Folder `secondary-battery-mtg-bkt-2a040511b020` · 2D → 3D build from an uploaded drawing / image · created 2026-11-16 09:31 by the ARC auto worker.

## Show it

Push `cad/secondary-battery-mtg-bkt-2a040511b020.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/secondary-battery-mtg-bkt-2a040511b020-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 265 × 134.8 × 7 mm (W × D × H) · mass 490 g · SPFH 590, THK 2 mm
- Source of the numbers: —

## Revision history

- 2026-11-16 09:31 — request #136: built from the attached reference image (secondary-battery-mtg-bkt-2a040511b020-1.jpg); pushed model saved as `cad/secondary-battery-mtg-bkt-2a040511b020.dsl`; drawing dimensions 265 × 134.8 × 7 mm (W × D × H) · mass 490 g · SPFH 590, THK 2 mm.
