# Shaft clamp bracket

Folder `shaft-clamp-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-17 11:11 by the ARC auto worker.

## Show it

Push `cad/shaft-clamp-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/shaft-clamp-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 28 × 14 × 27.97 mm (W × D × H)
- Source of the numbers: drawing dimensions — No title block, material or mass on the drawing; name is descriptive. H = 15 ring centre + 9.37 + 3.6 lug.

## Revision history

- 2026-09-17 11:11 — request #45: built from the attached reference image (shaft-clamp-bracket-1.jpg); pushed model saved as `cad/shaft-clamp-bracket.dsl`; drawing dimensions 28 × 14 × 27.97 mm (W × D × H).
- 2026-09-17 — **validated, no change needed.** Measured off the sheet; no defect found.

| feature | drawing | measured |
|---|---|---|
| ring OD / bore | Ø20 / Ø14 | ratio 1.429 vs 1.4286; both give 0.08457 mm/px |
| overall | — | 28.33 wide, 28.20 tall (model 28.00 × 27.97) |
| foot thickness | 3 | 3.00 |
| clamp slit | 1 | 1.01 |
| top lugs | 3 + 1 + 3 | 7.02 |
| foot width | 7.0 | 7.1 |

  - Scale was pinned on the Ø20/Ø14 pair, whose measured ratio (1.429) matches the callouts to 0.03% — a stronger anchor than either circle alone.
  - **One reading that looked like a defect but was not**: estimating the ring-centre row directly gave 15.77 mm above the feet against the model's 15 (= foot 3 + rib 12). The total height settles it — 28.20 measured, and 28.20 − 9.37 − 3.6 = **15.23**. Picking the widest row of a circle by eye is the least reliable of the three measurements; derive such a datum from a total instead.
