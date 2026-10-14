# twin-groove-spigot-triflange

Three-bolt flange with a stepped, twin-grooved spigot and a Ø75 through bore.
Built 2026-09-23 from the drawing (top view + front view + isometric thumbnail).

## What the drawing states, and what it does not

Scale was fixed from the two concentric top-view circles, which agree to 0.02%:
R45.0 -> 82.20 px and R37.5 -> 68.49 px both give **1.8265 px/mm**. The front view
independently confirms it: the flange half-width measures 140.0 px = 76.63 mm, and the
lobe at 330 deg predicts 70.05*cos(330) + 16 = 76.66 mm.

Heights, all from the blue dimension lines (arrows-outside style, so the measured span is
between the extension lines, not between the arrowheads):

| band          | z            | dia  | source                          |
|---------------|--------------|------|---------------------------------|
| flange        |  0.0 -  7.5  |  -   | `7.5` callout                   |
| spigot        |  7.5 - 22.5  | 90   | `15.0` (right)                  |
| groove        | 22.5 - 32.5  | 84   | NOT dimensioned - forced by the total |
| spigot        | 32.5 - 52.5  | 90   | `20.0` (left)                   |
| groove        | 52.5 - 62.5  | 84   | `10.0` (right)                  |
| spigot        | 62.5 - 77.5  | 90   | `15.0` (left)                   |

15 + 10 + 20 + 10 + 15 + 7.5 = **77.5**, which is the stated overall height - so the one
undimensioned band is pinned by arithmetic, not guessed. `3.0` is the groove's RADIAL
depth (measured 5.25 px = 2.87 mm on the Ø90).

**R60 is the only radius the sheet does not state.** The flange outline is three R16.0
lobes centred on the Ø140.1 bolt circle at 90/210/330 deg, joined by arcs centred on the
part centre, with R20.0 concave blends. Sweeping the mid-arc radius against the drawing's
ink gives a sharp minimum at R60.0 (0.51 px mean error); R16.0 and R20.0 independently
confirm at their stated values. Blend half-angle g = 26.721655 deg.

## Feature classification (holes vs gaps vs steps)

The top view has exactly TWO concentric central circles at every ink threshold from 150
to 225 - R37.5 and R45. There is no third circle, so there is **no bore step**: the bore
is a straight Ø75 through everything. The R45 circle is the spigot OD seen from above,
not a wall. The grooves do not appear in the top view because they sit below the Ø90 top
face and hidden detail is suppressed on this sheet.

## Why the outline is ONE closed wire and not a boolean

First build made the outline by unioning an R60 disc, three R16 lobes and six triangular
patches, then subtracting six R20 cylinders. It passed `--expect` and the volume gate,
but the R20 circles are TANGENT to both the R60 and the R16 circles by construction, so
each blend ended in a cusp: 24 boundary edges and zero-length edges at the 12 tangent
points, and a visible crack in the top-view overlay at r = 72.46 mm.

The fix is to draw the outline as a single closed wire of 12 arcs and loft it between
z=0 and z=FLANGE_T. `GC_MakeArcOfCircle` always sweeps CCW, so a concave blend cannot be
written with increasing angles while the outline is traversed CCW - but every arc on this
outline sweeps less than 180 deg, so each one is emitted as the SHORT CCW sweep and
`BRepBuilderAPI_MakeWire` reconnects the edges regardless of sense. Face census then comes
back exactly: r=20x6, r=60x3, r=16x3, with no slivers.

## Verification

- bbox 153.32 x 146.05 x 77.50 (expected 153.33 x 146.05 x 77.5)
- volume 187110 mm3 vs 187093 analytic (0.009%, the chordal R5 fillet)
- independent divergence-theorem mesh volume 187057 mm3
- `coloured parts: 1`, one connected component
- silhouette overlay: model -> drawing ink 0.46 px mean (top), 0.92 px (front)
- feature-edge overlay: every internal step line in the front view lands on its drawn line
