# cylindrical work holder v clamp

Folder `cylindrical-work-holder-v-clamp` · 2D → 3D build from an uploaded drawing / image · created 2026-10-05 09:51 by the ARC auto worker.

## Show it

Push `cad/cylindrical-work-holder-v-clamp.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

- Prompt: analyse deeply and create a model
- Images: `image/cylindrical-work-holder-v-clamp-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 182 × 76 × 240 mm (W × D × H) · mass 5893 g · Steel (assumed)
- Source of the numbers: drawing title block — Title block (Arabic): cylindrical objects holder, scale 1:2, drawn by Iyad Deeb. Drawing dims used: 191 base-to-bush-top, head 65x75, span 103, base 16, fixed jaw 47.17, screw thread 90 / hub 28 / pil

## Revision history

- 2026-10-05 09:51 — request #121: built from the attached reference image (cylindrical-work-holder-v-clamp-1.jpg); pushed model saved as `cad/cylindrical-work-holder-v-clamp.dsl`; drawing dimensions 182 × 76 × 240 mm (W × D × H) · mass 5893 g · Steel (assumed).
- 2026-10-05 10:14 — request #122: built from the attached reference image (cylindrical-work-holder-v-clamp-2.jpg); pushed model saved as `cad/cylindrical-work-holder-v-clamp.dsl`; drawing dimensions 182 × 145.2 × 240 mm (W × D × H) · mass 5101 g · Steel (assumed).
