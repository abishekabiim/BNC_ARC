# tapered bow grab handle

Folder `tapered-bow-grab-handle` · 2D → 3D build from an uploaded drawing / image · created 2026-09-21 08:56 by the ARC auto worker.

## Show it

Push `cad/tapered-bow-grab-handle.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

## What every callout drives

| Callout | Where it is used |
|---|---|
| `70.0` | Overall length: pads centred at X = ±30, each 10 long, so the part runs ±35. |
| `20.0` (plan) | Crown width AND pad width — both measure 20.00 on the sheet. |
| `10.0` | Pad length in X. |
| `12.0` | Width of the LEG FOOTPRINT (the obround drawn inside each pad) — its extension lines land on that obround at Y = ±6, NOT on the hole centres and NOT on the pad edges. With the 20.0 crown width it is what DEFINES the plan taper: an arc through (0, ±10) and (±29.93, ±6) gives R = 114.0. Fitting the drawn edge independently gives R = 113.44 — 0.5 % apart, so the two agree. |
| `R2.0` | Pad corner radius. The four Ø2.0 holes sit on the corner-arc CENTRES, i.e. X = ±30 ± 3, Y = ±8 — which is what the drawing measures. |
| `Ø2.0` | Hole diameter, 4 per pad. |
| `14.5` / `22.0` / `2.0` | Inner arch crown, outer arch crown, pad thickness. The arch radii are not called out and are fitted from the drawn curves: outer R 35.51 (crown 22), inner R 37.44 (crown 14.5), both to ≤ 0.12 mm. |
| `R3.0` / `R1.0` | The bow's section is a rounded rectangle — R3 on the two TOP edges, R1 on the two BOTTOM edges. This is why the bow is lofted from `yz` sections rather than cut by intersection and filleted: `fillet()` applies ONE radius to every edge, and `filletEdges()` needs interactive picks. |

Overall **70 × 20 × 22**, volume 7991.6 mm³.

## The trap in this part

`12.0` is the leg-footprint width. Read as the PAD width it produces a model that passes its size
check on all three axes — the crown still spans 20 and the pads still reach ±35 — while every pad
is 8 mm too narrow and the bow's taper is pulled in to match. That is exactly what happened on the
first build, and only a plan-view overlay showed it. Check what a dimension's extension lines
actually touch before using it.

## How this model was checked

- Overlaid on ALL THREE views at the drawing's own scale (0.17857 mm/px; plan centre px 243,148 ·
  front px 243,380 · end px 608.5,380). Every drawn outline is covered in each.
- Face census: 8 × R1 holes, 8 × R2 pad corners, 12 planes, 8 lofted bow surfaces.
- Isometric compared against the sheet's own two isometrics.

## Reference

- Prompt: create a 3D model of this image
- Images: `image/tapered-bow-grab-handle-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 70 × 20 × 22 mm (W × D × H) · mass 21.6 g · Aluminium 6061
- Source of the numbers: drawing dimensions; mass computed from 7991.6 mm3 volume at 2.70 g/cm3

## Revision history

- 2026-09-21 08:56 — request #58: built from the attached reference image (tapered-bow-grab-handle-1.jpg); pushed model saved as `cad/tapered-bow-grab-handle.dsl`; drawing dimensions 70 × 20 × 22 mm (W × D × H) · mass 13.8 g · Aluminium 6061.
- 2026-09-21 (corrected) — **the pads were 12 wide, not 20.** The `12.0` callout dimensions the leg
  footprint inside the pad, and the first build used it as the pad width; the bow's plan taper was then
  drawn in to meet the undersized pads, pinching to 7.3 mm where the drawing has 15.2. Rebuilt from the
  drawing: pads 10 × 20 with the holes on the R2 corner centres, plan taper as the arc the 12.0 and 20.0
  callouts define, and the bow lofted from rounded-rectangle sections so the R3 top / R1 bottom edges are
  the shape the end view draws. Volume 5092.5 → 7991.6 mm3; mass 13.8 → 21.6 g. All three views overlay clean.
- 2026-09-21 09:25 — request #59: built from the attached reference image (tapered-bow-grab-handle-2.jpg); pushed model saved as `cad/tapered-bow-grab-handle.dsl`; drawing dimensions 70 × 20 × 22 mm (W × D × H) · mass 21.6 g · Aluminium 6061.
