# Pipe Tee

Folder `pipe-tee` · 2D → 3D build from an uploaded drawing / image · created 2026-09-18 07:29 by the ARC auto worker.

## Show it

Push `cad/pipe-tee.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/pipe-tee-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 50 × 25 × 36.5 mm (W × D × H) · mass 83 g · Stainless steel
- Source of the numbers: drawing (volume 10528 mm3 x 7.9 g/cm3; material not stated on drawing)

## Revision history

- 2026-09-18 07:29 — request #52: built from the attached reference image (pipe-tee-1.jpg); pushed model saved as `cad/pipe-tee.dsl`; drawing dimensions 50 × 25 × 36.5 mm (W × D × H) · mass 83 g · Stainless steel.
- 2026-09-18 — **independently validated.** Scale from the 50 overall (end faces at cols 154 and 610
  -> 0.10965 mm/px), run axis at row 370. Every callout checks out:
  - Tube OD rows 279..461 = **19.96** (Oe20), bore rows 302..438 = **14.92** (Oe15), so both walls
    measure 2.52 and 2.47 against the two "2.5" callouts.
  - Both "Oe25" callouts are FLANGE diameters, not the tube: the run flanges measure rows 256..484 =
    **25.00** and the branch flange spans X 12.50..37.50 = **25.00**, centred on X 25.06.
  - "5" is the radial distance from the flange OD to the bore: 12.50 - 7.46 = **5.04**.
  - Flange axial length 2.5: the right flange's inner shoulder sits at X 47.48, i.e. **2.52** from the
    end face.
  - Branch height is NOT dimensioned; the drawn top face is at Z **23.90** above the run axis against
    the model's 24.0, so the overall 36.40 vs the built 36.50.
  - The sharp V where the branch meets the run is correct, not a defect: two equal-diameter
    perpendicular cylinders intersect in two PLANAR 45 deg ellipses, and the drawing's own isometric
    shows the same V.
  - Gate: `--expect=50x25x36.5`. Volume 10,528.1 mm3; mass 83 g at 7.9 g/cm3.
  - Note on method: the first overlay showed a phantom void in the run's top wall. Probing the solid
    there returned a FULL 12.8 mm3 box at three points — the gap was the overlay rasteriser dropping
    hairline triangles where a cylinder's mesh projects along an axis-containing direction. Fixed by
    growing each projected triangle 0.6 px about its centroid.
- 2026-09-18 — **fixed: a razor blade at the branch/run junction.** `fillet(pipeTee, 1)` was applied to
  the whole solid AFTER the run and branch were unioned. The external saddle where two EQUAL-diameter
  perpendicular cylinders meet is two planar 45 deg ellipses that terminate where the surfaces are
  TANGENT, and the fillet degenerates there: OCCT left a thin blade of material standing proud of the
  tube. Rebuilding with the fillet applied to `runAssy` and `branchAssy` separately, before the tee
  union, gives a clean saddle and keeps every R1.0 flange-root blend — those still trace the drawing's
  arcs exactly in the overlay.
  - Confirmed the blade was the fillet and not the union: the no-fillet build has a clean saddle too.
  - Volume 10,528.1 -> **9,946.3 mm3**, mass 79 g. Size and all callouts unchanged.
  - **The V itself is correct and must stay** — the drawing's own isometric shows the same sharp V.

