# Tripod spider bracket

Folder `tripod-spider-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-18 04:44 by the ARC auto worker.

## Show it

Push `cad/tripod-spider-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/tripod-spider-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 228.75 × 249.12 × 369.25 mm (W × D × H) · mass 2130 g · Aluminium 6061
- Source of the numbers: drawing (material not stated; mass = modelled volume x 2.70 g/cm3)

## Revision history

- 2026-09-18 04:44 — request #49: built from the attached reference image (tripod-spider-bracket-1.jpg); pushed model saved as `cad/tripod-spider-bracket.dsl`; drawing dimensions 228.75 × 249.12 × 369.25 mm (W × D × H) · mass 2130 g · Aluminium 6061.
- 2026-09-18 — **corrected: made a SINGLE part.** The drawing is one casting, but the model listed four — column, flange, armUpper, legLower. Cause: each sub-shape had its own `color(...)` call, and **every `color()` declares a coloured part**, even though the final expression unioned them all. Removed the four intermediate colours and coloured only the finished union.
  - Geometry is bit-identical either way: 228.75 × 249.12 × 369.25 exact, volume 764,870.2 mm³, same faces (`r=15x12, r=7.5x3, r=6.3x3, r=45x1, r=22.5x1`). Only the part list changed, 4 → 1.
  - **Rule: colour ONCE, on the finished shape.** Colouring intermediates is what splits a one-piece part into an assembly in the viewer.
- 2026-09-18 — **validated.** Overall height measures **368.6** against the modelled 369.25 (0.2%). Column outer 63 px → **44.8** (callout 45.0, `r=22.5`); column inner **35.0** exactly; flange **14.9** (callout 15, `r=45` = Ø90). The 3-fold symmetry is confirmed by face counts: exactly three `r=7.5` arm holes (Ø15) and three `r=6.3` leg holes.
  - Scale cross-checked on two callouts (45.0 and 35) before use, agreeing to 1% at ~0.711 mm/px.
  - Measurement note: the elevation's raw ink spans rows 60–630 and would read **407 mm** — dimension leader ticks sit above and below the part. Requiring ≥4 ink pixels per row to count as geometry gives the true 87–603.
- 2026-09-18 — **fixed: a slit through all six eyes.** Every eye — three arms (R15/Ø15) and three
  legs (R15/Ø30 with R6.3) — had a wedge you could see daylight through, running from the outer
  surface into the bore. Cause: each bar was built as `union(bar, eyeCircle)`, and a 30-wide bar
  whose eye is R15 on its own centreline has both flanks **tangent** to that circle. A boolean
  across a tangency leaves a zero-width sliver face. Nothing in the gates could see it: the model
  passed `--expect`, `--expect-holes` and the R-count with the slit in place.
  - Fix: each arm and leg is now **one closed profile** — `line`/`arc`/`line` with the R15 arc as
    the end — lofted between the two ±7.5 planes. No boolean, so no tangency.
  - The tell was in `--faces`: `r=15x12` for six eyes meant each was split in two. It now reads
    **`r=15x6`**, one unbroken cylinder per eye, and planes dropped 74 → 68 (the six slivers).
  - Volume 764,870.2 → **764,871.6 mm³** — the 1.4 mm³ the slivers were losing. Size and holes
    unchanged: 228.74 × 249.12 × 369.24, R7.5×3, R6.3×3.
  - **Watch the winding.** On an `xz` sketch the profile must be listed CLOCKWISE as it reads on
    paper; that plane is left-handed against its own +Y normal. Listed the other way it builds an
    inside-out solid with the right bounding box, which `union` then drops and `subtract` inverts
    (it returned the bore plug instead of the bored arm). `--volume` catches it — a negative
    number means reversed.
  - Front projection re-overlaid on the drawing afterwards: arm 45.00° and 30.4 wide, footprint
    −21.4…+21.6 on the flange top, 23.7 and 120 both within 0.2 mm, leg edges fitting dx/dy
    −1.25 / −1.50 against the model's −1.261 / −1.499.
