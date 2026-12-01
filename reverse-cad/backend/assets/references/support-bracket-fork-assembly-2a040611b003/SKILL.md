# Support Bracket - Fork Assembly 2A040611B003

Folder `support-bracket-fork-assembly-2a040611b003` · 2D → 3D build from an uploaded drawing / image · created 2026-11-20 04:07 by the ARC auto worker.

## Show it

Push `cad/support-bracket-fork-assembly-2a040611b003.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/support-bracket-fork-assembly-2a040611b003-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 162.5 × 70 × 71.3 mm (W × D × H) · mass 345 g · SPFH 590, 3.0 mm THK
- Source of the numbers: drawing title block

## Revision history

- 2026-11-20 04:07 — request #150: built from the attached reference image (support-bracket-fork-assembly-2a040611b003-1.jpg); pushed model saved as `cad/support-bracket-fork-assembly-2a040611b003.dsl`; drawing dimensions 162.5 × 70 × 71.3 mm (W × D × H) · mass 345 g · SPFH 590, 3.0 mm THK.
