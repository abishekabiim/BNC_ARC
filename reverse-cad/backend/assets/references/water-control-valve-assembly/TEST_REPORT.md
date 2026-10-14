# Water Control Valve Assembly — dimension test report

Date: 2026-10-06. Reference: the 8 part drawings and the assembly sheet (The Designer Parvez, "Water Control Valve Assembly" PDF).

## How it was tested
- **Measured, not just read from parameters.** Each part was built to a mesh and cut with section planes. Every diameter, hole, position and length below comes from those cuts.
- **Unclear callouts were measured on the drawing.** Where a callout was unclear, the drawing itself was measured in pixels against its own dimensions.
- **Every pair of touching parts was checked for overlap** (OCCT intersection volume).
- **The assembly was rendered** in the drawing's front, top, side and isometric views and compared side by side. The comparison images are in `image/test-*.png`.

Result legend: **OK** = matches the drawing. **FIXED** = was wrong, corrected in this test. **FLAG** = drawing conflict or unreadable, left as noted.

## 01 Outlet Housing
| Drawing | Model | Result |
|---|---|---|
| Overall 70.5 / 37.5 / 14.9 / 16.5 | 70.5 / 37.5 / 14.9 / 16.5 | OK |
| Ø152.4 flange, Ø95.3 raised face, Ø50.8 bore | 152.4 / 95.3 / 50.8 | OK |
| Ø127.0 lobed flange, Ø39.9 lobes, 85.3 hole square | 127.0 / 39.9 / 85.3 | OK |
| Holes Ø19.1 (round flange), Ø13.3 (lobed flange) | 19.1 / 13.3 | OK |
| 168° cone | 167.98° | OK |
| Bore chamfer 3.2 | 3.2 at both ends (both views show the chamfer ring) | OK |
| Fillets "Ø3.0" ×2 | was R3.0, now **R1.5** | FIXED |
| "0.8" (right view) | feature can't be located at the sheet's resolution | FLAG |

## 02 Inlet Housing
| Drawing | Model | Result |
|---|---|---|
| 69.9 body, 16.5 + 16.5 flanges (102.9) | 69.9 / 16.5 / 16.5 | OK |
| 165° cone (15° to axis) | was 166.3°, now **165.0°**: Ø76.2 × 16.5 neck, 47.4 cone, Ø101.6 × 6.0 straight | FIXED |
| Ø101.6 | 101.6 | OK |
| Fillets "Ø4.1" | was R4.1 at two corners, now **R2.05 at the three inside corners** (the drawing's tangent edges sit 1.95 mm from the flange faces) | FIXED |
| Ø152.4, Ø50.8, Ø19.1, Ø13.3, Ø127.0 | same | OK |
| Port: Ø48.3, lobes Ø25.4 at 67.1, holes Ø9.7, bore Ø27.0, 9.7 thick | same | OK |
| Port centre 25.4 from the lobed face | 25.4 | OK |
| Bore chamfer (measured 3.2 on the right view) | 3.2 | OK |

## 03 Thermostat Flange
| Drawing | Model | Result |
|---|---|---|
| 92.5 × 48.3 × 10.9 | 92.49 × 48.30 × 10.90 | OK |
| Bore Ø25.4, holes Ø9.7 at 67.1 (33.5 each side) | 25.4 / 9.7 / 67.1 | OK |
| Lobes Ø25.4, centre Ø48.3 | same | OK |
| 16.5 and 23.9 (tangent-edge spans) | 16.48 / 23.87 | OK |
| Chamfer rings on the bore and holes | 1.0 × 45° on the top face | OK (size not dimensioned) |

## 04 Ball Valve Sub
| Drawing | Model | Result |
|---|---|---|
| Ball Ø50.8, bore Ø38.1, overall 137.7 | 50.8 / 38.1 / 137.7 | OK |
| Width 33.6 | 33.60. A Ø50.8 sphere with a Ø38.1 bore is exactly 33.6 long, so no separate flats exist. | OK |
| Stem Ø25.4 × 59.3 | was 59.8, now **59.3** | FIXED |
| Square 20.9 × 31.0, flats 14.5 | was 30.5 long, now **31.0** (flats 14.4) | FIXED |

## 05 Lock Lever
| Drawing | Model | Result |
|---|---|---|
| 62.4 × 62.4 × 4.4 | 62.44 × 62.44 × 4.40 | OK |
| Ø40.6 boss, R44.5, 60° sector, 15° | 40.6 / 44.50 / 60° / 15° | OK |
| Square 21.0, corners "Ø2.0" | 21.0, R1.0 | OK |
| Hole Ø4.3, 12.4 and 1.0 from the square | 4.3 / 12.4 / 1.0 | OK |
| Fillets "Ø6.4" | R3.2. Only R3.2 gives the 62.4 overall, which proves the designer's Ø on a fillet means its diameter. | OK |

## 06 Cap Screw
| Drawing | Model | Result |
|---|---|---|
| 41.4 / 29.5 / 2.3 / Ø17.3 / Ø9.7 shank / 7.7 hex | same | OK |
| Head chamfer 1.0 × 45° | 1.0 × 45° | OK |
| Ø9.7 circle in the top view (socket mouth) | was missing, now **90° countersink Ø9.7** | FIXED |
| Tip chamfer (measured 1.0) | was 0.8, now **1.0** | FIXED |

## 07 Hexagonal Bolt
| Drawing | Model | Result |
|---|---|---|
| 40.89 / 28.19 / 3.30 / Ø24.64 / Ø12.70 | same | OK |
| R11.05 hex, Ø17.53 chamfer, 0.38 drop | same | OK |
| Tip 1.16 × 45° to Ø10.37 | same | OK |

## 08 Handle
| Drawing | Model | Result |
|---|---|---|
| 246 long, hub R22 × 22, face R18, square 21 with R2 corners | 246 / 44 / 22 / 36.2 / 21, R2 | OK |
| Pin Ø4 × 10 from the arm underside | 4 × 10 | OK |
| Pin 12 from the square (drawing rounds to whole mm) | was 12, now **12.4**, the lever's hole position | FIXED |
| Grip 20, R10 end, R2 tip, R51 bends, 2° taper | same | OK |
| Side view "43" | 44, from the top view's R22. The two views conflict. | FLAG |

## Assembly fit (overlap between parts)
- **No overlap: 18 of the 19 touching pairs.** Faces that sit on each other only touch. Bolts, screws, pin and stem all fit their holes. Before the fixes, the ball stem overlapped the lock lever and the handle pin cut into its hole wall.
- **Left as drawn:** the handle pin tip overlaps the thermostat flange's edge by 0.6 mm (2.3 mm³). The pin reaches 5 below the hub, but the lock lever is only 4.4 thick. FLAG.
- **Overall size:** 319.9 × 152.4 × 205.2 mm, 12 bodies (8 parts, with 2 cap screws and 4 bolts).

## Where chamfers and fillets are used
- **Fillets (inside corners of the cast housings):** flange to neck/cone and neck to ring/cone junctions. Also the lock lever's plate corners, the handle's R10 grip end and R2 tip, and the handle arm's edge round.
- **Chamfers (machined entries and ends):**
  - bore entries on both housings (3.2);
  - the thermostat flange's bore and bolt-hole entries;
  - the cap screw's head edge, socket mouth and thread tip;
  - the bolt's hex top and thread tip.
