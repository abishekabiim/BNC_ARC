# three bolt arched cover plate

Folder `three-bolt-arched-cover-plate` · 2D → 3D build from an uploaded drawing / image · created 2026-09-22 11:22 by the ARC auto worker.

## Show it

Push `cad/three-bolt-arched-cover-plate.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/three-bolt-arched-cover-plate-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 180 × 30 × 128 mm (W × D × H) · mass 501 g · Aluminium 6061
- Source of the numbers: drawing (no title block); mass = built volume 185519 mm3 x 2.70 g/cm3

## The edge break, and why it is not a fillet() (2026-09-22)

The drawing's isometric shows softened perimeter edges. **No edge radius is dimensioned anywhere on
the sheet**, so R2 is FITTED from that isometric, not read - treat it as an assumption.

`fillet()` and `chamfer()` BOTH fail on this part, at every radius down to 0.5, and on the plain
lofted blank as well as the finished solid:

    Fillet r=2 failed at all fallback radii - returning unfilleted solid.
    Chamfer d=2 failed at all fallback distances - returning unchamfered solid.

Note what that failure looks like: the build SUCCEEDS, the size gate passes, and the volume is
unchanged. Only reading the volume catches it. The cause is the outline's tangent-continuous
transitions - the R15 bolt bosses meet the R20 corner arcs and the R55 arch tangentially, and OCCT
cannot start a fillet across a tangency.

So the round-over is built by CONSTRUCTION, offsetting the outline profile:

- the outline is arcs with fixed centres joined by tangent lines, so an inward offset of d keeps
  every centre and every angle and only changes the radii - convex arcs shrink by d, the concave
  R55 arch GROWS by d;
- profiles at inset R, R(1-cos60)=0.268R and 0 give a 3-step approximation of the quarter round;
- **three separate lofts, not one.** `loft()` SPLINES through its sections: one 6-section loft bowed
  the sides inward from 180 to 168.96 mm at mid-thickness and lost 34247 mm3. Splitting it into
  roundA (3 sections) + a 2-section RULED middle + roundB (3 sections) keeps the sides dead straight.

Volume check on the result: 185519 -> 184543 mm3, a loss of **976 mm3**. An R2 break on roughly
600 mm of perimeter over two faces should remove about 600 x 2 x (4 - pi) = 1030 mm3, so the
round-over is real and nothing else was cut away.

## Revision history

- 2026-09-22 11:22 — request #71: built from the attached reference image (three-bolt-arched-cover-plate-1.jpg); pushed model saved as `cad/three-bolt-arched-cover-plate.dsl`; drawing dimensions 180 × 30 × 128 mm (W × D × H) · mass 501 g · Aluminium 6061.
- 2026-09-22 (edge break) - perimeter edges rounded R2, fitted from the isometric since no edge
  radius is dimensioned. fillet() and chamfer() both fail here on the tangent arc transitions and
  silently return the unrounded solid, so it is built by offsetting the outline profile and lofting
  in three parts. 180 x 30 x 128 exact, one part, volume 185519 -> 184543 mm3 (-976).
