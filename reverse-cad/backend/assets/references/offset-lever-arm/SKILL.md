# Offset lever arm

Folder `offset-lever-arm` · 2D → 3D build from an uploaded drawing / image · created 2026-09-18 06:28 by the ARC auto worker.

## Show it

Push `cad/offset-lever-arm.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/offset-lever-arm-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 118.3 × 50 × 50 mm (W × D × H) · mass 600 g · Steel
- Source of the numbers: drawing + computed volume 76383 mm3 x 7.85 g/cm3

## Revision history

- 2026-09-18 06:28 — request #51: built from the attached reference image (offset-lever-arm-1.jpg); pushed model saved as `cad/offset-lever-arm.dsl`; drawing dimensions 118.3 × 50 × 50 mm (W × D × H) · mass 600 g · Steel.
- 2026-09-18 — **corrected: arm thickness, end face, pin-hole axis and overall height.** The first
  build treated the arm as 15 mm thick *vertically* with a *vertical* end cut and a *vertical* pin
  hole. Measured against the section at 0.23697 mm/px (boss Ø50 = 211 px, boss height 35 = 148 px):
  - On the 30° slope the drawn arm measures **17.3 vertical** (Z 19.7…2.4 at X −59.4; 18.7…1.2 at
    −61.3; 17.5…0.2 at −63.2) = 15 / cos 30°. The **15.0 is a PERPENDICULAR thickness**, which is
    also why the drawing gives it twice — once on the horizontal flat, once on the slope.
  - Because the flanks are parallel offsets, the two bend vertices do NOT coincide: the top bends at
    X −50 (the "25" off the boss) and the bottom at X **−46** (measured; computed −45.98). That
    4 mm stagger is the step the drawing marks near the "5".
  - The end face is **normal to the arm axis**, not vertical: scanning columns, the section's span
    grows 2.26 mm per mm of X near the end, and a perpendicular face predicts 2.31. Top corner
    (−93.30, 0), bottom corner (−85.80, **−12.99**).
  - So the part is **47.99 tall, not 50** — raw section rows give 47.63. Overall length 118.30 is
    unchanged (the top corner is the leftmost point either way).
  - The Ø10 pin hole is **normal to the arm's faces** (its section walls run at 60°, perpendicular to
    the 30° axis — a vertical hole would draw vertical walls), centred on the mid-thickness 10 from
    the end face along the axis, at (−80.891, −1.495). Built as `rotateY(pin, bendAngle)`.
  - Rebuilt: 118.30 × 49.98 × 47.99, R12.5×1 + R5×1, volume 77,388.2 mm³ (was 76,383.4), mass 608 g.
- 2026-09-18 — **corrected again: the arm's top face carries a notch.** The "10" and "5" callouts are
  a NOTCH across the top of the sloping arm, not the hole position and not a fillet — and it is what
  makes the drawing's isometric show a raised pad at the end. Tracing the section's top edge column by
  column against the pure 30 deg slope: it agrees to 0.2 mm from the end corner to X -76.2, then drops
  to a parallel face 5.65 mm lower (vertically) from X -75.5 to about -68.4, then returns to the slope
  by X -66.2. 5.65 x cos30 = **4.9 = 5 perpendicular**, the same normal-to-the-arm convention as the
  15.0 thickness.
  - The "10" dimension's own extension lines land at d 20.2 and 30.4 from the end face (measured along
    the arm axis), which is the notch, 10 long, starting 20 from the end.
  - That leaves a 20 long end pad carrying the pin hole at its centre (hole centreline measured at
    d 9.7, walls at 4.5 and 14.0 -> dia 9.5), which is why the isometric reads as a separate block.
  - Volume 77,388.2 -> **76,138.2 mm3**, exactly the 10 x 5 x 25 notch. Mass 598 g. Size unchanged at
    118.30 x 49.98 x 47.99; R12.5x1 + R5x1 still pass.
- 2026-09-18 — **validated: all twelve callouts re-measured off the sheet.** Scale set by the boss
  (Oe50 = 211 px -> 0.23697 mm/px), origin at the boss axis (col 526.5) and its base (row 445).
  Oe25 bore 105 px = 24.88. Boss height rows 297..445 = 35.07. The four blue extension lines right of
  the boss sit at rows 297 / 339.5 / 403 / 445, giving 10.07 above the arm, 15.05 arm thickness and
  9.95 below it. The "25" extension lines fall at X -50.12 and -25.00 = 25.12, fixing the bend at
  X -50 and the boss edge at -25. Least-squares fits of the two flanks over their clean stretches:
  top 29.63 deg, bottom 29.92 deg below horizontal -> bend angle 150.4; top flank reaches z 0.37 at
  X -93.30 (model 0.00), so the slope is 49.8 long; bottom flank meets z=10 at X -46.27 (model
  -45.98). Notch 10.2 long x 4.89 deep perpendicular; hole walls at d 4.5/14.0 (dia 9.5) centred 9.25
  from the end face. Raw section extents 119.4 x 47.7 against the built 118.30 x 47.99.
- 2026-09-18 — **corrected: arm WIDTH 25 -> 45.** No view on the sheet dimensions the arm's width — the
  section is cut on the centreline and there is no plan view — so the first build guessed 25 and the arm
  came out a stick instead of the broad slab the isometric shows. Recovered it by fitting: render the
  model's silhouette over a pose sweep, normalise both silhouettes to the same box and take IoU against
  the drawing's isometric. Best IoU by width: 20 -> 0.769, 25 -> 0.810, 30 -> 0.843, 40 -> 0.913,
  42 -> 0.921, **45 -> 0.924**, 48 -> 0.926, 50 -> 0.914 (all at az 320, el -30). The curve is flat from
  45 to 48 and falls at 50, so the arm is narrower than the boss but close to it; **45** is the round
  value in that band. Volume 76,138.2 -> **98,725.0 mm3**, mass 775 g. Size and holes unchanged.
  - The notch geometry was re-checked at the same time and is right: binning the section's ink by
    distance along the arm gives sharp peaks at d 19.6 and 29.6 with the floor at q 4.9-5.0 between
    them, so both walls are perpendicular to the top face and the notch is 10.0 long, 5 deep.

