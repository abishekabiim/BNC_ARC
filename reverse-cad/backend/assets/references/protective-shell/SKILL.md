# Protective Shell

Folder `protective-shell` · 2D → 3D build from an uploaded drawing / image · created 2026-10-06 11:50 by the ARC auto worker.

## Show it

Push `cad/protective-shell.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/protective-shell-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 190 × 190 × 31.5 mm (W × D × H) · NA (sheet 1.5 mm)
- Source of the numbers: drawing title block — h = flange underside to dome top (31.5); the 5 R3.5 beads bulge 2 mm below the flange so the bbox reads 33.5. No mass given on drawing; volume 43209 mm3.

## Revision history

- 2026-10-06 11:50 — request #125: built from the attached reference image (protective-shell-1.jpg); pushed model saved as `cad/protective-shell.dsl`; drawing dimensions 190 × 190 × 31.5 mm (W × D × H) · NA (sheet 1.5 mm).
- 2026-10-06 — user: bead position changed. The 5 R3.5 beads were pressed DOWN (groove on top, bulge under the flange)
  and stopped at the flange. The drawing's isometric shows raised ribs on the dome side, running from the flange's
  outer edge over the R10 bend; the top view puts each tip at about r 72-74, at the outer end of the slot in line with it
  (beads at 0/72/144/216/288 deg all line up with slots). Now: R3.5 rib raised 2 above the flange (axis on the sheet
  underside), straight along the flange, torus segment over the bend, rounded tip at r 72.5; R2 groove underneath keeps
  the 1.5 sheet. Holes (36 deg + 72 deg pattern) and slots unchanged. R1 side rounds of the bead not modelled.
- 2026-10-07 04:32 — request #127: built from the attached reference image (protective-shell-2.jpg); pushed model saved as `cad/protective-shell.dsl`; drawing dimensions 190 × 190 × 31.5 mm (W × D × H).
- 2026-10-07 — user: "down is closed, in the reference nothing is closed". The underside showed a flat disc: the base was
  built from tangent/coplanar pieces (a fillet ring `filA` flush with the cone, an undercut `undC` flush with the cavity),
  and OCCT left their faces INSIDE the bowl - a disc at z 3.37-4.43 across the whole opening and another at z 27-28
  under the top. Volume and bbox were unaffected, so no size check saw it. The base is now two stacks of exact frusta
  (outer and inner surface: flange, R10 bend in 12 slices, 45 deg cone, R10 bend, flat top), each with a solid core so
  every union overlaps by volume. Verified with vertical probe lines at 63 radii: exactly two surfaces everywhere (the
  1.5 sheet), max 0.055 mm from the exact section. Beads, slots and holes unchanged.
  LESSON: probe a shelled part with rays through the cavity - internal faces do not change volume or bbox.
