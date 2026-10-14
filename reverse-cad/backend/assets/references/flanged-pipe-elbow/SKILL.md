# flanged pipe elbow

Folder `flanged-pipe-elbow` · 2D → 3D build from an uploaded drawing / image · created 2026-09-16 07:42 by the ARC auto worker.

## Show it

Push `cad/flanged-pipe-elbow.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/flanged-pipe-elbow-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 132 × 78 × 97 mm (W × D × H) · mass 414 g · Cast aluminium (assumed)
- Source of the numbers: drawing — No title block or material on the sheet; mass = computed volume 153.2 cm3 x 2.70 g/cm3

## Revision history

- 2026-09-16 07:42 — request #37: built from the attached reference image (flanged-pipe-elbow-1.jpg); pushed model saved as `cad/flanged-pipe-elbow.dsl`; drawing dimensions 132 × 78 × 97 mm (W × D × H) · mass 414 g · Cast aluminium (assumed).
- 2026-09-16 (this session) — **corrected**: where the pipe meets the oval flange the model built a 45° cone (`flare = cylinder(FR, PR+FR, PR)`); the drawing's section shows a concave R2.5 **fillet**. Replaced with a revolved fillet ring. Measured off the drawing at z = 11.41 / 11.81 / 12.22 the outer half-width is 21.49 / 20.68 / 20.5 mm — R2.5 predicts 21.14 / 20.67 / 20.36, the cone predicts 22.10 / 21.60 / 21.30. The rebuilt ring measures Ø42.29 / 41.29 / 40.69 / 40.10 at z = 11.4 / 11.8 / 12.2 / 13.0 against R2.5 theory of Ø42.28 / 41.34 / 40.72 / 40.10.
  - `sketch("xz")` maps (u,v) to (x, offset, z) but declares its normal +Y, and X × Z = −Y — the frame is left-handed against its own normal, so revolve profiles must be drawn **clockwise on paper** or `revolve()` sweeps the complement. See the cross-flange-housing notes.

## Unresolved callout

**Ø52.0** on the oval-flange view cannot be accounted for and is NOT in the model. Measured against a scale fixed independently by the Ø58 bolt spacing (0.4055 mm/px, confirmed in both views), the only circles concentric with the bore are Ø25.3, Ø39.4 and Ø69.2 — i.e. Ø26, Ø40, Ø70. A radial sweep of the whole band r = 52..92 px finds **no** circle, dashed or faint, at Ø52 (r ≈ 64.7 px); its leader arrow tips out at r = 27.0 mm (Ø54) pointing into blank material between the Ø40 and Ø70 circles. It is not the lobe/central-circle blend either: the outline there is a straight tangent (bias-corrected residuals ±0.2 mm) and not the concave R26 arc a Ø52 blend would give (off by ~1 mm at 22–34°). It is not the junction fillet, which measures R2.5–3, not R6. Ask before modelling anything for it.
- 2026-09-17 (this session) — **corrected**: the R35 bend was 12 overlapping cylinder chords (`o0`…`o11`, plus `c0`…`c11` for the bore), which left a visible ridge at every joint — the render was a concertina. Rebuilt as a single 90° `revolve`. The built solid shows it: cylindrical faces went **R20×43 → R20×5** and **R13×45 → R13×1**, triangles 16449 → 3895. The drawing's bend is a plain R35 arc; nothing about it was ever faceted. DSL 213 → 110 lines.
  - `sketch("xy")` is right-handed against its +Z normal, so revolve profiles there are drawn counter-clockwise (unlike `"xz"`). `rotateY(+90)` was needed, not −90: the raw revolve lands in the second XZ quadrant.
  - Three further things had to change for the smooth bend to build, each verified rather than assumed:
    1. `fillet(inletStub, FR)` could not fuse with the bend torus — `union()` returned **only the torus**, dropping the flange entirely. Replaced with an exact revolved R2.5 ring, the same construction this part already uses at the oval flange. Measured through it: Ø44.98 / 41.72 / 40.52 at x = 8.05 / 8.75 / 9.5 against R2.5 theory of Ø45.00 / 41.43 / 40.42 (a 45° cone would read Ø43.50 at the middle station).
    2. The oval-flange bolt holes, cut last, **silently cut nothing** once the bend was a torus — the build reported `R6 found 0` with no error. Reordering the two cuts made the build "succeed" while still producing zero holes. They are now cut into the flange while it is still a plain lofted plate; `R6×2` confirmed present.
    3. The bore is now cut in three passes instead of fusing three tools first; the two legs never touch each other, so that union was only ever building a disjoint compound.
- 2026-09-17 — **enhanced**: the two legs ran 3 mm *into* the bend (`OVER`), so the straight cylinder crossed the torus almost tangentially and left a seam edge at each end. They now butt exactly on the bend's tangent planes (x = 53, z = 23). The solid shows the difference: **R20 cylindrical faces 5 → 2**, one per leg, with the torus meeting each on a shared circle. Bend profile unchanged — the silhouette still matches a true R35 torus (x_max 107 / 98 / 79 at z = 35 / 55 / 72 against theory 106.67 / 97.73 / 77.98).
- 2026-09-17 — **validated** the bend is genuinely toroidal, not an approximation: `--faces` reports 4 non-analytic (toroidal) faces — bend outer, bend bore, and the two R2.5 fillet rings — alongside `r=20x2, r=13x1, r=39x1, r=35x2, r=15x2, r=5x4, r=6x2`, exactly the cylinder set the drawing calls for.

## Ø52.0 — orphan callout, deliberately not modelled

Every candidate has now been measured and excluded, so nothing was invented for it:

| candidate | test | result |
|---|---|---|
| a concentric circle | radial sweep of the whole band r = 52…92 px at every threshold | only Ø25.3, Ø39.4, Ø69.2 → Ø26, Ø40, Ø70. Nothing at Ø52 |
| lobe→central-circle blend | outline extraction vs straight-tangent and concave-R26 models | straight tangent fits ±0.2 mm; R26 is off ~1 mm at 22–34° |
| the pipe/flange fillet | section profile at the junction | R2.5–3, not the R6 that Ø52 needs |
| a raised face above the flange | front-view scan for z > 11 | only the R2.5 fillet |
| a raised face below the flange | front-view scan for z < 0 | nothing but the bolt-hole centrelines at ±29; the bottom face is flat across its full width |

Its leader arrow tips out at r = 27.0 mm (Ø54) pointing into blank material between the Ø40 and Ø70 circles. Ask before modelling anything for it.
