# twin-boss-arm-support-dauto-a4-000  (DAuto SUPPORT, part A-001, project R-001)

Rebuilt FROM SCRATCH on 2026-09-25 off one supplied sheet; every earlier file for this part
was set aside at the user's request. Generator: gen_support2.py (session scratchpad).

## The sheet is not drawn to one scale
Its views disagree with their own dimensions (top view: 114.3 reads 4.75 px/mm but 40.3 reads
6.6 px/mm; front view 19.7, 48 and 114.3 give three different scales). So the WRITTEN numbers
are the spec, and the ISOMETRIC - a single consistent projection - is the check on shape.

## How the layout was fixed
A general axonometric projection was fitted to the isometric using the two boss flanges
(pitch 74 = 114.3 - 40.3, the flange ellipses give the plan axes). With it:
- block end faces solve to Y = -94.0  -> the left view's "94"
- block tops and flange tops share Z = 48 -> overall height 48
- the small standing cylinder is dia13 x 19.7 -> A-A "13", front view "19.7"
- flange measures dia34 x 5, tube dia24, bore dia20 (left view "dia20")
- the cross bar is a THIN bar running in front of the back boss at mid height, not a slab

## Values used
bosses X=+-37 | flange dia34x5, tube dia24, bore dia20, dia22x1 counterbore
arm webs 3.5 thick, inner faces 110.5 apart, top falls from 48 at the block to 36 at the boss end
end blocks 24.5 x 10 x 35, end faces at Y=-94, recessed panel 20 tall x 1 deep, dia5 hole, 2 chamfer
cross bar 8 x 6 at Y -25..-33, Z 23..29 | small cylinder dia13 x 19.7
fin: gusset from the back boss tube to the bar, R10 scoop | lugs R7.5 / dia5 at X=+-77.3

## Unresolved on the sheet
- dia30.3 is written with a leader onto a boss, but no feature measures 30.3 in any view.
- Title block weight 1.4 kg cannot be met: built volume 58,250 mm3.
- Section B-B draws the arm with a flat top and sloping bottom; the left view and the
  isometric both show a sloping top and flat bottom. The isometric was followed.

## Verification
iso overlay (hidden lines removed): model edges -> drawing ink 3.68 px mean;
watertight (0 boundary edges), one component; 169.6 x 113.5 x 48.

## v8 (same day) - matched to the user's sharper copy of the isometric
The user supplied the isometric at higher resolution. It registers onto the sheet's own
isometric at 1.34x scale (2.55 px residual), so the fitted projection carried straight over
and every change below was judged by rendering the model in that projection side by side.
- Flange tops sit ~4 BELOW the block tops. That is the only way the arm's straight, level top
  strip can land on the flange side as drawn; it also makes the written 48 the overall height
  (tube bottom 0 to block top 48). Flange dia36 x 6 in two tiers (dia36 / dia35).
- Arms: 3.5 web flush with the block's outer face, FULL block depth (35) at the block end,
  tapering to 10 at the boss end, plus a 6 wide top band. Measured at a single station on the
  web the drawing gives ~34 deep at the block end. (A first reading of "46% down" was wrong -
  it mixed the block's back edge with its side edge - and flattened the arms into bars.)
- Level top strip from each arm end on to its flange; a gusset from each arm end down to the tube.
- Back flange carries a keyed tab with the dia2 hole (A-A "dia2"); a blade hangs below it.
- dia13 x 19.7 pin with a dia2 hole and a front slot, standing on the thin 8 x 6 cross bar.
- Lugs sit at the base BEHIND each block, just outboard (centre X +-65.75, Y -81), so the back
  one barely shows behind its block - as drawn.
- Removed: the centreline web plate between the tubes (it read as a solid wall the drawing lacks).
Verification: watertight, one component, 146.5 x 112.0 x 48; hidden-line overlay on the sharper
isometric 4.73 px mean (best of v5-v8).


## v10 (2026-09-28) - REBUILT FROM THE ORIGINAL SHEET (supersedes everything above)
The user supplied the original DAuto sheet (image/...-3-original-sheet.png). Everything above was built
from an AI-redrawn copy whose isometric had been fitted with a free affine projection - that hid a wrong
Z layout and wrong Y lengths. The original isometric is a TRUE isometric (axes at 30 deg; flange/tube/bore
ellipses read exactly 40/30/24), so a fixed isometric projection pins X, Y and Z at once.
Findings (each cross-checked between the isometric and another view):
- Side views on this sheet are drawn UPSIDE DOWN (Z grows downward on paper): front view, B-B, left view.
- Z=0 at the block bottoms. Blocks 24.5 x 10 x 35, front faces Y -121.9, holes dia3 ~15 below the top.
- Bosses X +-37: flange dia40 x 5, top at Z7; tube dia30 hangs 48 below the flange; bore dia24.
- Arms: 3.5 web flush with the outer face + 8 wide x 5 top band; top flat for 13 from the block face, then
  slopes from Z35 to Z11.5 at Y-32 (left view + isometric agree). Base strip Z0-5 under the web, 3.5 outboard.
- Front arm: narrow diagonal link from the strip end into the flange underside. Back arm: narrow strap from
  the band end falling to the flange rim. (The drawing shows them differently; follow it.)
- Lugs R7.5 dia5 at Y-101, Z0-5, tapered neck from the block's back corner.
- Cross bar Y-39.8..-31.3, Z-3.7..1.3 (hangs 3.7 below the block bottoms - both bar edges land on the iso).
- Two HALF-ROUND legs on the bar: flat face toward the centre at X+-12.5, round side outboard to +-24.1
  (Y -39..-23), Z1.3..21 (19.7), dia2 hole in each top, a small groove down the outer front.
- Saddle between the legs (walls 3 thick, top Z12) with an R10 trough along Y - the "scoop" in the isometric.
- Thin 1.5 tie between the tubes on Y=0 (top view's solid Y=0 line; a line in the isometric).
- CONFLICT: the top view dimensions the -X arm at X-67.3 like the +X one, but the isometric draws the
  -X block/arm/lug ~10 inboard (outer face X-57.5). The user checks against the isometric, so v10 follows it.
Verification: watertight, one body, 161.3 x 141.9 x 81; true-iso overlay 1.46 px model->ink, 1.19 px ink->model
(sheet px, ~0.9 mm) after 5 passes (pass 1 was 2.26 / 1.85).


## v12 (2026-09-30) - floor plate between the bosses
User: "shade this big gap" - the open space bounded by the cross bar/legs, the two tubes and the two arms.
Section B-B (drawn upside down) shows a 5 mm plate cut from Y 0 to the bar, so v12 adds a floor plate flush
with the cross bar (Z -3.7..1.3), between the web inner faces, from the bar back to Y +0.75 (it absorbs the
old thin tie). Bores are cut through it. Iso overlay 1.42 / 1.19 px (was 1.46 / 1.19). Watertight, one body.
(The user rejected the thin curved-plate scoop on 2026-09-29 - keep the solid saddle with the R10 trough.)
- v13 (same day): the plate's square back corners stuck out past the arm links beside the flanges ("excess").
  The plate is now a polygon that fits the gap: cross bar in front, each arm link's inner edge at the sides,
  into the tubes at the back. Nothing else changed. Iso overlay 1.35 / 1.19 px. Watertight, one body.
- v14 (same day): the back arm's base link ended with a square corner 2.7 mm outside the flange rim.
  Its outer end now stops inside the rim (X -55 at Y -8), so the link runs into the flange with no step.
- v15 (same day, "fit correctly"): the floor plate top sat 0.7 below the flange undersides and the front link
  floated 1.2 above the plate. Cross bar + plate raised to Z -2.8..2.2 (0.2 into the flanges), front link
  now Z 1.5..5 (sits into the plate), plate side edges tuck 1.2 under both links. Legs still 19.7 tall on
  the bar (tops now Z 21.9). Iso overlay 1.42 / 1.31 px. Watertight, one body.
