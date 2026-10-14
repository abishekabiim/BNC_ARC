# Twin post bracket

Folder `twin-post-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-11 07:16 by the ARC auto worker.

## Show it

Push `cad/twin-post-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/twin-post-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 55.0 × 16.0 × 32.0 mm (W × D × H) · mass 105 g · Mild steel (assumed)
- Source of the numbers: drawing dimensions; mass from volume 13.4 cm3 x 7.85 g/cm3 (no title block on the sheet) — 55 wide (13+10+9+10+13), 16 deep, 32 tall; base 7 thick with 2x dia-7 holes 40 apart

## Revision history

- 2026-09-11 07:16 — request #24: built from the attached reference image (twin-post-bracket-1.jpg); pushed model saved as `cad/twin-post-bracket.dsl`; drawing dimensions 55 × 16 × 32 mm (W × D × H) · mass 105 g · Mild steel (assumed).
- 2026-09-16 (this session) — **corrected**: posts are FULL 16 depth (were 10 and set back); the O7 cross-bore runs along X through both posts at z=23 (was two separate front-to-back holes); slot floor at z=15; 13-wide x 9-tall notch through the underside. Envelope unchanged, so the size check never saw any of it. Dimensions were 55 × 16 × 32 mm, now 55.0 × 16.0 × 32.0 mm as the DSL actually builds.
