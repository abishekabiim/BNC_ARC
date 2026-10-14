# cross boss lever arm

Folder `cross-boss-lever-arm` · 2D → 3D build from an uploaded drawing / image · created 2026-09-23 07:36 by the ARC auto worker.

## Show it

Push `cad/cross-boss-lever-arm.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/cross-boss-lever-arm-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 235 × 120 × 30 mm (W × D × H) · mass 2231 g · Steel
- Source of the numbers: drawing callouts; mass = built volume 284260 mm3 x 7.85 g/cm3 (material not stated on drawing)

## Revision history

- 2026-09-23 07:36 — request #81: built from the attached reference image (cross-boss-lever-arm-1.jpg); pushed model saved as `cad/cross-boss-lever-arm.dsl`; drawing dimensions 235 × 120 × 30 mm (W × D × H) · mass 2231 g · Steel.

## 2026-09-23 — the web window was built as a triangle; it is not one

The first build cut the window as `polygon([[apex,0],[x,-y],[x,y]])` minus an R70 cylinder,
giving a pointed triangle. The plan view shows a **rounded wedge with four sides**:

- a blunt VERTICAL left edge at x = -139.40 (measured dead vertical across y +-18);
- two flanks that are **tangent to the dia100 bore** (fitted perpendicular distance 50.35);
- the R70 arc as the right-hand cap, bulging left to x = -70 at y = 0;
- R5 at all four corners.

The arm's own flanks are **tangent to the dia120 rim** (fitted perpendicular distance 60.25),
so the web is a uniform **10 mm wall** around the window — that is the relationship that fixes
the window, since the sheet dimensions neither the window nor the arm taper. The first build
also had the arm flanks wrong: it ran them from the boss corner (-145, +-40), giving slope
0.142 against the drawing's 0.2073.

Two traps found here:

1. **The R70 callout does not point at the window.** Its arrow lands on a short arc at
   r = 70.2 that is the step where the 30-thick rim boss meets the 20-thick web. The window's
   cap happens to share that radius; three concentric curves live in that area (r = 70.2,
   59.9 = dia120, 49.9 = dia100) and they are easy to confuse.
2. **The window lies OUTSIDE r=70**, so the R5 corner blending the flank into the R70 cap has
   its centre at r = 70 + 5 = 75, not 70 - 5. Getting that sign wrong leaves a sharp spike
   where the flank crosses the circle; it still built, still passed the size gate, and only
   the overlay caught it (max error 15.6 px -> 4.0 px after the fix).

Web end: the slab stops at x = -160 + sqrt(15^2 - 10^2) = -148.82, which is exactly where the
dia30 boss cylinder reaches the web's z=5 and z=25 faces — that is the vertical line the plan
view draws at -148.9, and it makes the union with the boss seamless.

Verification: plan overlay model -> ink 0.57 px mean / 4.0 max; elevation 0.40 px mean / 2.2 max;
faces r=5x4 (the four window corners), r=70x1, r=60x4, r=50x1, r=15x1, r=7.5x1; mesh watertight
(0 boundary edges), one component; volume 216754 mm3 vs 216733 by independent integration.
