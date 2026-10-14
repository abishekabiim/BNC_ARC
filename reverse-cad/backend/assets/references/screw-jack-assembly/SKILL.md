# Screw Jack Assembly

Folder `screw-jack-assembly` · 2D → 3D build from an uploaded drawing / image · created 2026-10-01 07:45 by the ARC auto worker.

## Show it

Push `cad/screw-jack-assembly.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/screw-jack-assembly-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 382 × 140 × 306 mm (W × D × H) · mass 9000 g · Cast iron body/rod/cup, stainless nut/washer/tommy bar, steel set screw
- Source of the numbers: drawing (CAD Experts DWG SCREW JACK ASSEMBLY) — 7 parts. Envelope = assembled stack: body 185 + nut + screw rod (shaft bottom at z45) + cup top at z306; X runs from body flange -70 to tommy bar end +312. Mass estimated from built volume 1249 cm3 x 

## Revision history

- 2026-10-01 07:45 — request #104: built from the attached reference image (screw-jack-assembly-1.jpg); pushed model saved as `cad/screw-jack-assembly.dsl`; drawing dimensions 382 × 140 × 306 mm (W × D × H) · mass 9000 g · Cast iron body/rod/cup, stainless nut/washer/tommy bar, steel set screw.
- 2026-10-06 — dimension test against the drawing (TEST_REPORT.md). Fixed: screw rod 3 mm thread relief under the head
  at the root dia 30 (was full dia 36), 2 x 45 deg chamfers on both ends of the dia 12 cross hole, nut flange rim an exact
  full R5 round (was a R4.9 fillet). All other callouts re-measured OK; pairwise overlap audit clean (13 pairs).
  Knurling on the rod head is a surface texture and is not modelled.
