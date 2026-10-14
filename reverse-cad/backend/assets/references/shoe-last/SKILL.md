# Shoe last — 4 parts

Men's US 9 / EU 42-43 hinged shoe last (the foot-shaped form a shoe is lasted on).
Model file: `cad/shoe-last.dsl`. Parts: `lastBody` (beech), `thimble`, `hingePin`, `heelPlate` (steel).

## Dimensions (researched)
- Length 285 mm (foot 265 + toe allowance), ball width 94 mm, ball girth ~250 mm
- Heel height 25 mm, toe spring 15 mm, ball tread at x = 190 sits on z = 0
- Cone top cut flat at z = 127 mm, Ø12 thimble bore with steel bush at x = 48
- Hinge cut from heel back (z 92) to Ø7 relief/pin at x = 56, z = 80
- Steel heel plate 1.5 mm on the heel seat

## Build notes
- Body = loft of 15 closed-spline cross-sections (sketch "yz" at stations along X) intersected
  with a side-profile cutter whose bottom spline is the sole rocker. That gives the sharp
  feather edge and the flat cone top.
- `sk.ellipse()` FAILS in loft ("Wire construction failed"), so each section is a 13-point
  closed spline tracing the ellipse. The seam sits at the bottom, which the cutter trims away.
- Params: Last Length, Ball Width, Cone Height (all scale the sections), Thimble Diameter,
  Heel Plate Thickness.

## Revisions
- 2026-10-05 request #115 ("create a last model"): first build. OCCT 285.0 x 94.6 x 127.5 mm,
  volume 1.17e6 mm3, 0 failed / 0 floating.
