# Flanged hub

Folder `flanged-hub` · 2D → 3D build from an uploaded drawing / image · created 2026-09-17 11:40 by the ARC auto worker.

## Show it

Push `cad/flanged-hub.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/flanged-hub-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 142 × 142 × 100.7 mm (W × D × H)
- Source of the numbers: drawing — No title block: descriptive name; no material or mass on the drawing

## Revision history

- 2026-09-17 11:40 — request #47: built from the attached reference image (flanged-hub-1.jpg); pushed model saved as `cad/flanged-hub.dsl`; drawing dimensions 142 × 142 × 100.7 mm (W × D × H).
- 2026-09-17 — **validated, no change needed.** Measured off the sheet; no defect found.

| feature | drawing | measured / in the solid |
|---|---|---|
| overall height | 100.7 | 100.70 |
| flange | *(not dimensioned)* | **Ø141.95** (left 71.14, right 70.81) → `r=71` |
| hub body | *(not dimensioned)* | Ø85.76 → `r=43` |
| 70.0 | Ø70 | 69.8 → `r=35` |
| 64.0 | Ø64 | 63.99 → `r=32` |
| 50.8 / 30.8 / 50.0 | diameters | `r=25.4` / `r=15.4` (measured 30.8 exactly) / `r=25` |

  - The overall Ø142 is **not dimensioned**. Scale was taken from the dimensioned 100.7 height (0.3248 mm/px) and then cross-checked on two *horizontal* callouts — ±107.5 px → Ø69.8 against the 70.0, and ±47.5 px → Ø30.8 exactly. A vertically-derived scale confirmed by horizontal features is what makes the undimensioned diameter trustworthy.
  - Per the contaminated-row rule: the flange was read across rows y = 432…452, which agree on 141.95. The single row y = 428 reads 147.15 — a dimension line crosses it.
