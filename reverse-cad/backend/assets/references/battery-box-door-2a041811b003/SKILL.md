# Battery box door 2A041811B003

Folder `battery-box-door-2a041811b003` · 2D → 3D build from an uploaded drawing / image · created 2026-10-24 04:20 by the ARC auto worker.

## Show it

Push `cad/battery-box-door-2a041811b003.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/battery-box-door-2a041811b003-1.jpg`, `image/battery-box-door-2a041811b003-2.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 236 × 331.6 × 14.8 mm (W × D × H) · mass 846 g · IS 513 CR3, THK 1.6 mm
- Source of the numbers: drawing title block

## Revision history

- 2026-10-24 04:20 — request #38: built from the attached 2 reference images (battery-box-door-2a041811b003-1.jpg, battery-box-door-2a041811b003-2.jpg); pushed model saved as `cad/battery-box-door-2a041811b003.dsl`; drawing dimensions 236 × 331.6 × 14.8 mm (W × D × H) · mass 846 g · IS 513 CR3, THK 1.6 mm.
- 2026-10-24 (owner: "you identifying the mismatch then make it match and correct the mistake"): report row "5.8 (35° leg, section B-B)" corrected from mismatch (6.28) to ok (5.77). The 5.8 is the span from the base's top-face corner to the flange's outer corner. SECTION A-A (scale 4) draws the flange as 3.58 rise / 6.24 corner to corner / 5.88 upright, as modelled. The model (`cad/*.dsl`) is unchanged and was rebuilt: 236 x 331.6 x 14.8, the dimension check passes, volume 114440 mm3. The old report is in `previous/report-2026-10-24-0950.json`. The mass stays a mismatch: 898 g against the title block's 846 g. The drawing's own flat blank (sheet 2) weighs about 886 g at 1.6 mm CR3, so no model of this drawing can weigh 846 g.
