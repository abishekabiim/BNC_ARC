# Stator lamination HM-254 NEMI-HM254-LAM-001

Folder `stator-lamination-hm-254-nemi-hm254-lam-001` · 2D → 3D build from an uploaded drawing / image · created 2026-10-31 04:29 by the ARC auto worker.

## Show it

Push `cad/stator-lamination-hm-254-nemi-hm254-lam-001.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/stator-lamination-hm-254-nemi-hm254-lam-001-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 254 × 254 × 0.35 mm (W × D × H) · mass 49.22 g · M250-35A electrical steel 0.35 mm
- Source of the numbers: —

## Revision history

- 2026-10-31 04:29 — request #80: built from the attached reference image (stator-lamination-hm-254-nemi-hm254-lam-001-1.jpg); pushed model saved as `cad/stator-lamination-hm-254-nemi-hm254-lam-001.dsl`; drawing dimensions 254 × 254 × 0.35 mm (W × D × H) · mass 49.22 g · M250-35A electrical steel 0.35 mm.
