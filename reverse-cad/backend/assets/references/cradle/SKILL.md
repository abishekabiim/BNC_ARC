# cradle

Folder `cradle` · 2D → 3D build from an uploaded drawing / image · created 2026-09-21 12:09 by the ARC auto worker.

## Show it

Push `cad/cradle.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/cradle-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 252.35 × 88.9 × 157.15 mm (W × D × H) · mass 7671 g · Steel
- Source of the numbers: drawing title block CRADLE; inch dims converted to mm; mass = volume 977.2 cm3 x 7.85 g/cm3

## Reading this drawing (2026-09-22)

The full sheet is `image/cradle-3-fullsheet.png` (1350 x 887) - four views plus DETAIL A, DETAIL B
and a reference isometric. **Units are INCHES**; every DSL value is the callout x 25.4.

Scale for pixel work: **42.2 px/in**, confirmed two ways - the shaft reads 74 px for O1.7716
(41.9 px/in) and the tip-hole height 125 px for 2.937 (42.6 px/in). Shaft axis is row 532, the
washerface col 1090, in the RIGHT VIEW.

**The bounding box falls straight out of the callouts, which is the check that the reading is right:**

    height = (2.937 + 0.750) + 2.50      = 6.187 in = 157.15 mm
    width  = 0.875 + 1.75 + 0.875        = 3.500 in =  88.90 mm
    length = 4.875 + 5.06                = 9.935 in = 252.35 mm

## Frame and features

X runs along the shaft with the **washerface at X = 0** and the shaft end at +5.06; Y is across the
3.50 width; Z is up with the **shaft axis at Z = 0**.

| feature | from |
|---|---|
| two arms, .875 thick, 1.75 slot | LEFT VIEW |
| tip hole O.624, centre (-2.607, +2.937), boss R.750 | RIGHT VIEW (2.937 callout) |
| mid hole O.624, centre (-1.13, +0.812) | RIGHT VIEW (1.13 and .812 callouts) |
| arm outer edge a straight 45 deg taper | SECTION A-A (45.00 deg), confirmed by tracing |
| R1.875 sweeps the arm out to the base at its bottom | RIGHT VIEW |
| base plate .625 thick, bottom at Z = -2.50, left at X = -4.875 | LEFT VIEW + SECTION A-A |
| shaft O1.7716 x 5.06 from the washerface | RIGHT VIEW |

## NOT yet modelled - the next revision starts here

- The **V saddle between the arms** that the isometric shows (the feature that makes it a cradle).
- The shaft's **NECK .125x.062**, the **1.75-UNC-3A thread** and the **45 deg x .0625 chamfer**.
- **DETAIL A** (NECK .093x.062, O2.50) and **DETAIL B** (.015).
- The cross holes **O.7496** and **O.626 depth 2.0** - present in the TOP VIEW but their axis
  direction is not yet resolved; the one modelled is a placeholder at an assumed X.
- The named fillets **R.88, R.312, R.250, R.125**, and the drawing's blanket note
  "ALL FILLETS & ROUNDS ARE R.062 UNLESS OTHERWISE SPECIFIED".

## Revision history

- 2026-09-21 12:09 — request #64: built from the attached reference image (cradle-1.jpg); pushed model saved as `cad/cradle.dsl`; drawing dimensions 252.35 × 88.9 × 157.15 mm (W × D × H) · mass 7671 g · Steel.
- 2026-09-22 04:18 — request #65: built from the attached reference image (cradle-2.jpg); pushed model saved as `cad/cradle.dsl`; drawing dimensions 252.35 × 88.9 × 157.15 mm (W × D × H) · mass 7671 g · Steel.
- 2026-09-22 (rebuilt from the full sheet) - the stored model was a flat bracket with a tube: the
  bounding box was right but the shape was not. Rebuilt as the real cradle - two .875 arms with R.750
  tip bosses and four O.624 holes, swept out to a .625 base plate with a raised block, and the
  O1.7716 x 5.06 shaft off the washerface. 252.35 x 88.90 x 157.15 mm exact on all three axes;
  volume 865184 mm3. See 'NOT yet modelled' above for what still has to go in.
- 2026-09-22 (arm shape corrected) - the first rebuild made each arm a filled triangular slab, so it
  rendered as two fat discs on a plate. The arm is really TWO different things: a slender S-beam of
  half-width .750 running tip boss -> mid boss (a straight 45 deg taper), and below it a SOLID MASS
  down to the base whose outer edge is swept by R1.875. Rebuilt that way and overlaid on the RIGHT
  VIEW at 42.2 px/in: the R.750 tip boss, both O.624 holes, the 45 deg taper, the R1.875 sweep, the
  base and the washerface all land on the drawn outline. 252.35 x 88.90 x 157.15 mm exact;
  volume 780661 -> 865184 mm3.
- 2026-09-24 07:25 — request #88: built from the attached reference image (cradle-4.jpg); pushed model saved as `cad/cradle.dsl`; drawing dimensions 252.35 × 88.9 × 157.15 mm (W × D × H) · mass 6721 g · Steel.
