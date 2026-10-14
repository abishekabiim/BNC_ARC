# DAuto twin cylinder support

Folder `dauto-twin-cylinder-support` · 2D → 3D build from an uploaded drawing / image · created 2026-09-28 07:00 by the ARC auto worker.

## Show it

Push `cad/dauto-twin-cylinder-support.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/dauto-twin-cylinder-support-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 169.8 × 142.5 × 73 mm (W × D × H) · mass 619 g · Cast iron (CI)
- Source of the numbers: drawing title block — Title SUPPORT, DAuto_A4_000; mass = built volume 85998 mm3 x 7.2 g/cm3 (CI), no weight on the sheet

## Revision history

- 2026-09-28 07:00 — request #95: built from the attached reference image (dauto-twin-cylinder-support-1.jpg); pushed model saved as `cad/dauto-twin-cylinder-support.dsl`; drawing dimensions 169.8 × 142.5 × 73 mm (W × D × H) · mass 619 g · Cast iron (CI).
