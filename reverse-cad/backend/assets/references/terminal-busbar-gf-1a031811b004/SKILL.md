# Terminal Busbar GF 1A031811B004

Folder `terminal-busbar-gf-1a031811b004` · 2D → 3D build from an uploaded drawing / image · created 2026-10-29 03:36 by the ARC auto worker.

## Show it

Push `cad/terminal-busbar-gf-1a031811b004.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

- Prompt: Create a 3D model of this image
- Images: `image/terminal-busbar-gf-1a031811b004-1.jpg`, `image/terminal-busbar-gf-1a031811b004-2.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 45 × 10 × 1.6 mm (W × D × H) · mass 5 g · CU-EPT (copper), tin coated
- Source of the numbers: —

## Revision history

- 2026-10-29 03:36 — request #54: built from the attached 2 reference images (terminal-busbar-gf-1a031811b004-1.jpg, terminal-busbar-gf-1a031811b004-2.jpg); pushed model saved as `cad/terminal-busbar-gf-1a031811b004.dsl`; drawing dimensions 45 × 10 × 1.6 mm (W × D × H) · mass 5 g · CU-EPT (copper), tin coated.
