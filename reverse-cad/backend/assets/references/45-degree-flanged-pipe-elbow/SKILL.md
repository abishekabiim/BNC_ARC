# 45 degree flanged pipe elbow

Folder `45-degree-flanged-pipe-elbow` · 2D → 3D build from an uploaded drawing / image · created 2026-09-17 04:14 by the ARC auto worker.

## Show it

Push `cad/45-degree-flanged-pipe-elbow.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/45-degree-flanged-pipe-elbow-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 291.19 × 225 × 308.88 mm (W × D × H)
- Source of the numbers: drawing dimensions — No title block. Overall W/H derived from 225 flanges, R225 bend, 45 deg, 47 end straight; D = 225 flange. Mass and material not given on drawing.

## Revision history

- 2026-09-17 04:14 — request #38: built from the attached reference image (45-degree-flanged-pipe-elbow-1.jpg); pushed model saved as `cad/45-degree-flanged-pipe-elbow.dsl`; drawing dimensions 291.19 × 225 × 308.88 mm (W × D × H).
- 2026-09-17 (this session) — **corrected**: the Ø130 callout was modelled as a *seal groove* (`gOut`/`gIn` cut into the end-flange face). Two things were wrong. (1) The drawing shows material standing **proud** at Ø130, not a recess: scanning along the end-flange axis, the last material sits at **+5.25 mm for |r| ≤ 65** and at **−4.5 mm for |r| ≥ 70** — a ~10 mm step exactly at r = 65 = Ø130/2. The solid-black band in the section spans radius 44…65, i.e. Ø88 (the bore) out to Ø130, and ~11 mm along the axis: that boss in section. (2) The groove **never cut anything anyway** — it was subtracted from `lowFlange` and then filled straight back in by the `lowPipe` union (r = 68.5, z 0…47.5) three lines later. The delivered model had no Ø130 feature of any kind; the built solid carried no R62.5/R67.5 faces to show for it. Replaced with a Ø130 × 10 raised face. Verified by rotating the part so the end-flange axis lies on Z: the face is at z = −14 and the boss reaches z = −24, exactly 10 mm proud, and an R65 cylindrical face now exists.
  - The overall size is **unchanged** at 291.18 × 225.00 × 308.88 — the flange corners still set the bounds — so neither `--expect` nor `--expect-holes` could ever have caught this.
- 2026-09-17 — **verified** (no change): the bolt-hole pitch is not dimensioned anywhere on the sheet and was assumed to be 150. Measured off the plan view it is **149.2 mm** (flange edges 197.5 px = 225 mm → 1.1392 mm/px; hole centres 131 px apart), so 150 is right. Ø32 measures 31.9, Ø88 measures 88.3, top flange thickness 37.1 against its stated 37.

- 2026-09-17 — **corrected**: end-flange thickness 27 → **37**. Three independent measurements off the section agree the plate is ~38 mm along its axis, and the same method returns 37.7 on the top flange, which is dimensioned 37:
  1. per-radius scan: face at t = −6, and at t = −44 there is still material out to r = 102 (flange) while at t = −48 nothing beyond r = 74 (pipe only);
  2. longest-continuous-line search perpendicular to the axis: boundary lines at t = −6.5 and t ≈ −44.5;
  3. the pipe-wall fit (below) puts the bend tangent at t = −52, leaving no room for a 27 mm plate plus its R15 neck.
  `27` is the **flat rim** left between the face and the R10 back-edge round (37 − 10 = 27) — the `R10` leader sits immediately beside the `27` on the sheet, and the top flange is built the same way (37 total = 27 flat + 10 round). Confirmation from the solid: at 27 the model kept three bare R68.5 pipe faces (an exposed straight section the drawing does not show); at 37 the flange and its neck consume the whole straight run and those faces are gone. Overall size is unchanged at 291.18 × 225.00 × 308.88.

## Validated against the sheet (2026-09-17)

Scale fixed independently in each view; every figure below is measured, not assumed.

| feature | drawing | measured |
|---|---|---|
| flange square | 225 | 225.0 |
| top flange thickness | 37 | 37.7 |
| bore | Ø88 | 87.9 |
| bolt holes | Ø32 | 31.9 |
| bolt pitch | *(not dimensioned)* | 149.2 → 150 |
| bend radius | R225 | outer wall predicted 60.5 vs measured 59.25 at 68 mm back |
| bend tangent → end-flange face | 47 | 46 |
| raised face | Ø130 | step of ~10 mm exactly at r = 65 |
| end flange plate | 27 *(= flat rim)* | ~38 total |
