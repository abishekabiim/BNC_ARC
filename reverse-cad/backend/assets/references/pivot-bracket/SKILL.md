# Pivot bracket

Folder `pivot-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-11 12:05 by the ARC auto worker.

## Show it

Push `cad/pivot-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

- Prompt: create a exact model of this image , analyse the image and create
- Images: `image/pivot-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 125.7 × 290.86 × 180.16 mm (W × D × H) · mass 1860 g · Aluminium 6061
- Source of the numbers: drawing dimensions; overall envelope derived — Drawing calls out 80, 90, 25, R25, 2x Dia20, 95, 45deg. Mass = model volume x 2.70 g/cc.

## Revision history

- 2026-09-11 12:05 — request #29: built from the attached reference image (pivot-bracket-1.jpg); pushed model saved as `cad/pivot-bracket.dsl`; drawing dimensions 130 × 141.82 × 163.03 mm (W × D × H) · mass 1860 g · Aluminium 6061.
- 2026-09-16 (this session) — **corrected**: rebuilt from measurement: foot 125.7x25x90 with R25 corners and 2x O20; plate 200.7 deep x 25 thick with 2x O20 at y=175.7; 45deg arm 80 wide x 25 thick with a O30 bore and R40 lug end. The R25 corners now use roundedPoly - the hand-written arcs silently swallowed every bore through them. Dimensions were 130 × 141.82 × 163.03 mm, now 125.7 × 290.86 × 180.16 mm as the DSL actually builds.
