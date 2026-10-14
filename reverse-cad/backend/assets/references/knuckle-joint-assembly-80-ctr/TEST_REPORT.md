# Knuckle Joint Assembly — dimension test report

Date: 2026-10-06. Reference: the "KNUCKLE JOINT ASSEMBLY" sheet (CAD Experts), 5 parts.

## How it was tested
- **Measured, not just read from parameters.** Each part was built separately and cut with section planes; the values below come from those cuts.
- **Unclear callouts were measured on the drawing.** Where a callout was unclear, the drawing was measured in pixels against its own dimensions.
- **Every pair of touching parts was checked for overlap** (OCCT intersection volume).

Result legend: **OK** = matches the drawing. **FIXED** = was wrong, corrected in this test. **NOTE** = not dimensioned.

## 1 Fork End
| Drawing | Model | Result |
|---|---|---|
| 80 shoulder to pin centre, rod 24 square | 80 / 24 | OK |
| Boss Ø40, pin bore Ø20 | 40 / 20 | OK |
| Jaws 14 + 14, U slot R12, 26 to the U centre | 14 / 14 / R12 / 26 | OK |
| Turned section 24 long (flats 6 in from each edge) with an R6 end | 24 / 6 / R6 | OK |
| Spigot Ø20 | 20 | OK |
| Spigot length | 25. Not dimensioned; it's drawn about 20–24 long. | NOTE |

## 2 Eye End
| Drawing | Model | Result |
|---|---|---|
| Eye R20, hole Ø20, thickness 24 | 20 / 20 / 24 | OK |
| 80 eye centre to shoulder, rod 24 square, same turned section | 80 / 24 | OK |
| Spigot Ø20 × 30 | 20 × 30 | OK |

## 3 Knuckle Pin
| Drawing | Model | Result |
|---|---|---|
| Head Ø30 × 10, shank Ø20 × 64 | 30 × 10 / 20 × 64 | OK |
| "All fillets R2" on the head edges and the free end | R2 | OK |
| Split hole R2.5 (Ø5), 7 from the end | 5 / 7 | OK |
| Under the head | had a 0.27 mm groove (the shank's own R2 round sat 1 mm below the head); **now a clean shank right up to the head** | FIXED |

## 4 Collar
| Drawing | Model | Result |
|---|---|---|
| Ø30 / Ø20 × 10, cross hole R2.5 at mid-height | same | OK |

## 5 Taper Pin
| Drawing | Model | Result |
|---|---|---|
| 30 long, Ø5 to Ø3 | same | OK |

## Assembly fit
- **No overlap in any of the 8 pairs checked.** The eye sits in the fork slot. The pin head rests on the fork's top face and the collar on its bottom face. The taper pin goes through both the collar and the pin, flush with the collar's outside.
- **Overall size:** 215 × 40 × 74 mm, 5 bodies.

## Where chamfers and fillets are used
- **Fillets:**
  - the R6 round where each rod's turned section runs back into the square;
  - the R2 rounds on the knuckle pin's head edges and free end ("all fillets R2");
  - the R12 bottom of the fork's U slot.
- **Chamfers:** none drawn on this sheet, so none modelled.
