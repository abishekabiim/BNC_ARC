# Casing 0702-03-01-01-01-001

Folder `casing-0702-03-01-01-01-001` · 2D → 3D build from an uploaded drawing / image · created 2026-11-12 08:37 by the ARC auto worker.

## Show it

Push `cad/casing-0702-03-01-01-01-001.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
`target.json` so the app's Dimensions check can verify it.
When `report.json` is here (every callout of the drawing against this model), send its content as `report`
in the body of the push, so the app's Report button shows the table for this model.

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

- **Every callout, read at full scan resolution: `DIMENSIONS.md`** (frame, findings, uncertain items, how it was read).

- Prompt: (reference image only — model the attached image)
- Images: `image/casing-0702-03-01-01-01-001-1.jpg`, `image/casing-0702-03-01-01-01-001-2.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 575 × 420 × 420.34 mm (W × D × H) · Stainless steel MDN-59
- Source of the numbers: drawing title block

## Revision history

- 2026-11-12 08:37 — request #122: built from the attached 2 reference images (casing-0702-03-01-01-01-001-1.jpg, casing-0702-03-01-01-01-001-2.jpg); pushed model saved as `cad/casing-0702-03-01-01-01-001.dsl`; drawing dimensions 575 × ? × 454 mm (W × D × H) · Stainless steel MDN-59.
- 2026-11-12 14:08 IST — finished by hand after #122 was cancelled (the engine's own build hung). Kernel lessons kept in the DSL: (1) the turned body is `rotateZ(revolve(sk), 90)` before the lugs join - joining the 220° lug to the unturned body hangs OCCT; (2) the body's own `fillet(shellBody, RMIN, "break")` is left out - with it every later boolean ran for minutes; the single break is on the finished part; (3) the lug pad runs the full height `psk.rectangle(205, uY, ...)` so the R10 lug roots round (a pad starting at uRim-1 split those edges at Z 33). Check build: size and holes PASS; minimum-radius check FAILS (129 of 645 edges still sharp) - open in report.json. Full build ~3 min.
- 2026-11-12 11:06 — request #125: built from the attached 2 reference images (casing-0702-03-01-01-01-001-3.jpg, casing-0702-03-01-01-01-001-4.jpg); pushed model saved as `cad/casing-0702-03-01-01-01-001.dsl`; drawing dimensions 575 × ? × 454 mm (W × D × H) · Stainless steel MDN-59.
- 2026-11-12 18:58 IST — REBUILT by hand from DIMENSIONS.md (user: "measure deeply by each and every dimension"): the flange is eccentric (FC 20 off the axis toward 180°), only the two lugs stand out (u 12 → 23, Y = back face), a skirt R190 about FC / (R195) 5° runs over the dome, the body starts at a shoulder at u 40, the end ring carries four Ø342 tabs (40 wide, R25 blends) on an Ø314.4 base, the outer contour runs through all table-2 points (419.8) to the end face, flange-face holes on FC. Built 574.98 x 420.04 x 420.34; 83 rows: 69 ok, 8 unclear, 6 mismatch. Kernel: stop orphan node builds first (four hung ones had 4 cores busy); stage builds 56 s / 50 s / 87 s. The final R0.5 break is NOT in the script: fillet(casing, 0.5, "break") took 22 min and still left 218 edges sharp (242 without it) - fix the break in the kernel before adding it back.
