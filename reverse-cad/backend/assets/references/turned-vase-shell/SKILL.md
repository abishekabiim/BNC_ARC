# Turned vase shell

Folder `turned-vase-shell` · 2D → 3D build from an uploaded drawing / image · created 2026-09-17 11:22 by the ARC auto worker.

## Show it

Push `cad/turned-vase-shell.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/turned-vase-shell-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 135 × 135 × 160 mm (W × D × H)
- Source of the numbers: drawing dimensions — No title block, material or mass on the drawing; name is descriptive. H 160, lip 70, foot neck 55.3, wall 4.4 from callouts; bulb dia 135 and foot dia 91 measured off the drawing at 2.31 px/mm (not di

## Revision history

- 2026-09-17 11:22 — request #46: built from the attached reference image (turned-vase-shell-1.jpg); pushed model saved as `cad/turned-vase-shell.dsl`; drawing dimensions 135 × 135 × 160 mm (W × D × H).
- 2026-09-17 — **corrected**: bulb radius 67.5 → **66.35** (overall Ø135 → **Ø133.55**). The outer diameter is not dimensioned, so it had to be measured — and the row the original measurement used, y = 380, is crossed by the **`59.7` dimension's extension line**, which reads 6 px wider than the metal. Clean rows either side (y = 385–390) give a bulb radius of 154 px.
  - Scale was pinned twice before trusting it: the lip's 70 spans 162 px (0.4321 mm/px) and the dimensioned 160 height spans 369 px (0.4336) — agreeing to 0.3%. On that scale the **foot measures 90.9 against the modelled 91**, confirming the method; only the bulb was out.
  - `Rbulb` does not map 1:1 to the overall width (the R16 arc moves the widest point), so the value was solved by building: 67.5 → 135.00, 66.8 → 134.12, 66.35 → **133.55**.
