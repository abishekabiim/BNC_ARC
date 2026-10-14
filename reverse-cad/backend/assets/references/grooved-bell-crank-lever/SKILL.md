# grooved bell crank lever

Folder `grooved-bell-crank-lever` · 2D → 3D build from an uploaded drawing / image · created 2026-09-23 03:57 by the ARC auto worker.

## Show it

Push `cad/grooved-bell-crank-lever.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/grooved-bell-crank-lever-1.jpg`, `image/grooved-bell-crank-lever-2.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 250 × 60 × 51.98 mm (W × D × H) · mass 1400 g · Steel
- Source of the numbers: drawing + derived volume 178314 mm3 at 7.85 g/cm3

## Revision history

- 2026-09-23 03:57 — request #73: built from the attached 2 reference images (grooved-bell-crank-lever-1.jpg, grooved-bell-crank-lever-2.jpg); pushed model saved as `cad/grooved-bell-crank-lever.dsl`; drawing dimensions 250 × 60 × 51.98 mm (W × D × H) · mass 1400 g · Steel.
- 2026-09-23 (centre rib) - each arm had ONE 10-wide groove on the centreline. The top view shows
  FOUR lines across the arm, not three: three equal 10-wide bands = channel / RIB / channel, which is
  what the two 10 callouts dimension. The single groove was cut exactly where the rib belongs -
  inverted. Now two grooves at y +/-5..15 with a 10-wide rib between them. Volume 178314 -> 171543 mm3.
  NOTE: the fourth line only appears at an ink threshold of 185; at 150 the drawing reads as three
  lines and the rib is invisible.
- 2026-09-23 (rib notch) - the centre rib ran the full arm length. In the top view the two OUTER
  bands reach col 129 (x = -113.9) but the rib only starts at col 173 (x = -95.1), which is the eye
  boss edge: an 18.8 mm stretch where the two channels merge into one pocket. Added a notch over
  that span on both arms, interpolating the groove profile at x=95.1 so it follows the taper
  (z -6.816 to 7.313 there). Volume 171543 -> 170065 mm3, i.e. -1478, against 18.8 x 10 x ~8 = ~1500
  predicted for the notch.
- 2026-09-23 (through-slot) - the middle band is a THROUGH SLOT, not a solid rib. The top view's
  four lines are 10 rail + 10 SLOT + 10 rail across the 30 arm; each arm is two rails joined only at
  the hub and the eye boss. Two earlier readings were wrong: one wide pocket on the centreline, then
  two side pockets with a solid rib between. Both left the middle closed. Side pockets and rib-end
  notches removed; one through-slot per arm cut at y -5..+5 over x 31..113, the groove profile
  stretched 45 mm in z each way so it clears the arm. Verified open by probe (0 faces in the slot
  band). Volume 170065 -> 139375 mm3.
- 2026-09-23 (slot end) - the through-slot ran to x=113 and split the eye boss. It stops at the
  boss inner face, x=+-95.1 - the same station the top view gives for where the middle band begins
  (col 173). The boss is now solid across its full 40 width and closes the slot, as the reference
  isometric shows. Volume 139375 -> 146053 mm3.

- 2026-09-23 (rail-to-boss junction) - the slot ended in a flat cut at x=+-95.1, tangent to the eye circle, so the two rails still shared a solid web either side of that tangent point. The reference isometric shows each rail meeting the boss on its own, with the slot ending on the boss's curved surface. Fixed by ORDER, not by a new dimension: the slot is now cut the full arm length (to x=+-113) and the eye boss is unioned back afterwards as a solid cylinder spanning the full 40 width, then the bore is cut last. Volume 146053 -> 143908 mm3 (-2145, the two webs; predicted 2 x 966 for the tangent-to-circle sliver plus the tangent overhang). Ray cast along the slot centreline y=0: empty out to x=95, material resumes at x=96 on the circle. Still one part, 250 x 60 x 51.98.
