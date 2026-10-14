# PET bottle 1000 ml 300 tall

Folder `pet-bottle-1000-ml-300-tall` · 2D → 3D build from an uploaded drawing / image · created 2026-10-07 05:41 by the ARC auto worker.

## Show it

Push `cad/pet-bottle-1000-ml-300-tall.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/pet-bottle-1000-ml-300-tall-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 83 × 83 × 300 mm (W × D × H) · PET
- Source of the numbers: drawing callouts — Solid outer form, 1096 cm3 envelope; drawing states capacity 1000 ml +-2%. Base/band diameters built as 83/82 (sheet reads 63/62 but is drawn at 83/82 on the scale set by the 78.4, 70 and 26 callouts)

## Revision history

- 2026-10-07 05:41 — request #128: built from the attached reference image (pet-bottle-1000-ml-300-tall-1.jpg); pushed model saved as `cad/pet-bottle-1000-ml-300-tall.dsl`; drawing dimensions 83 × 83 × 300 mm (W × D × H) · PET.
- 2026-10-07 — user: "see the difference, analyse deeply... the reference image graph and the creating object graph should
  be same". Rebuilt from the drawing's own outline. The outline was digitised row by row (795 rows: left/right edge ->
  radius, scale 3.70 px/mm from dia 78.4 / 70 / 26) and compared with the model's silhouette (scratchpad bt/graph.py).
  Request-128 build: mean 0.48 mm, max 2.38 mm off (shoulder), label panel only 48.5 tall. This build: mean 0.10, max 0.43.
  What was wrong / what the drawing actually says:
  - "70" is the label panel BETWEEN the two 2 mm chamfer bands (z 120.5..190.5), not a span that includes wide bands.
  - Shoulder: dia 81 band to z 192.5, R23.65 blend to z 200 (the drawn tangent line), R77.5 up to the dia 49 corner at
    z 226 (33.5 above the band), R5.8 concave fillet into the 10.07 deg cone, R6.5 round under the dia 26 neck.
  - Lower body: straight taper dia 81 -> dia 70 (z 118.5 -> 68), dia 70 waist to z 60, S-curve flare (R31.5 concave,
    R68.8 convex, inflection z 49 = the drawn line) to dia 82.6 at z 25.
  - Base: 5-foot petaloid. Feet outer profile R59.9 from the wall + R5 toe (the drawn line 3 above the ground is its
    tangent edge); valleys at 0/72/144/216/288 deg from the front, tower-shaped on the wall (7.1 wide rounded top at
    z 23.3, 17.9 wide at z 3.6), valley floor straight from the wall to (36.5, 9) then R6.7 to a flat at z 4.3.
  - Neck finish inside the dimensioned 23: support ring dia 33.8, neck dia 24, bead dia 26, finish dia 23.7 with three
    thread ridges dia 25.7 tilted 3 deg (ring approximation - a true helix does not fuse in this kernel).
  - Sheet prints dia 63 / dia 62 for base / bands: impossible (label panel dia 78.4 is inside). Drawn 82.6 / 81 -> used.
    Volume check: 1046 cm3 envelope below the fill line vs "1000 ml +-2%" inside - consistent.
  - The sheet is NOT to one scale: 3.70 px/mm across, 3.16-3.56 px/mm along, varying between dimension anchors.
  Build method: frusta stacks (cylinder(h, r1, r2)) with a shared core - NOT revolve, which left unsewn faces that the
  viewer showed as dotted seam lines. union(loftA, loftB) was not a usable subtract operand; each is subtracted alone.
  Checks: 0 open edges, 1 body, 80 probe heights with no internal faces. Not modelled: the swirl embossing on the photo
  (not on the dimensioned view); wall thickness (not given - solid outer form with the mouth bored).
