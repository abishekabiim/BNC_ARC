# Water Control Valve Assembly

Folder `water-control-valve-assembly` - assembly of the 8 "The Designer Parvez" parts, built 2026-10-01.

## Show it
Push `cad/water-control-valve-assembly.dsl` to `POST /api/preview` (it is an `assembly()` of 12 named
`body()`s, so each part stays a separate coloured body), then `POST /api/preview/target` with `target.json`.

## How it is made
The DSL is GENERATED from the parts' own DSLs (scratchpad `gen_assembly.py`): each part file is read unchanged,
every assigned name gets a part prefix (oh_, ih_, tf_, bv_, ll_, cs_, hb_, hd_), its own color() wrapper is
dropped, and the result is placed. If a part is revised, regenerate the assembly from the part folders.

Frame: flow axis along +X at Z 76.2 (= the outlet housing's own frame), Y = 0.
| Part (folder) | Placement |
|---|---|
| 1 Outlet Housing (outlet-housing) | as built, X 0..70.5; lobed flange X 54..70.5 |
| 2 Inlet Housing (inlet-housing) | rotateZ 180, +X 173.4: lobed flange face meets the outlet's at X 70.5 |
| 4 Ball Valve Sub (ball-valve-sub) | rotateZ 90 (bore along the pipe = open), ball centre at the port, X 95.9 |
| 3 Thermostat Flange (thermostat-flange-03) | on the inlet port flange, Z 146.9..157.8, lobes along Y like the port |
| 5 Lock Lever (lock-lever) | rotateX 180 (face down) so its pin hole lines up with the handle pin; Z 157.8..162.2 |
| 8 Handle (square-drive-cranked-handle-246) | hub on the lever, Z 162.2..184.2, arm along +X (toward the inlet) |
| 6 Cap Screw x2 | through the flange lobes at Y +-33.55, flange seated on the thermostat flange |
| 7 Hexagonal Bolt x4 | rotateY -90, heads on the outlet's lobed flange (X 54), into the inlet's flange, at (Y,Z) = (+-42.65, 76.2+-42.65) |

The square drive top (Z 188.5) stands 4.3 above the handle hub, as in the drawing.
Checked against the drawing's front, top and isometric views: layout, handle direction and the lock lever
sector side (toward -Y, upper side in the first-angle top view) all match.

## Revision history
- 2026-10-01 - assembled from the part folders on user request ("refer this folder and assemble like this").
- 2026-10-06 - full dimension test against the 8 part drawings + assembly sheet (TEST_REPORT.md). Fixed: outlet fillets
  R1.5, inlet 15 deg cone + R2.05 fillets, ball square 31.0 / stem 59.3, cap screw socket countersink + 1.0 tip chamfer,
  handle pin at 12.4. Pairwise overlap audit: only the handle pin tip vs the thermostat flange edge (0.6 mm, a drawing
  conflict) remains. Regenerated from the part folders.
