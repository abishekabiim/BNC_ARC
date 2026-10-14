# cross flange housing

Folder `cross-flange-housing` · 2D → 3D build from an uploaded drawing / image · created 2026-09-16 06:10 by the ARC auto worker.

## Show it

Push `cad/cross-flange-housing.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/cross-flange-housing-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 170 × 170 × 114 mm (W × D × H) · mass 3530 g · Grey cast iron
- Source of the numbers: drawing dimensions; mass computed from model volume (~490 cm3 at 7.2 g/cm3), title block not legible — 170x170 overall = 140 lug pitch + 2 x R15; 114 = 14 + 86 + 14

## Revision history

- 2026-09-16 06:10 — request #36: built from the attached reference image (cross-flange-housing-1.jpg); pushed model saved as `cad/cross-flange-housing.dsl`; drawing dimensions 170 × 170 × 114 mm (W × D × H) · mass 3530 g · Grey cast iron.
- 2026-09-16 (this session) — **corrected**: body diameter was O86, taken from the `86` callout which is the body HEIGHT (114 = 14 + 86 + 14, dimensioned vertically in the section). Measured off the drawing the body is O112.8 (top-view circle fit) / 116.2 (front-view edges); set to O114. Overall 170 x 170 x 114 unchanged, so no size check could have caught this.
- 2026-09-16 (this session) — **corrected**: removed the r1-r3/s1-s3 transition cone rings (sized r48->r43 for the old O86 body, so they sat inside the O114 body and pushed stray edges through the flange face). Port bolt holes shortened from 100 mm to the flange only — they had started at y=0 and drilled straight through the housing wall.
- 2026-09-16 (this session) — **corrected**: lug holes were cut through the full 114 height (z -2..116) though the lugs exist only in the two 14 mm flanges. The lug in line with the side port was therefore drilling a vertical slot through the O60 boss face at z=55. Now cut per flange: z -2..16 and z 98..116.
- 2026-09-16 (this session) — **corrected**: flange rebuilt as ONE closed 24-segment profile (hub arcs, R10 fillets, tangent arm sides, R15 cap arcs) instead of 7 unioned primitives, whose seams showed as overlapping outlines. The R10 fillet cylinders were also still positioned at (25, 46.73) for the old O86 hub; for O114 they belong at (25, 62.16), so they had stopped cutting entirely.
- 2026-09-16 (this session) — **corrected**: the R5 at both bore mouths was built as cone chamfers (`chTop`/`chBot`), a straight 45° cut. The drawing calls a fillet, so the bore is now a revolved profile carrying true tangent R5 arcs — tangent to the flange face at O80 and to the O70 bore at z = 5 / z = 109. Measured through the mouth: O74.28 / 71.42 / 70.25 at z = 1 / 2.5 / 4, against R5 theory of O74.00 / 71.34 / 70.20; the chamfer it replaced read O78 / 75 / 72 there.
  - `sketch("xz")` maps (u,v) to (x, offset, z) but declares its normal +Y, and X × Z = −Y — the local frame is **left-handed against its own plane normal**. A profile drawn counter-clockwise on paper therefore builds a REVERSED face, and `revolve()` sweeps the complement: the first attempt cut the flange away and left only the bore (79.96 × 79.98 × 114). Draw revolve profiles **clockwise on paper** for an "xz" sketch. No reference model had used `revolve` before this one.
- 2026-09-25 07:46 — request #94: built from the attached reference image (cross-flange-housing-2.jpg); pushed model saved as `cad/cross-flange-housing.dsl`; drawing dimensions 170 × 170 × 114 mm (W × D × H) · mass 4075 g · Grey cast iron.
