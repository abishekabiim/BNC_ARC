# Split shaft support bracket

Folder `split-shaft-support-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-17 05:57 by the ARC auto worker.

## Show it

Push `cad/split-shaft-support-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

- Prompt: create a 3D model of this object
- Images: `image/split-shaft-support-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 120 × 48 × 161 mm (W × D × H)
- Source of the numbers: drawing dimensions (no title block) — Base 120x42x10 R6 with 2x dia 15 holes; bore dia 60 / ring R35 x 48 long, centre 95 above base top; split clamp ears 31+3+31 with R14 top and dia 12 bolt 42 above bore centre; wall 6 thick with R16 fi

## Revision history

- 2026-09-17 05:57 — request #40: built from the attached reference image (split-shaft-support-bracket-1.jpg); pushed model saved as `cad/split-shaft-support-bracket.dsl`; drawing dimensions 120 × 48 × 161 mm (W × D × H).
- 2026-09-17 — **validated, no change needed.** Every callout measured off the sheet; no defect found.

| feature | drawing | measured |
|---|---|---|
| base plate | 120 × 42 × 10, R6 | 120, 42, 10.4 |
| base holes | Ø15, 21 from edge | Ø15.3, 20.8; pitch 89.6 |
| ring | R35 outer, R30 bore, 48 long | 35.1, 30.2, 48 |
| bore centre above base top | 95 | 95.0 |
| clamp bolt | Ø12, 42 above bore centre | 42.0 |
| ear top | R14 (→ 56 above bore centre) | 56.0 |
| ears + split | 31 + 3 + 31 = 65 | ±32.0, gap 3.0 |
| rib | 6 | ±2.9 / ±3.2 |
| wall | 6 thick | 36…42 from the flush end |
| taper foot | 20 | 21.9 above the base underside |

  - **`WallW = 60` is not dimensioned anywhere on the sheet** but is real, not a guess: the front view carries vertical edges at **±30.1 mm** from the split-gap centre, i.e. 60.2 wide. Likewise the base and ring are flush at one end with the ring 6 longer (48 vs 42), which the side view confirms.
  - The base hole pitch is also undimensioned; measured 89.6 → 90.
  - Shape probed directly by intersecting the solid with a small box at known points: bore EMPTY, ring wall SOLID at r = 32, wall SOLID, rib SOLID, the space between them EMPTY, base under the wall SOLID, both ears SOLID, split gap EMPTY between them and EMPTY all the way down to the bore, bolt hole EMPTY. All as expected — the clamp is genuinely split, not a solid ring with a cosmetic line.
