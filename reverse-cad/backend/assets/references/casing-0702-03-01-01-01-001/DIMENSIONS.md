# Casing 0702-03-01-01-01-001 — every callout, read from the drawing

Drawing: CASING, sheets 1 and 2, DRG 0702 03 01 01 01 001 22PB (Brahmos Aerospace / ARDE), stainless steel MDN-59,
general tolerance medium IS 2102. Source scan: `Downloads/SCR0856-DRAWINGS.pdf` — two 4950 x 3510 JPEG pages
(3x the 1600 px copies the engine receives). Read on 2026-11-12 by zooming each view, laying a millimetre grid
over it, and unwrapping the round views into angle-versus-radius strips (tools: see "How it was read").

## Frame used for every number below

- **u** = along the axis, from the dome apex (u = 0) to the open end face (u = 575).
- **r** = radius from the BODY axis (the axis of the Ø420 shell, the dome and the end ring).
- **θ** = angle about the axis, 0° at the bottom of sheet 1's end view (the "0°" punch mark, note 4),
  counter-clockwise as seen there (90° right, 180° top). Lugs at 140° and 220°.
- **FC** = the FLANGE centre: a second axis 20 ± 0.1 mm from the body axis toward 180°.
  The lugs, the skirt and the flange-face holes are dimensioned from FC, not from the body axis.

## Result — model rebuilt 2026-11-12 18:58 (`cad/casing-0702-03-01-01-01-001.dsl`, `report.json`)

- Built 574.98 x 420.04 x 420.34 (W x D x H; H = Ø420 body + lug corners), one solid, volume 9.96e6 mm³;
  size check and hole check PASS (16 x Ø8.5, 8 x Ø6.8, 2 x Ø12.5, 1 x Ø5, 12 x Ø3.3, 1 x Ø8). Builds in 79 s
  (build-cli) and ~1 min in the app.
- Report: 83 callouts — 69 ok, 8 unclear (listed under "Still uncertain"), 6 mismatch: R3 behind the tabs built R2
  (does not fit), CH1 at the pin and CH1.6 on the lugs built as plain edges, threads as tap-drill bores, note 2
  chamfer, and note 1: 242 of 342 edges still sharp — the final `fillet(casing, 0.5, "break")` is left out
  because it runs 22 min in the kernel and still leaves 218 sharp.

## Big findings (where the old stored model was wrong)

1. **The flange is eccentric.** Section A-A draws R227−0.3 from a centre line 20 ± 0.1 above the body axis;
   view T (sheet 2) radiates R227−0.3, R190±0.5 and R185±0.5 from that same offset centre and repeats 20 ± 0.1;
   the 4 x M10 (Ø420 PCD) and 2 x M10 (Ø410 PCD) flange holes measure on circles about FC. Old model: concentric.
2. **The lugs sit in FRONT of datum Y.** The lug plate is u = 12 → 23: front face (12) from the apex,
   11−0.27 thick, back face = datum Y (552−0.7 from the end face → u = 23). Measured in A-A (hatched lug at
   u 13.3–22.3, the 552 extension line at u 23.0) and B-B (lines at u 12.3 / 24.3). Old model: u = 23 → 34.
3. **There is no full flange ring.** Beyond the Ø420 body only the two LUGS stand out (end view and view T show
   R210 everywhere else). Between the lugs a thin SKIRT (outer R190±0.5 about FC, inner (R195) with a 5° taper,
   R6 where it meets the dome, R3 at the lug's back root) reaches forward over the dome to u = 12 — view Y.
   Where the skirt is absent (bottom half) the body starts at a shoulder face at u = 40 ((40), 535±0.5,
   17±0.1 from Y). Old model: a 360° solid disc R227 at u 23–34.
4. **The end-ring spigot is FOUR TABS, not a ring.** Unwrapping the end view shows the ring's outer edge at
   Ø314.4 all round with four raised Ø342 −0.062/−0.202 tabs, each ~40 wide ("40 min"), centred near 45°, 135°,
   225°, 315° (edges at 37° and 323° dimensioned), blended into the base with "R25 max". This is why section
   B-B (180° / 15°, between tabs) shows Ø314.4 at the end and A-A (140° / 320°, through tabs) shows Ø342.
   Old model: a full 360° Ø342 spigot.
5. **The outer contour runs to the end face.** Table 2 (X1 from the end face) is the real surface between the
   tabs: its point 1 (X1 15, D1 324.6) is on the part and the curve reaches Ø314.4 at X1 = 0 (the B-B callout,
   rev f "Ø314.4 was Ø314−0.5"). Behind each tab the contour sits ~3 mm below Ø342, which is the R3 of view X.
   Table 2 point 8 reads **419.8** (old model 419.6).

## Sheet 1

### Section A'-A' (plane 140° / 320°, through lug and tab)

| Callout | Reads as | Model |
|---|---|---|
| 575±0.6 | overall: dome apex → end face | u 0 → 575 |
| 552−0.7 | datum Y (lug back face) → end face | Y at u = 23 |
| 535±0.5 | shoulder face u = 40 → end face | u = 40 |
| (40) | apex → shoulder face (ref.) | 40 |
| (309±0.2) | shoulder (u 40)… inner bore length to X = 213 (ref.) | Ø400 bore to u = 327 |
| (213±0.2) | table 1 length: X 0 → 213 (ring inner face u 540 → u 327) | inner spline |
| (205), ~50 | outer contour length, ring zone (ref.) | from table 2 |
| R227−0.3 | lug end radius about FC | R227 about FC |
| R195 | skirt inner radius at the dome joint, about the body axis | 195 |
| 20±0.1 | FC offset from the body axis | 20 |
| Ø420−0.63 | body outside | Ø420 |
| Ø400+0.57 | body inside | Ø400 |
| (Ø398) [rev c (Ø396)] | inside diameter at the knuckle (ref.) | follows from R42 |
| R10 | inside corner, bore → ring inner face | R10 |
| Ø272+0.52 | ring bore | Ø272 |
| Ø308.5+0.52 | ring counterbore | Ø308.5 |
| (Ø342 −0.062/−0.202) | spigot TABS | Ø342 tabs |
| 14.5±0.2 | counterbore depth | 14.5 |
| ⌭ 0.4 (D), ⫽ 0.6 W | form / parallelism tolerances | n/a (tolerance) |
| datums Y, Z, W | Y lug back face, Z end face, W body Ø420 | — |

### Enlarged view X (end ring section)

| Callout | Reads as | Model |
|---|---|---|
| 31 | tab top length from its back edge to the end face | u 544 → 575 |
| 10, 30° | lead-in at the tab end: 10 long at 30° | yes |
| 35 | ring width at the bore (u 540 → 575) [rev d, was 20.5] | 35 |
| (Ø316.9) | inside diameter at the ring's inner face = table 1 X 0 | 316.9 |
| (Ø272+0.52) | bore | 272 |
| R3 | tab back edge meets the outer contour | R3 |
| R1 | counterbore inner corner | R1 |
| CH 1x45° | bore edge at the counterbore floor | CH 1 |
| CH 5x45° | bore edge at the ring's inner face | CH 5 |

### Enlarged view Y (lug / skirt / dome joint)

| Callout | Reads as | Model |
|---|---|---|
| R3 | lug back face (Y) meets the skirt outside | R3 |
| 5° | skirt underside taper | 5° |
| R6 | skirt underside meets the dome | R6 |
| (R195) | skirt inner radius at the joint | 195 |

### Section B'-B' (plane 180° / 15°, between tabs)

| Callout | Reads as | Model |
|---|---|---|
| 11−0.27 | lug / skirt front plate thickness u 12 → 23 | 11 |
| (12) | apex → front face | 12 |
| 17±0.1 | Y (u 23) → shoulder (u 40) | 17 |
| 18±0.2 | dome wall on the axis (R280 − R262) | 18 |
| R280, R262 | dome outside / inside, centre u = 280 | yes |
| 262 | apex → centre of R262 measured from the inside apex (R262) | yes |
| 31.2 | the dome arcs' centre is 31.2 off the axis (toroidal dome) | 31.2 |
| R42 | inside knuckle, dome → Ø400 bore | R42 |
| R6 | outside: dome → shoulder face u 40 | R6 |
| (60) | apex → where the dome meets the body outside (ref.) | ~ |
| Ø314.4 | outer contour at the end face (between tabs) [rev f] | 314.4 |
| X / d box, X1 / D1 box | table datums: X from the ring inner face (u 540), X1 from the end face (u 575) | yes |

### Contour tables (cubic spline)

Table 1 — inside, X from u = 540 toward the dome, d = inside diameter:
X 0, 20, 40, 80, 120, 160, 200, 213 → d 316.9, 330.7, 343.4, 365.4, 382.8, 394.3, 399.6, 400.0.

Table 2 — outside, X1 from the end face u = 575, D1 = outside diameter:
X1 15, 38, 55, 77, 115, 155, 195, 235, 248 → D1 324.6, 340.2, 351.8, 365.6, 386.0, 403.2, 414.0, **419.8**, 420.0.
(Faint on the scan; read cell by cell with contrast stretch. 351.8 not 354.8 — only 351.8 gives a smooth slope.)
Plus Ø314.4 at X1 = 0 (section B-B).

### End view (sheet 1, from the ring end)

| Callout | Reads as | Model |
|---|---|---|
| 180°, 0° | top / bottom; note 4: punch 0° and 180° | — |
| 140°, 220° | lug centres | yes |
| 37°, 323° | edges of the tabs nearest 0° | tab edges |
| 40 min | tab width | 40 |
| R25 max | tab-to-base blend | R25 |
| 98°, 262° | where the skirt meets the body (ref. from the end view) | from geometry |
| Ø285 | 8 x M10-7H PCD on the counterbore floor | yes |
| Ø295 | 8 x M8-7H PCD | yes |
| 45° | hole spacing | 45° |
| 20° | view K direction: 20° below horizontal → K cut at 70° | 70° |
| 15° | B-B lower half plane | — |
| Ø342 −0.062/−0.202 | tabs | yes |
| ⌖ 0.25 Ⓜ Y Ⓜ, U | position tolerance; datum U | — |

### Small views (sheet 1)

| View | Callout | Model |
|---|---|---|
| S | 8 holes M10-7H on PCD 285, ⌖Ø0.25ⓂZⓂ, thread 11 min, drill 15 max (from the counterbore floor) | Ø8.5 x 15 |
| R | 8 holes M8-7H on PCD 295, ⌖Ø0.4ⓂZⓂ, thread 8 min, drill 12 max; 15.5±0.2 | Ø6.8 x 12 |
| K | 1 cut, 20±0.2 wide x 10 deep [rev b: was 5] | yes |
| C'-C' | pin hole Ø8+0.2 x 8±0.2 deep, CH 1x45° | yes |
| Q | 1 cut 18±0.2 wide x 1.5±0.1 deep, R0.5 | yes |

### Notes

1. All sharp edges and burrs removed → every edge broken (R0.5).
2. Unspecified chamfer 0.5 x 45° → modelled as the R0.5 break (reported as a mismatch of form).
3. Heat treatment: UTS 1080 MPa min, 0.2% proof 1000 MPa min, elongation 10 % min, Izod 30 J/cm² min.
4. 0° and 180° punched on the casing.

Revisions sheet 1: a external contour per RF dwg; b view K depth 5 → 10; c A-A (Ø396) added, 575 tol ±0.6;
d view X 20.5 removed, 35 added; e B-B (Ø396) removed; f Ø314.4 was Ø314−0.5.

## Sheet 2

### View in direction of arrow T (flange face; centre = FC; body axis 20 below)

| Callout | Reads as | Model |
|---|---|---|
| R227−0.3 | lug ends about FC | yes |
| R190±0.5 | skirt outside about FC | yes |
| R185±0.5 | radius about FC of the 2 x M4x10 holes [rev c] | yes |
| 20±0.1 | FC ↔ body axis | 20 |
| 62±0.2, 16±0.5 | a 62-wide flat region on the right: from 46 above to 16 below the body axis | notch |
| 103±0.2, 85±0.2 | centres of the dome-hole PCDs, above the body axis | yes |
| Ø215±0.2, Ø179±0.2 (about the 103 centre), Ø212±0.2, Ø248±0.2 (about the 85 centre) | 4 x M4x7 deep, "at shown PCDs", 35° each side of vertical [rev b: angle 35°] | yes |
| 65±0.3 | lug width | 65 |
| 50±0.3, (40°) | lug: plate extent from the skirt / lug side angle (ref.) | ~ |
| R10 | lug roots (also view M) | R10 |
| 4 x M10-7H 17 deep on 420 PCD, ⌖Ø0.25Ⓜ | on FC, 2 pairs: 76° between the pair bisectors (±38°), 60 (typ) between holes of a pair → ±29.8° / ±46.2° | yes |
| 2 x M10x17 deep on 410 PCD, ⌖Ø0.4Ⓜ | on FC at 20° below horizontal (±70°) [rev a: 60° & 20°] | yes |
| 60°, 60° | slots at ±60° from bottom about FC | yes |
| D-D, N-N, M | section / view marks | — |

### Left end view (sheet 2)

| Callout | Reads as | Model |
|---|---|---|
| R217 | PCR of the lug holes, about FC | 217 |
| 41°15' | Ø12.5 lug holes from vertical about FC | yes |
| 45°, 37.5° | M10 lug-hole angles (left / right lug) | yes |
| Ø402±0.5, 15° | 2 x M4x7 deep on PCD 402, 15° above horizontal | yes |
| Ø366±0.5 | 2 x M4x7 deep on PCD 366 | yes |
| Ø370±0.3 | 2 x M4-7H on PCD 370 (section H-H) | yes |
| 15±0.2 (typ) | slot width | 15 |
| R5 (typ), 38°, 10° | cut-out at the right (section F-F) | ~ |
| 60°, 60° | slot angles | yes |

### Sections and view M (sheet 2)

| Section | Callouts | Model |
|---|---|---|
| H-H | 2 x M4-7H on PCD 370±0.3, thread 7 min, drill 10 max, CH 0.5x45°, normal to the dome | Ø3.3 x 10 |
| G-G | 2 holes M10-7H on PCR 217 ⌖Ø0.4Ⓜ, CH 1.6x45° | Ø8.5 through lug |
| D-D | 20±0.2, R5, 45° | slot |
| E-E | R6, 12 | groove 12 wide, R6 |
| J-J | 2 holes Ø12.5+0.18 on PCR 217 ⌖Ø0.25ⓂUⓂ; 1 x M6-7H on PCD 402±0.5, thread 11 min, drill 15 max, CH 1x45°; (R195); "centres of Ø12.5 and M6 holes are different" | yes |
| N-N | M10 holes: thread 17 min, drill 21 max, CH 0.5x45° | Ø8.5 x 21 |
| F-F | 15±0.2, R2, 45° | ~ |
| M | lug seen from M: R10 roots | R10 |

Revisions sheet 2: a 60° & 20° introduced; b angle changed to 35°; c two tapped holes M4x10 deep added.

## How it was read (repeat it this way)

- Extract the scans: the PDF holds two `/DCTDecode` image streams — write them out as page1.jpg / page2.jpg
  (page 2 is upside down: rotate 180°).
- Per view, find centre and px/mm from two known dimensions (A-A / B-B 1.50 px/mm; sheet-1 end view 1.781;
  view T 2.208; sheet-2 left view 2.22), then overlay a mm grid with candidate circles (R210 about the axis,
  R227 / R190 about FC, …) and see which one the drawn line follows.
- Unwrap round views into θ-versus-r strips: the four Ø342 tabs and the lug sectors appear as plateaus.
- Scripts (kept in `.claude/skills/bnc-arc-project/scripts/drawing/`): `extract-pdf-scans.cjs`, `crop.cjs`, `probe.cjs` (dark runs along a row/column/ray),
  `grid.cjs` (mm grid overlay), `unwrap.cjs` (polar unwrap).

## Still uncertain (say so in the report)

- The exact plan shape of the right-side flat (62±0.2 / 16±0.5) and the right cut-out (R5 typ, 38°, 10°, F-F);
  the slot length (D-D 20±0.2) and E-E (R6, 12). Built from the best reading, reported "unclear".
- The four dome M4x7 holes: PCD centres 103 / 85 above the axis are clear; their angular positions (35° each side
  of vertical) are read from leader lines, not from the hole marks.
- 15.5±0.2 in view R (taken as the M8 hole's distance from the counterbore wall).
