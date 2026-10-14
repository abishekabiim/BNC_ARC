# Bent clevis bracket

Folder `bent-clevis-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-16 05:19 by the ARC auto worker.

## Show it

Push `cad/bent-clevis-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/bent-clevis-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 195.42 × 60 × 69.78 mm (W × D × H) · mass 1650 g · Mild steel (assumed)
- Source of the numbers: drawing — No title block on the drawing; mass = modelled volume (~210 cm3) x 7.85 g/cm3. D=60 is called out; W and H derive from the 150 plate length plus the 135 deg bend and 60.5 tab.

## Revision history

- 2026-09-16 05:19 — request #35: built from the attached reference image (bent-clevis-bracket-1.jpg); pushed model saved as `cad/bent-clevis-bracket.dsl`; drawing dimensions 199.14 × 60 × 69.78 mm (W × D × H) · mass 1650 g · Mild steel (assumed).
- 2026-09-16 (this session) — **corrected**: lug end rebuilt as one closed profile (taper + tangent R15 arc) — the old union of a polygon with a tangential cylinder left a visible sliver. Plate shortened 153.728 -> 150 to match the 60+60+30 chain, tab root moved with it. Dimensions were 199.14 × 60 × 69.78 mm, now 195.42 × 60 × 69.78 mm.
