# slotted channel bracket

Folder `slotted-channel-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-18 06:07 by the ARC auto worker.

## Show it

Push `cad/slotted-channel-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/slotted-channel-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 270 × 90 × 108 mm (W × D × H) · mass 6210 g · Steel (assumed)
- Source of the numbers: drawing — No title block on the drawing; mass = 791.0 cm3 modelled volume x 7.85 g/cm3 mild steel

## Revision history

- 2026-09-18 06:07 — request #50: built from the attached reference image (slotted-channel-bracket-1.jpg); pushed model saved as `cad/slotted-channel-bracket.dsl`; drawing dimensions 270 × 90 × 108 mm (W × D × H) · mass 6210 g · Steel (assumed).
- 2026-09-18 — **independently validated against the drawing.** Both views measured at
  0.600 mm/px (plan width 150 px = 90.0; front height 180 px = 108.0) and every callout
  reproduced by the model:
  - Length chain off the R22.5 end centre: 22.5 + 72.0 + 40.5 + 135.0 = **270** — so the pivot
    boss centre is x 94.5 (measured 94.8) and the channel head is x 135…270 (measured 135.0).
  - Channel walls 18 each side, cavity 99 wide: measured x 135.6 / 153.6 / 253.2 / 271.2.
  - Heights off the base: plate top **18** (row 311), boss top **63** (row 236), cavity top
    **90** (row 191), overall **108** (row 161) — all exact.
  - Slot 72 × 18 in the top wall: measured x 166.8…239.4 (72.6 long), y ±9.0.
  - Side bore Ø18 through the right wall — the two horizontal lines inside that wall sit at
    z **18.0** and **36.0**, so its centre is z 27, which is what the model uses.
  - Both base holes are concentric with the R22.5 corner arcs at (22.5, ±22.5); measured
    (22.2, ±22.8).
  - Gate for a rebuild: `--expect=270x90x108 --expect-holes=R9x6,R22.5x3` (the six R9 are four
    Ø18 bores plus the slot's two end arcs; the three R22.5 are two plate corners and the boss
    nose). Both pass; volume 791,036.8 mm³.

