# Helical wire coil

Folder `helical-wire-coil` · 2D → 3D build from an uploaded drawing / image · created 2026-09-17 11:48 by the ARC auto worker.

## Show it

Push `cad/helical-wire-coil.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/helical-wire-coil-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 52.9 × 23 × 23 mm (W × D × H) · mass 10.8 g · Steel (assumed)
- Source of the numbers: drawing — Path length 50 (3 turns, pitch 16.67) and wire dia 3 from the drawing; coil centreline dia 20 measured off the drawing (not dimensioned). w = 50 path + tilted wire end faces. Mass = 1378 mm3 x 7.85 g/

## Revision history

- 2026-09-17 11:48 — request #48: built from the attached reference image (helical-wire-coil-1.jpg); pushed model saved as `cad/helical-wire-coil.dsl`; drawing dimensions 52.9 × 23 × 23 mm (W × D × H) · mass 10.8 g · Steel (assumed).
- 2026-09-17 — **validated, no change needed.**

| feature | drawing | measured |
|---|---|---|
| wire | Ø3 | `r=1.5` in the solid |
| path length | 50 | curve spans 443 px = 49.9 |
| coil centreline dia | *(not dimensioned)* | **Ø19.99** → modelled 20 |
| turns / pitch | 3 shown | 3, pitch 16.67 |

  - **The coil diameter is a contaminated-measurement trap.** Taking the path curve's full peak-to-trough gives 227 px → 25.56 mm, because the **"Path" leader line** crosses the curve and drags the trough down. Clean stations (peak y=169, trough y=346.5) give 177.5 px → 19.99. Scale from the `50` dimension line, 444 px.
  - **The 72 `r=1.5` cylinder faces are not a faceting defect.** The DSL's `sweep(profile, path)` takes two *planar* sketches, so a 3D helical path cannot be expressed — chorded segments are the only construction available. 24 segments per turn is 0.086 mm of chord sag on a Ø20 coil, and sphere joints blend the junctions. Do not "fix" this into a sweep; it will not build.
- 2026-09-17 — **a smooth helix is NOT constructible in this DSL. Three routes tried and measured; do not repeat them.**

| attempt | result |
|---|---|
| `sweep(profile, path)` | impossible — takes two **planar** sketches, a 3D helical path cannot be written |
| loft through **circular** yz sections | wire flattens to a ribbon: **353.5 mm³** vs 1378 expected — exactly sin(14.86°) of it, because the wire lies only 14.86° out of the yz plane so its true yz section is an ellipse **3 × 11.7**, not a Ø3 circle |
| loft through the **correct elliptical** sections | self-intersects (the ellipse is 11.7 long and rotates 30° between sections): **10.3 mm³** |
| chorded cylinders + sphere joints, 144 segments | correct (1384.7 mm³) but **26m55s** to build — the viewer rebuilds the DSL on load, so unusable |

  **Kept: chorded cylinders + sphere joints at 72 segments** (24/turn, 15° per joint), volume **1381.7 mm³** against π·1.5²·195 = 1378. The seam rings are visible and cannot be removed without one of the above.
  - Union chains scale badly: 72 segments build in ~1 min, 144 in ~27 — about 14× for 2× the segments.
  - **Check a swept/lofted solid by VOLUME, not bounding box.** The ribbon had an exactly correct 23 × 23 × 50 box. `build-cli.ts --volume` was added for this.
- 2026-09-18 — further attempts at a seamless coil, all measured:
  - **Elliptical loft at 72 sections/turn** (5° rotation between sections, vs the 30° that failed before): still self-intersects — **volume −948.2 mm³**, bbox 23.77 × 23.84, 1.29M triangles. The route is closed at any spacing.
  - **Balanced union tree instead of a linear chain**: 144 segments build in **6m25s** vs **26m55s** — a 4.2× speedup for identical geometry (1384.7 mm³). Worth using for any long union chain; a linear chain re-processes a growing solid at every step.
  - **The visible rings are topological EDGES, one pair per joint** (cylinder→sphere→cylinder), not shading breaks — the sphere meets each cylinder tangentially, so the surface really is G1 there. This means **more segments makes the rings *worse*, not better**: 144 segments would draw twice as many. Increasing the count only helps the silhouette, which was never the complaint.
  - Kept at 72 segments. A single-surface tube is the only thing that removes the rings, and it is not constructible here.
- 2026-09-18 — **SOLVED: built with a new `helix()` primitive — one swept surface, no edge rings.** The user's requirement was simply "no edges", and chording can never meet it. Added `helix(coilDia, pitch, turns, wireDia)` to the kernel and DSL: a helix is a straight LINE in the (u,v) parameter space of a cylinder, so `MakeEdge(line2d, cylindricalSurface)` gives an **exact** spine (not an approximation) and `MakePipe` sweeps a disc along it.
  - Result: `unknown 1` + `plane 2` — one surface and two end caps, against 144 edge rings before. **52.90 × 23.00 × 23.00**, volume **1378.5 mm³** against π·1.5²·195 = 1378.5 exactly. The chorded build gave 22.83 and 1381.7.
  - Builds in seconds; the 144-segment chorded attempt took 6m25s (balanced tree) or 26m55s (linear chain).
- 2026-09-18 — **dimensions verified after the helix() rebuild; no correction needed.**

| feature | drawing | measured | model |
|---|---|---|---|
| wire | Ø3 | — | 3 |
| path length | 50 | 49.89 | 50 |
| coil centreline dia | *not dimensioned* | **19.97** | 20 |
| turns | 3 | 3 peaks + 3 troughs | 3 |

  - Clean extremes: troughs all at y = 347 (x = 269, 418, 565), peaks all at y = 169–170 (x = 343, 493, 641). Scale 0.11261 mm/px from the `50` dimension line (444 px).
  - **Three separate things intrude on this drawing** and each corrupts a naive measurement: the **"Path" leader** (a sloped line at x = 550…630 falling to y = 394), the **isometric thumbnail's top edge** (x ≈ 350, y = 419), and the leader's crossing of the curve itself. Measuring the trough without excluding them gives 25.90 or 21.73 instead of 19.97. Bound the search to y = 150…348.
  - The built solid confirms the numbers independently: **23.00** = coil 20 + wire 3; **52.90** in X = 50 + 2·1.5·sin(75.14°), the end discs being square to the helix tangent; volume **1378.5 mm³** = π·1.5²·195.
