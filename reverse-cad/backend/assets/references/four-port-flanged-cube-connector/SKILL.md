# four port flanged cube connector

Folder `four-port-flanged-cube-connector` · 2D → 3D build from an uploaded drawing / image · created 2026-10-05 05:52 by the ARC auto worker.

## Show it

Push `cad/four-port-flanged-cube-connector.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/four-port-flanged-cube-connector-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 56 × 56 × 47 mm (W × D × H) · mass 102 g · Aluminium (assumed)
- Source of the numbers: drawing (scaled at 1:1 from A4 sheet; labels illegible) — Low-resolution 198x280 px sheet; dimensions measured at 1.06 mm/px. Mass = 37763 mm3 x 2.70 g/cm3 (aluminium assumed).

## Revision history

- 2026-10-05 05:52 — request #110: built from the attached reference image (four-port-flanged-cube-connector-1.jpg); pushed model saved as `cad/four-port-flanged-cube-connector.dsl`; drawing dimensions 56 × 56 × 47 mm (W × D × H) · mass 102 g · Aluminium (assumed).
- 2026-10-05 — request #111 ("anayse clearly and create a last model"): re-analysed the same drawing pixel by pixel. The sheet is FIRST-ANGLE (plan below the front view, left view on the right). Rev 1 had a bug: it put round flanges on the front and left and square flanges on the right and back. The correct layout is round flanges FRONT and BACK and square flanges LEFT and RIGHT; the plan shows two identical side plates. Also fixed: body □28 with a □24 open-top cavity (wall 2, floor at the base top); the port axis is at z = 28 (rev 1 put it at mid-body, 26.75); each square flange (28 × 6, R2 corners, 4 × Ø3 holes on a 16 mm square) stands off on a Ø15 × 4 neck; round flanges are Ø22 × 5 on a Ø15 × 2 neck with 8 × Ø2 holes on PCD 18 (the isometric shows about 8); the Ø12 cross bore runs through all four ports; added R2 fillets at the body-base junction. build-cli: 56 × 55.98 × 47 mm, holes R3×4 / R1.5×8 / R1×16 found, one coloured part, volume 33743 mm³ (≈ 91 g in aluminium). Callouts still not explained: the `Ø25`/`5.00` pair below the section view, which may be an underside recess that is not modelled.
