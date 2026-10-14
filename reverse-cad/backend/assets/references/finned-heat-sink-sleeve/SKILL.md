# Finned heat sink sleeve

Folder `finned-heat-sink-sleeve` · 2D → 3D build from an uploaded drawing / image · created 2026-09-17 06:14 by the ARC auto worker.

## Show it

Push `cad/finned-heat-sink-sleeve.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

- Prompt: create a 3D model of this object
- Images: `image/finned-heat-sink-sleeve-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 150 × 159.85 × 159.85 mm (W × D × H)
- Source of the numbers: drawing — Revolved half-section. Length 150 from drawing; diameter 159.85 derived from assumed fin peak radius 80 (not called out). No title block: material and mass not given.

## Revision history

- 2026-09-17 06:14 — request #41: built from the attached reference image (finned-heat-sink-sleeve-1.jpg); pushed model saved as `cad/finned-heat-sink-sleeve.dsl`; drawing dimensions 150 × 159.85 × 159.85 mm (W × D × H).
- 2026-09-17 — **corrected**: fin peak radius 80 → **81** (overall Ø159.85 → Ø161.83). The sheet never dimensions the outer diameter, so this had been assumed. It is derivable: the fin tips all lie on the called-out **R42.8** arc, and a least-squares fit of that arc to the six measurable fin tips gives centre radius **38.25**, axial centre **87.55** and peak **81.05**, at an rms of **0.069 mm** — so peak 81 (Ø162), not 80 (Ø160). The model's own `ZC = (FS+FE)/2 = 87.5` matches the fitted 87.55, confirming the fit. Built max radius is now 80.92 against a measured 81.04 (was 79.88, off by 1.16).
  - The measurement carries no edge bias worth correcting: the fin **root** radius reads **51.27** where the model derives **51.3** from three called-out numbers (36.3 + 30 − 15), so the fitted tip radius can be taken at face value.

## Validated against the sheet (2026-09-17)

Scale fixed by the 150 overall length (x 63…733 px → 0.2239 mm/px), axis at y = 447. Two independent features land exactly on that scale: the fin block start `FS` reads z = 55.07 (model 55) and `FE` reads z = 120.00 (model 120).

| feature | drawing | measured |
|---|---|---|
| front bore | — (undimensioned) | r = 15.00 exactly |
| rear bore | — (undimensioned) | r = 30.00 exactly, step at z = 50 |
| flange OD / groove | — | 34.93 / 25.07 (model 35 / 25) |
| fin root | derived 51.3 | 51.27 |
| fin count | — | **8** (z = 60.0, 67.6, 75.0, 82.4, 90.0, 97.4, 105.0, 112.4) |
| fin thickness / pitch | 2.5 / 7.5 | 2.7 / 7.4–7.6 |
| body OD | 36.3 above bore | 66.27 (model 66.3) |
| end step | 15 | r = 45.0 for z > 130 |

  - **Counting fins needs care**: the outer fins are shorter because they follow the R42.8 arc, so a scan taken high up finds only 6. Counting the gaps in the fin-root surface instead gives the true 8.
  - The `r = 66.3` line that continues past z = 130 is the extension line of the `36.3` dimension, not material — the section there runs r = 30…45.
- 2026-09-17 — **profile validated against the built mesh** (no further change). `--expect`/`--expect-holes` are blind to a revolved silhouette, and `intersect` fails on this shape, so the check was made with the new `profile-cli.ts`, which bins the built mesh's own vertices by axial position and reports max/min radius per bin:

| x (mm) | built rMax | drawing |
|---|---|---|
| 0–10 | 35.00 | 35 (flange OD) |
| 15 | 25.15 | 25.4 (R10 fillet) |
| 25 | 56.30 | 56.3 (= 35 + 21.3) |
| 30 / 35 / 40 | 59.63 / 62.97 / 66.30 | 59.55 / 62.93 / 66.30 (146° chamfer) |
| 55–120 | 51.30 root, 80.93 peak | fin root 51.3, tip arc R42.8 |
| 120–130 | 66.30 | 66.3 |
| 150 | 45.00 | 45 |

  The radial hole shows in the same pass as rMin → 0 across **x = 80…95** exactly, i.e. Ø15 centred on 87.5 — matching the two hole walls measured on the sheet at z = 80.0 and 95.0. The drawing also shows the fins are **not** drilled (fin tips still read 80.8 directly over the hole), which is what the model builds: the tool is only `RR` = 51.3 long.
  - **`180` is not an unexplained callout**: it is an *aligned* dimension along the 146° chamfer face, and that face measures **17.89 mm** on the sheet — it reads "18.0" with the decimal point lost at this render resolution. The model builds 17.88. Nothing to add for it.
  - The drawing's isometric is a **quarter-cut illustration**, which is why it does not resemble a render of the whole part.
- 2026-09-17 — **corrected: the part is a HALF, not a full revolve.** It was built as a 360° revolve; the drawing's isometric shows only 180° of material. The evidence, at 9× magnification: **one** flat face through the axis (not two at 90°, which a quarter-cut would give), the bore appearing on it as a **half-round channel** down its middle, the annular notch meeting that face as **two lobes** — top and bottom of the same diameter — and the fins arcing over the top from one cut edge to the other. Now `revolve(sk, 180)`. Overall 150 × 161.85 × **80.93** (was 150 × 161.83 × 161.81).
  - Two things were needed to make it build. Both hole tools point along −X, which after a plain `revolve(sk, 180)` lands **exactly on the cut plane** — the tangential subtracts emptied the entire model (`ROOT IS EMPTY`). `rotateZ(body, 90)` puts the retained half at 90°…270° so the holes sit in its middle. And the old `translate(body, 0, 0, PK)` existed only to lift the full part onto z = 0; the half already rests its flat face there, so it was dropped.
  - The cross-section is unchanged, confirmed by re-running the profile: 35.00 / 25.15 / 56.30 / 59.63 / 62.97 / 66.30 / fins 51.30–80.93 / 66.30 / 45.00, with the radial hole still reading rMin → 0 across x = 80…95. Face set is identical to the full version plus two planes — the cut faces.
- 2026-09-17 — **enhanced (render quality, kernel-wide)**: curved surfaces on this part came out visibly polygonal. The cause was `ANG_DEFLECTION = 0.4` rad (23°) in the mesher. For a **revolved or swept** surface OCCT drives the sweep step from the angular deflection, not the linear one, so every revolve got ~16 segments per turn no matter how fine the 0.08 mm linear tolerance was. Measured directly: this part goes 6278 → 7446 → 12966 triangles at ANG = 0.4 → 0.2 → 0.1. Then taken to **0.1** (5.7°, ~63 per turn): a section plane through a revolved body traces the tessellation exactly, so every facet lands on the **cut boundary** — that is what made the quarter-cut edges look stair-stepped.
  - Cost measured across the reference set: +15% (45° elbow) to +78% (cross-flange housing) triangles, and at 0.1 this part goes 6278 → 18562, worst case 38k on the 45° elbow — and it also made several models measure *closer* to their targets, e.g. bearing-base-plate 89.96 → 90.00, wall-hook 21.97 → 22.00, bell-crank-lever 96.17 → 96.21. All 24 reference models still pass their dimension gate; CAD suite 232/232.
- 2026-09-17 — **corrected again: 180° → 270°.** A 180° half is inherently squat (150 × 162 × **81**) and did not read like the isometric, which shows a *cylinder with a quarter wedge taken out* — full 150 × 162 × 162 proportions. Now `revolve(sk, 270)`, sweeping 0…270° so the missing wedge sits at 270…360° and both hole tools (which point along −X, i.e. 180°) fall well inside the material — no `rotateZ` needed and no tangential booleans. The `translate(0, 0, PK)` is back, since a 270° part again spans ±81 radially and needs lifting onto z = 0.
  - The cross-section is unchanged and re-verified: 35.00 / 25.19 / 56.30 / 59.63 / 62.97 / 66.30 / fins 51.30–80.93 / 66.30 / 45.00, radial hole still open across x = 80…95. Face set identical to the full revolve plus two planes for the cut faces.
  - **The fin-tip arc was re-derived with a FREE 3-parameter circle fit** (not assuming R42.8 was that arc): it returns radius **42.967** against the sheet's **R42.8**, centre (38.07, 87.54), peak **81.04** → Ø162.08, rms 0.069 mm. So the crown and the outer diameter are confirmed independently of the callout — the proportion error was never in the profile, only in how much of the revolution was kept.
- 2026-09-17 — **cut construction, for the record**: the quarter is taken by `revolve(sk, 270)`, *not* by subtracting a wedge box from a full revolve. Both box attempts produced corrupt booleans the guard rejected — the tool's face lands on the revolve seam (and rotating the tool 45° only moved the problem). The partial revolve's start and end faces are exact planes meeting on the axis, which is the clean cut.
