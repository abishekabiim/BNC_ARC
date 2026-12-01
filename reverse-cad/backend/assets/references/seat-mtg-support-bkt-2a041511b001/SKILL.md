# SEAT MTG SUPPORT BKT 2A041511B001

Folder `seat-mtg-support-bkt-2a041511b001` · 2D → 3D build from an uploaded drawing / image · created 2026-10-23 09:57 by the ARC auto worker.

## Show it

Push `cad/seat-mtg-support-bkt-2a041511b001.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

- Prompt: (reference image only — model the attached image)
- Images: `image/seat-mtg-support-bkt-2a041511b001-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 252 × 145 × 160.7 mm (W × D × H, standing as drawn) · mass 734 g · E-34 steel sheet, 4 mm
- Source of the numbers: —

## Revision history

- 2026-10-23 09:57 — request #32: built from the attached reference image (seat-mtg-support-bkt-2a041511b001-1.jpg); pushed model saved as `cad/seat-mtg-support-bkt-2a041511b001.dsl`; drawing dimensions 252 × 160.7 × 145 mm (W × D × H) · mass 734 g · E-34 steel sheet, 4 mm.
- 2026-10-23 10:03 — request #33: built from the attached reference image (seat-mtg-support-bkt-2a041511b001-2.jpg); pushed model saved as `cad/seat-mtg-support-bkt-2a041511b001.dsl`; drawing dimensions 252 × 160.7 × 145 mm (W × D × H) · mass 734 g · E-34 steel sheet, 4 mm.
- 2026-10-23 — user: "see the difference, create a model correctly" (the drawing's pictorial beside the app). The
  shape was right — the built mesh projected onto the pictorial with a fitted parallel projection traced its web,
  bends, arms, beads, eyes, tab and notch — but the part lay on its back: the web flat on the floor and the arms
  standing 145 up. The drawing stands it the other way: the top-left view is the FRONT view (the web face-on, the
  arms rising 160.7 edge-on), the view below it is the top view (first angle: the web at the front, the arms running
  back), and the pictorial's vertical is the arms' 160.7. The model is now turned at the end of the script
  (`rotateX(part, 90)` then `rotateZ(part, 180)`: x, y, z → −x, z, y; the part is symmetric in X): the web stands
  upright at the front (Y 0–4, tab up, notch down), the arms rise to Z 160.7 and run back to Y 144.9 —
  252 × 144.9 × 160.7 (W × D × H). The report's locators moved with it (old y → z, old z → y). The flat-lying
  script is kept as `previous/seat-mtg-support-bkt-2a041511b001.2026-10-23-web-flat.dsl`.
  The same front-view comparison showed the tab's and notch's corners drawn round and the model's sharp. They
  are not dimensioned ("deburr" note only), so they were measured: circle fits on the six corners no extension
  line crosses read R2.4 to R3.5, so R3 (`RC`). The four box cutters became two outline cutters (`topCut`,
  `notch`) with the arcs in them, since sheet metal refuses `fillet()`. The notch cutter leaves the web's lower
  edge on a slant, so it touches that face only along the arcs' tangent lines. The gates found 8 R3 faces, and
  the volume is unchanged (the four rounded outside corners remove what the four inside ones add).
