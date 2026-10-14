# stepped shaft fork end

Folder `stepped-shaft-fork-end` · 2D → 3D build from an uploaded drawing / image · created 2026-09-23 08:45 by the ARC auto worker.

## Show it

Push `cad/stepped-shaft-fork-end.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/stepped-shaft-fork-end-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 90 × 90 × 160 mm (W × D × H) · mass 3263 g · Steel
- Source of the numbers: drawing callouts; mass = built volume 415644 mm3 x 7.85 g/cm3

## Revision history

- 2026-09-23 08:45 — request #82: built from the attached reference image (stepped-shaft-fork-end-1.jpg); pushed model saved as `cad/stepped-shaft-fork-end.dsl`; drawing dimensions 90 × 90 × 160 mm (W × D × H) · mass 3263 g · Steel.

## 2026-09-23 — the shoulder R10 was a round-over, not a fillet

The first build did `flangeRound = fillet(cylinder(30, 45), 10)`, which rounds the dia90
body's top RIM over convexly. The elevation says the opposite: the body's top face at z=100
is FLAT with a SHARP outer rim, and each head flank rises out of it through a CONCAVE R10.
The round-over read as a dome between the legs.

Measured off the elevation (scale 1.925 px/mm, z=0 at y=390), the drawing's own outline at
the shoulder is x = 40.0 at z=100, 34.03 at z=102, 30.91 at z=106, 29.87 at z=110 — i.e.
exactly the arc (x-40)^2 + (z-110)^2 = 100, tangent to the z=100 face at x=40 and to the
x=30 flank at z=110. The rebuilt model tracks that arc to within 0.005 mm.

Built from primitives, since `fillet()` cannot make a concave blend here:
  bar  = box(10, WIDE, 10)  spanning x 30..40, z 100..110
  cut  = r=10 cylinder, axis along Y at (x=40, z=110)
  sliver = subtract(bar, cut), then intersect with a r=45 x 10-tall clip cylinder
The clip makes the fillet die out where the flank meets the dia90 rim, and the slot cut
afterwards removes it across the slot, leaving it only alongside each leg — which is right.

**Trap:** `box(w, d, h)` is centred in X and Y but its BASE sits on z=0. Translating by
`flangeTop + FILLET_R/2` put the bar at z 105..115 instead of 100..110, so the cutter ate
all but the top sliver of it. The build still succeeded, still passed `--expect`, and the
elevation overlay still looked nearly right — only sampling the silhouette against the
analytic arc showed the fillet was missing below z=105.

Verification: elevation overlay 0.69 px mean / 5.4 max; faces r=45x7, r=10x7, r=30x3,
r=15x2, r=20x1; watertight (0 boundary edges), one component; volume 419904 mm3 vs 419767
by independent integration.
