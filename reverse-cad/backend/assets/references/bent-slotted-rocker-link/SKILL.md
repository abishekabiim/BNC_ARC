# bent slotted rocker link

Folder `bent-slotted-rocker-link` · 2D → 3D build from an uploaded drawing / image · created 2026-09-22 11:41 by the ARC auto worker.

## Show it

Push `cad/bent-slotted-rocker-link.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/bent-slotted-rocker-link-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 260 × 60 × 49.5 mm (W × D × H) · mass 1338 g · Steel
- Source of the numbers: drawing callouts; mass from 170414 mm3 volume x 7.85 g/cm3 (sheet has no title block) — 220 = eye centre distance; 165 deg included angle; hub OD60/ID50 axis Z; eye OD30/ID20 axis Y; 40 wide arm split 5/10/10/10/5

## Revision history

- 2026-09-22 11:41 — request #72: built from the attached reference image (bent-slotted-rocker-link-1.jpg); pushed model saved as `cad/bent-slotted-rocker-link.dsl`; drawing dimensions 260 × 60 × 49.5 mm (W × D × H) · mass 1338 g · Steel.
