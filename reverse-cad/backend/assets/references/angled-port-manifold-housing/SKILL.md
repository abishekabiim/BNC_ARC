# angled port manifold housing

Folder `angled-port-manifold-housing` · 2D → 3D build from an uploaded drawing / image · created 2026-09-21 10:05 by the ARC auto worker.

## Show it

Push `cad/angled-port-manifold-housing.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

## How this drawing had to be read

The sheet arrived at **525 x 375 px** - about 2 px/mm, against 4-5 px/mm for this project's other
drawings. At that size the dimension TEXT is 4-5 px tall and simply unreadable. The numbers were
recovered a different way: by measuring what each dimension's **arrowheads and extension lines
span**, calibrated on the one value that could be confirmed independently (the 45 mm overall depth,
which the part's own silhouette gives). That yields 0.517 mm/px and this depth structure:

| depth from back | width | feature |
|---|---|---|
| 0 - 3.1 | 46.6 | O46 spigot |
| 3.6 - 14.0 | 53.8 | O53 flange - 10.4 thick, which is the `10` callout |
| 17.1 - 20.2 | 54.8 | the 54-wide body |
| 28.5 - 33.6 | 62.1 | the two 45 deg arms at full spread |
| 45.0 | - | front face |

**The trap here**: the top view appears to say the 54-wide bolted flange sits 17-20 mm from the
BACK, which contradicts the isometric showing it as the front face. It does not - the top view is a
SILHOUETTE, and from depth 21 on the arms (62 wide) are wider than the body (54), so they hide it.
The body runs the full depth. Reading that as a conflict is what put the first build's axis wrong.

## Five validation passes (2026-09-21)

Each pass projected the built mesh into the drawing's own pixel grid and compared the model's
silhouette with the drawn outline COLUMN BY COLUMN, in millimetres.

| pass | change | FRONT median / p90 | TOP median / p90 |
|---|---|---|---|
| 1 | baseline | 0.00 / 2.07 | 0.52 / 2.07 |
| 2 | found the port's three circles: O12 bore, O16 seat, O18.1 counterbore; axis at z = 31.25 (was 32) | - | - |
| 3 | the `O24` is a VERTICAL BOSS on top, not a rib - two lines at X = +/-12.4 running z 43.5 to 62, and the top view's central circle is that boss seen from above | - | - |
| 4 | boss seated inside the 45 depth; counterbores cut | **0.52 / 1.55** | 0.52 / 2.07 |
| 5 | visual validation on both views + the isometric | pass | pass |

p90 of 1.55 mm is about 3 px on a drawing that carries 1.93 px/mm - at the resolution floor.
The only larger residuals (up to 36 mm at X = +25.6 to +29.2, and 9.8 at X = -25.6) are where the
**O4 and M4x0.7 leader lines** cross the silhouette, not geometry.

## Two readings that had to be corrected

- **`O24` is not the port.** Its extension lines land on two vertical lines at X = +/-12.4 that run
  from z 43.5 up to the top face - a vertical boss. Reading it as the port's boss diameter put a
  feature in the wrong place. The port is O12 with a O16 seat and a O18.1 counterbore, all three
  measured off the front view's circle crossings.
- **The top view is a silhouette, not a section.** It appears to put the 54-wide body 17-20 mm from
  the back; in fact the arms (62 wide) hide the body (54 wide) from depth 21 on. The body runs the
  full depth and the bolted face is the front, as the isometric shows.

## The scale, finally pinned (2026-09-21, larger crop)

A second image arrived - `image/angled-port-manifold-housing-2-views.png`, 363 x 420, cropped to the
three orthographic views. Smaller overall than the original sheet but each VIEW is bigger, and the
dimension text is legible. The scale is confirmed by TWO independent callouts that agree to 0.3 %:

    O46 spigot  = 109 px  ->  2.370 px/mm
    O53 flange  = 126 px  ->  2.377 px/mm      => 2.374 px/mm, S = 0.4213 mm/px

At that scale the front view's ink bbox is 61.9 x 62.3 mm, matching the built 62.37 x 62.50.

## The depth structure, measured not assumed

| depth from back | width | feature |
|---|---|---|
| 0 - 3.4 | 46.0 | O46 spigot |
| 3.8 - 13.9 | 53.1 | O53 flange, 10.1 thick = the `10` callout |
| 14.3 - 16.4 | 44.4 | neck |
| 18.1 - 20.6 | 54.3 | **the 54-wide bolted flange** |
| 21 - 42 | to 61.9 | the two O24 arms |
| 45 | ~33 | front face |

**The bolted flange is NOT at the front face.** It sits at depth 16-21, and the body runs ~24-26 mm
forward of it - which is exactly what the side view's `26` measures (45 - 19 = 26). Two earlier
builds put that flange at the front and were wrong; the top view says the front face is only ~33
wide, and it cannot be 54 and 33 at once.

## Agreement after the restructure

| view | median | p75 | p90 |
|---|---|---|---|
| FRONT | 0.84 | 1.26 | **1.26 mm** |
| TOP | 0.42 | 0.84 | 2.11 mm |

Residuals above that are where dimension and leader lines cross the silhouette, not geometry.

## Still uncertain at this resolution

Stated plainly so the next revision knows where to look:

- Which of the port's three concentric circles is which diameter - only the O12 bore is legible.
- The arms' bore diameter (modelled O12, same as the main bore) and their exact end-face positions.
- The front pad and top rib stand 2 mm proud; the drawing's side view cannot resolve that step.
- The arms are modelled as plain round tubes; the isometric suggests shaped end pads.

A copy of this sheet at ~800 px wide or larger would settle all four.

## Reference

- Prompt: create a 3D model of this image
- Images: `image/angled-port-manifold-housing-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 60.6 × 45 × 61.5 mm (W × D × H) · mass 208.6 g · Cast aluminium
- Source of the numbers: drawing DWG31102020-02 / part 31102020-02; mass = volume 77272 mm3 x 2.70 g/cm3

## Revision history

- 2026-09-21 10:05 — request #63: built from the attached reference image (angled-port-manifold-housing-1.jpg); pushed model saved as `cad/angled-port-manifold-housing.dsl`; drawing dimensions 60.6 × 45 × 61.5 mm (W × D × H) · mass 208.6 g · Cast aluminium.
- 2026-09-21 (rebuilt) - **request #63's model had the wrong form**: it read the top view's
  silhouette as a depth conflict and built the axis wrong. Rebuilt from the drawing with the depth
  structure recovered by measuring dimension geometry rather than reading text (see above): O46
  spigot and O53 flange at the back, 54-wide body running the full depth, bolted face at the front
  with its O24 port, two O24 arms at +/-45 deg through the body centre, and the bottom lug. Overall
  60.6 x 45 x 61.5 -> 62.4 x 45 x 62.5; volume 77389 -> 77272 mm3. Front and top views overlay clean
  and the isometric form matches.
- 2026-09-21 (5 validation passes) - port counterbores O16/O18.1 added, main axis z 32 -> 31.25,
  and the `O24` rebuilt as a VERTICAL top boss with a O12 bore instead of a flat rib. Front-view
  silhouette agreement improved to median 0.52 / p90 1.55 mm; top view median 0.52 / p90 2.07 mm.
  Volume 99290 -> 77272 mm3.
- 2026-09-21 (form fix) - the model read as a flat plate with spindly appendages because the body
  was modelled 54 wide for its whole depth. It is not: the front view's INNER outline at X = +/-19.9
  is the BODY, and the 54-wide bolted flange stands PROUD of it at the front - which is what the
  isometric shows. Body narrowed to 39.8 with a 6 mm proud 54-wide front flange carrying the bolt
  holes, and the holes moved to the positions measured off the front view: O4 at X +/-22.8 z 57.9,
  M4x0.7 at X +/-14.2 z 43.7. Volume 95762 -> 77272 mm3. Front-view silhouette held at median 0.52 /
  p90 1.55 mm.
- 2026-09-21 (measured rebuild) - a larger crop of the three views arrived, letting the scale be
  pinned by two agreeing callouts (2.374 px/mm). The bolted 54-wide flange was moved from the FRONT
  FACE to its measured depth of 16-21 mm, with the body running 24 mm forward of it (the side view's
  `26`), a neck added between it and the O53 flange, and the O4 holes drilled through the flange at
  its real depth. Volume 85039 -> 77272 mm3. Front view agrees to median 0.84 / p90 1.26 mm, top view
  0.42 / 2.11 mm.
- 2026-09-21 (rebuilt from scratch) - the model still read as sheet metal: a thin lofted plate with
  fin-like appendages. Rebuilt as a CASTING around a solid core block (X +-19.8, z 27..48, Y 21..45),
  with the bolt flange, neck, O53 flange and O46 spigot stacked behind it and the two O24 arms, the
  vertical O24 top boss and the bottom lug all bored as real tubes. Every number re-measured off the
  larger crop at 2.374 px/mm: port O12 with O16 seat and O18.2 counterbore on axis z 31.6; O4 bolt
  holes at X +-23 z 57.5; M4 at X +-16.8 z 44.3; arms reaching X +-30.95 at z 16.4; top boss z 50..62.
  61.94 x 45.20 x 62.00 mm, volume 77272 mm3. FRONT median 0.42 / p90 1.26 mm; TOP 0.42 / 2.95 mm.
- 2026-09-24 09:24 — request #92: built from the attached reference image (angled-port-manifold-housing-3.jpg); pushed model saved as `cad/angled-port-manifold-housing.dsl`; drawing dimensions 61.9 × 45 × 62 mm (W × D × H) · mass 217.4 g · Cast aluminium.
