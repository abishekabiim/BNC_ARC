# Screw Jack Assembly — dimension test report

Date: 2026-10-06. Reference: the "SCREW JACK ASSEMBLY" sheet (CAD Experts), 7 parts.

## How it was tested
- **Measured, not just read from parameters.** Each part was built separately and cut with section planes; the values below come from those cuts.
- **Unclear callouts were measured on the drawing.** Where a callout was unclear, the drawing was measured in pixels against its own dimensions.
- **Every pair of touching parts was checked for overlap** (OCCT intersection volume).

Result legend: **OK** = matches the drawing. **FIXED** = was wrong, corrected in this test. **NOTE** = not modelled or not dimensioned.

## 1 Body
| Drawing | Model | Result |
|---|---|---|
| Height 185, base Ø140 × 20 | 185 / 140 / 20 | OK |
| Top Ø76, bore Ø50 × 40 deep | 76 / 50 / 40 | OK |
| Wall 12 | 12.0 | OK |
| "1" step + R0.5 where the cone meets the Ø76 top | 0.9 step, R0.5 | OK |
| Bottom Ø88, recess Ø100 × 3 | 88 / 100 / 3 | OK |
| R2 at the flange-to-cone corner and at the recess corner | R2, R2 | OK |

## 2 Nut
| Drawing | Model | Result |
|---|---|---|
| Ø86 flange × 10, body R25 (Ø50), M36 bore | 86 / 10 / 50 / 36 | OK |
| 10 above the flange, 26 below (46 total) | 10 / 26 / 46 | OK |
| R5 rim on the 10-thick flange | was an R4.9 fillet (0.2 flat left), now an **exact full R5 round** | FIXED |

## 3 Screw Rod
| Drawing | Model | Result |
|---|---|---|
| Head Ø64 × 48 with 6 × 45° ends to Ø52 (60 total) | same | OK |
| Spigot Ø24 × 12 | same | OK |
| Thread Ø36 × 162, 3 × 45° tip chamfer | same | OK |
| "3" under the head (relief) | was full Ø36, now a **Ø30 thread relief** (thread root) | FIXED |
| Cross hole R6 (Ø12), "2 × 45° chamfer" | chamfer was missing, now **2 × 45° on both ends** | FIXED |
| Knurling band on the head | surface texture, not modelled | NOTE |

## 4 Cup
| Drawing | Model | Result |
|---|---|---|
| Height 36, bottom Ø52, top R36 (Ø72) | 36 / 52 / 72 | OK |
| Bottom web 9, hole Ø24 | 9 / 24 | OK |
| 4 slots R10 | 4 × R10, 10 deep | OK |

## 5 Washer
| Drawing | Model | Result |
|---|---|---|
| Ø41 × 8, hole Ø12, 90° countersink leaving 2 straight | same | OK |

## 6 Set Screw
| Drawing | Model | Result |
|---|---|---|
| 90° head × 6, shank Ø12 × 25, slot 2 × 2, 1 × 45° tip chamfer | same | OK |

## 7 Tommy Bar
| Drawing | Model | Result |
|---|---|---|
| Ø20 × 280 incl. the 4 × 45° step to Ø12 | same | OK |
| Ø12 end × 63 with R6 end | same | OK |
| Overall 343 | 343 | OK |

## Assembly fit
- **No overlap in any of the 13 touching pairs.** The nut sits in the body bore; rod in the nut; cup on the rod spigot; washer and set screw in the spigot; tommy bar through the cross hole.
- **Overall size:** 382 × 140 × 306 mm, 7 bodies.

## Where chamfers and fillets are used
- **Fillets (inside corners of the cast body):** the flange/cone R2, the recess R2 and the R0.5 at the step. The nut flange has a full R5 round rim.
- **Chamfers (machined ends and entries):**
  - the rod head ends (6 × 45°), cross hole (2 × 45°) and thread tip (3 × 45°);
  - the washer countersink;
  - the set screw head (90°) and tip (1 × 45°);
  - the tommy bar step (4 × 45°).
