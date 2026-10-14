# twin flange bush housing

Folder `twin-flange-bush-housing` · 2D → 3D build from an uploaded drawing / image · created 2026-09-23 06:26 by the ARC auto worker.

## Show it

Push `cad/twin-flange-bush-housing.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/twin-flange-bush-housing-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 200 × 100 × 100 mm (W × D × H) · mass 2449 g · Steel (assumed)
- Source of the numbers: drawing callouts; mass = 312022 mm3 x 7.85 g/cm3

## Revision history

- 2026-09-23 06:26 — request #78: built from the attached reference image (twin-flange-bush-housing-1.jpg); pushed model saved as `cad/twin-flange-bush-housing.dsl`; drawing dimensions 200 × 100 × 100 mm (W × D × H) · mass 2449 g · Steel (assumed).

## 2026-09-23 — the inside was inverted

The first build put TWO dia90 grooves at z 20-35 and 65-80 and left dia80 everywhere else.
The section says the opposite. Reading it band by band from the bottom of the hub upward:

| band | z        | height | bore |
|------|----------|--------|------|
| 1    | 10 - 25  | 15     | dia90 relief |
| 2    | 25 - 35  | 10     | dia80 land   |
| 3    | 35 - 65  | 30     | dia90 relief |
| 4    | 65 - 75  | 10     | dia80 land   |
| 5    | 75 - 90  | 15     | dia90 relief |

15 + 10 + 30 + 10 + 15 = 80 = 100 - 10 - 10, the clear height between the flange plates,
so the five bands are forced - there is no room for another reading. The WIDE bands are the
dia90 reliefs: measured inner edges are 89.92 mm on bands 1/3/5 and 80.11 mm on bands 2/4,
and the step lines sit at y = 543/515/497/442/424/396 px, i.e. z = 10/25/35/65/75/90 exactly.

Two independent confirmations that dia90 is a relief and not the through bore:
- the top view draws dia90 **dashed** - it is hidden, because what you see through the
  plate is the dia80 bore;
- in section, the flange plates themselves show dia80 (the hatch gap measures 80.1 mm),
  so the plates are the land and the dia90 only exists between them.

After the fix the face census reads r=45x3 (three reliefs) and r=40x4 (the bore split by
them into plate / land / land / plate), volume 271967 mm3 against 271966 predicted from
the extra 3 x pi x (45^2-40^2) x band height, mesh watertight (0 boundary edges), and the
y=0 section slice lands on the drawing's own section lines at 0.07 px mean.
