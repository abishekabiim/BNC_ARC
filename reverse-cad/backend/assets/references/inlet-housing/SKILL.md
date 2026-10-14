# Inlet Housing

Folder `inlet-housing` · 2D → 3D build from an uploaded drawing / image · created 2026-10-01 06:16 by the ARC auto worker.

## Show it

Push `cad/inlet-housing.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/inlet-housing-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 102.9 × 152.4 × 152.4 mm (W × D × H) · mass 1547 g · Cast aluminium (assumed)
- Source of the numbers: drawing title block — 02. Inlet Housing (The Designer Parvez). Material not given; mass = built volume 573139 mm3 x 2.70 g/cm3 (aluminium, assumed).

## Revision history

- 2026-10-01 06:16 — request #97: built from the attached reference image (inlet-housing-1.jpg); pushed model saved as `cad/inlet-housing.dsl`; drawing dimensions 102.9 × 152.4 × 152.4 mm (W × D × H) · mass 1547 g · Cast aluminium (assumed).
- 2026-10-01 — user: "you created the previous object, alter that object itself for this model". Rebuilt by ALTERING
  the Outlet Housing model (outlet-housing/cad/outlet-housing.dsl, left untouched): kept its round flange
  (dia 152.4, 4 x dia 19.1 straight holes on the 85.3 square), its 4-lobe square flange (127, lobes dia 39.9,
  dia 13.3 holes) and its dia 50.8 bore with 3.2 chamfers. Changed: body between flanges 69.9 (neck 14.9 x dia 76.2,
  cone to dia 101.6, 2.8 step), R4.1 junction fillets, and the top port (oval flange dia 48.3 + dia 25.4 lobes at 67.1,
  2 x dia 9.7, 9.7 thick, top 70.7 above the axis, centre 25.4 from the lobed flange face, dia 38.1 boss, dia 27 bore).
  The worker's request-97 build (2-hole oval left flange - wrong) is kept in the session scratchpad only.
  Checks: side and top outlines overlaid on the drawing's front and top views land on the drawn lines; iso matches.
  Open: the iso suggests a small support web under the port flange's far lobe - not dimensioned, not modelled.
  Watertight, one body, 102.9 x 152.4 x 152.4.
- 2026-10-06 — dimension test. The cone was 13.7 deg (166.3 deg at the neck) against the drawing's 165 deg. Now:
  neck dia 76.2 x 16.5, cone at exactly 15 deg (165 deg) for 47.4 up to dia 101.6, then 6.0 straight to the lobed flange
  (69.9 total) - which also matches the front view measured in pixels (cone slope 15.0 deg, start 6 mm from the flange).
  Fillets: "dia 4.1" = R2.05 (designer's dia-on-fillet convention), at the three inside corners - round flange/neck,
  neck/cone (the 165 deg corner) and body/lobed flange (the drawing's tangent edges sit 1.95 mm off the flange faces,
  confirming R2.05, not R4.1). Everything else unchanged and re-measured.
