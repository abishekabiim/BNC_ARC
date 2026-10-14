# offset branch flanged fitting ex299

Folder `offset-branch-flanged-fitting-ex299` · 2D → 3D build from an uploaded drawing / image · created 2026-10-05 09:14 by the ARC auto worker.

## Show it

Push `cad/offset-branch-flanged-fitting-ex299.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/offset-branch-flanged-fitting-ex299-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 125 × 142 × 135 mm (W × D × H) · mass 2865 g · Grey cast iron (assumed)
- Source of the numbers: drawing — StudyCADCAM 3D exercise 299; no title block. Drawing overall 118 (boss end to oval flange face) x 133 (base face to top); bbox adds the R50 base flange (X to -50) and the two 2 mm spigots. Mass = buil

## Revision history

- 2026-10-05 09:14 — request #118: built from the attached reference image (offset-branch-flanged-fitting-ex299-1.jpg); pushed model saved as `cad/offset-branch-flanged-fitting-ex299.dsl`; drawing dimensions 125 × 142 × 135 mm (W × D × H) · mass 2865 g · Grey cast iron (assumed).
