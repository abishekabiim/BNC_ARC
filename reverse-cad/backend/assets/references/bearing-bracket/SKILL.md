# Bearing bracket

Folder `bearing-bracket` · 2D → 3D build from an uploaded drawing / image · created 2026-09-17 10:40 by the ARC auto worker.

## Show it

Push `cad/bearing-bracket.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

- Prompt: create a 3D model of this image ,this 
is only one model not two , refer this two image and create one model
- Images: `image/bearing-bracket-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 166 × 60 × 125 mm (W × D × H)
- Source of the numbers: drawing — W = 120 + 2xR23; D = hub length 60; H = boss top 70 (measured ~71, not dimensioned) + R55 body. No title block, material or mass on the drawing.

## Revision history

- 2026-09-17 10:40 — request #44: built from the attached reference image (bearing-bracket-1.jpg); pushed model saved as `cad/bearing-bracket.dsl`; drawing dimensions 166 × 60 × 125 mm (W × D × H).
- 2026-09-17 — **corrected: the part is an OPEN saddle, not a closed ring.** Built as a full ring with a Ø60 through bore; both isometrics show a bearing-cap saddle with the seat open at the bottom. Opened by a **vertical-walled slot**, not a horizontal slice. The slot is the bore's width (60), its walls tangent to the Ø60 seat, running from the seat's centreline down through the bottom of the body — so the seat is an exact 180° semicircle and the Ø110 body and both lugs survive either side. Overall 166 × 60 × **116.1** (was 125 closed). A first attempt sliced the bottom off horizontally at z = −23; the user corrected it: *"its wrong cut vertically"*.
  - **The drawing contradicts itself here, and that is worth knowing.** With the scale pinned by the lug pitch (240 px = 120 mm → 0.5 mm/px, which independently gives Ø20.75 holes, Ø79.8 and Ø60.0 circles, and lug outer edges at ±82.9 = 60 + R23), the front view's **Ø60 circle is complete**: 0.89 angular coverage whose only gaps are 2.0° and 3.5°, both exactly where the Ø80 leader crosses. There is no opening and no split line in the orthographic views. The isometrics disagree. The user settled it (2026-09-17): open, cut below the lug holes.
  - The slot is **not dimensioned**; its width is taken as the bore diameter so the walls run tangent to the seat. Confirmed in the solid: `r=30x1` — the seat is now a single 180° face — with `r=10.5x2` and `r=23x2` showing both Ø21 holes and both lug outlines still whole. The lowest surviving material is where the slot walls meet the Ø110 arc, at z = −√(55² − 30²) = −46.1, which is the 116.1 overall height.
- 2026-09-17 — **corrected again: TWO cuts, not one.** The vertical slot alone left the Ø110 body hanging as two long legs down to z = −46, which the isometrics do not show. The part now takes:
  1. a **vertical slot** the width of the bore (60), walls tangent to the Ø60 seat, from the seat's centreline down — giving an exact 180° seat (`r=30x1` in the solid, where a horizontal slice had given `r=30x2`);
  2. a **flat bottom at z = −RL = −23**, level with the lugs (tangent to the R23 arcs) — which removes the legs.

  Overall 166 × 60 × **93**. Both Ø21 holes and both lug outlines remain whole (`r=10.5x2`, `r=23x2`), and the flat bottom shows as two strips either side of the slot, from x = ±30 out to ±49.9 where the Ø110 arc reaches z = −23.
  - Sequence of corrections on this part, for anyone re-reading it: closed ring → horizontal slice at −23 (*"its wrong cut vertically"*) → vertical slot only (legs left behind) → vertical slot **and** flat bottom. The lesson: on a saddle, the seat opening and the body's bottom face are two separate cuts, and the isometric shows both.
- 2026-09-17 — **corrected: the part is the full closed ring, cut EVENLY IN HALF on a vertical plane.** The user drew the cut as a red line straight down the middle of the front view — through the boss, the seat and the bottom of the body — and said: *"make the model that you created first then cut the evenly in vertical like this"*. So the original closed-ring geometry was right all along; only a half of it is wanted. Now `x = 0` half-space removed, keeping the +X half. Overall **83 × 60 × 125** (half the width; full height and depth).
  - Confirmed in the solid: `r=55x1` (half the Ø110 body), `r=23x1` and `r=10.5x1` (one lug, one hole), `r=30x2` (the Ø60 bore halved), `r=40x4` (the Ø80 hub).
  - **The whole detour, and what it cost**: closed ring → horizontal slice at z=−23 → vertical slot → vertical slot + flat bottom → *back to the closed ring, halved vertically*. Every intermediate step was me reading the isometrics as an open saddle. They are a **half-section of a closed ring** — looking into the bore at an angle shows the far inner wall as a concave half-cylinder, which is exactly what an open seat looks like. The front view was right the whole time: its Ø60 circle measures 0.89 angular coverage with gaps only where a leader crosses. **When orthographic views and an isometric disagree about whether a bore is open, trust the orthographic view and suspect the isometric is a cut model.**
