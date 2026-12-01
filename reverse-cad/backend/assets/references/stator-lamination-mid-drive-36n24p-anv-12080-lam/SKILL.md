# Stator Lamination Mid-Drive 36N24P ANV-12080-LAM

Folder `stator-lamination-mid-drive-36n24p-anv-12080-lam` · 2D → 3D build from an uploaded drawing / image · created 2026-10-30 06:49 by the ARC auto worker.

## Show it

Push `cad/stator-lamination-mid-drive-36n24p-anv-12080-lam.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/stator-lamination-mid-drive-36n24p-anv-12080-lam-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 120 × 120 × 0.35 mm (W × D × H) · mass 11.73 g · M250-35A electrical steel 0.35 mm
- Source of the numbers: the drawing's text layer; the slot profile from Detail B and the original SVG's paths (1:1 view)

## Revision history

- 2026-10-30 06:49 — request #72: built from the attached reference image (stator-lamination-mid-drive-36n24p-anv-12080-lam-1.jpg); pushed model saved as `cad/stator-lamination-mid-drive-36n24p-anv-12080-lam.dsl`; drawing dimensions 120 × 120 × 0.35 mm (W × D × H) · mass 11.73 g · M250-35A electrical steel 0.35 mm.
- 2026-10-30 — user (the model's tooth tips, one circled, beside the drawing): "why this step, fix this". The first
  build cut a tip relief from the notes: the flank ran from the 2 mm opening at R40.5 to R41.7, where it met the
  parallel tooth side at 8.5°, leaving a step on every flank, plus an R0.3 there. The drawing does not draw it:
  Detail B at 5:1 (line centres, 5.0° all the way down) and the original SVG's paths (`ANV-12080-LAM.svg`, 1:1 view,
  every slot) give each flank as ONE straight line, 15.05 long and 5.0° off the slot centre, from the R0.5 bottom
  corner (r 56.06) to the R0.5 tip corner (r 41.03). Rebuilt as drawn: the tooth lines run straight to the R0.5 tip
  corners and the opening at the bore is 1.64. Report rows R41.7, 1.2, opening 2, R0.3 and the 20° taper are
  mismatches with the reason. Gates: 119.99 x 119.99 x 0.35, R1.25 x3, R0.5 x144 (no R0.3), 146 flat faces (one per
  flank), volume 1534.7 mm3 = 11.74 g. The old script and report are in `previous/` (suffix `2026-10-30-tip-relief`).
