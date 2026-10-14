# fork eye bracket

> **This folder held TWO different parts.** It also carried a Ø75-eye / 100°-V link drawing,
> which is NOT this model — that part now lives in `../vee-notch-eye-link/`, and its drawing
> was removed from here (it survives there byte-identical) because the reference library is
> searched BY DRAWING: leaving it would have handed this bracket's DSL to anyone re-sending
> the link's drawing. Everything below describes the 84 × 36 × 30 slotted bracket from
> `image/fork-eye-bracket-2.jpg`, which request #56 built over the top of the link.
> Do not merge the two again.

Folder `fork-eye-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-12 09:46 by the ARC auto worker.

## Show it

Push `cad/fork-eye-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/fork-eye-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 80.0 × 50.0 × 133.83 mm (W × D × H) · mass 2520 g · Steel (assumed)
- Source of the numbers: drawing dimensions; no title block - mass = volume x 7.85 g/cm3

## Revision history

- 2026-09-12 09:46 — request #31: built from the attached reference image (fork-eye-bracket-1.jpg); pushed model saved as `cad/fork-eye-bracket.dsl`; drawing dimensions 75 × 50 × 133.01 mm (W × D × H) · mass 2520 g · Steel (assumed).
- 2026-09-16 (this session) — **corrected**: arm is 80 wide, not 70 - the '70' is a chain dimension from the left edge to the far flat (10+60+10). The fillet cut was inverted (it kept the R20 cylinder, giving convex ears); now a true concave blend seated 39.8deg on the boss, validated to 0.27 mm against the drawn silhouette. The V is 20 deep (the '20' callout) and a O12.5 relief hole runs from its root down into the bore. Dimensions were 75 × 50 × 133.01 mm, now 80.0 × 50.0 × 133.83 mm as the DSL actually builds.
- 2026-09-21 06:46 — request #56: built from the attached reference image (fork-eye-bracket-2.jpg); pushed model saved as `cad/fork-eye-bracket.dsl`; drawing dimensions 84 × 36 × 30 mm (W × D × H) · mass 82.8 g · Aluminium 6061.
