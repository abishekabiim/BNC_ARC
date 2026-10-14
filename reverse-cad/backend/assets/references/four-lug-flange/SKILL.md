# four-lug-flange — 4-lug flange / hub plate from a dimensioned 2D drawing

Parts: 1 (single body `fourLugFlangeCastalu`)
File: `cad/four-lug-flange.dsl` — push as-is to `POST /api/preview`.

Aliases a user might type: "four lug flange", "4 lug flange", "flange plate with 4 holes",
"lug flange R45", "hub plate with lugs", "flange drawing".

## Source
Request #7 (2026-09-04): user attached a 2D AutoCAD-style drawing (front view, dimensioned,
plus an undimensioned copy) and asked "create a 3D model of this image".

## Dimensions read off the drawing (mm)
| Feature | Value |
|---|---|
| Boss / ring outer radius | R45 |
| Central bore | R27.5 |
| Lug outer radius | R18 (4 lugs) |
| Lug hole | R10 (4 holes, through) |
| Lug pitch radius | 60 (the two "60" diagonal dims, centre → lug centre) |
| Lug angle | ±30° from the vertical centreline (top and bottom pairs) |
| Neck between the two top / two bottom lugs | R17, concave, tangent to both lugs (centre derives to (0, ±70)) |
| Fillet lug ↔ ring, outer side | R5 (4 places, centre at radius 50, 21.8° off the lug direction) |
| Radial slots on the boss face | 8 wide, 6 places at 0°, 60°, 120°, 180°, 240°, 300°, from bore edge to R45 |

Not on the drawing (assumed, stated to the user): plate thickness 10, boss (R27.5–R45 ring)
raised to 16 — the R45 circle is drawn continuous through the web regions, which reads as a
step; slot depth 3. No material / mass in the drawing.

## How it is built
The plan-view outline is ONE closed sketch of 13 tangent arcs (ring arcs, R5 fillets, R18 lugs,
R17 necks) whose centres and angles are computed in the DSL with `Math.*` from the Params, then
`loft`ed between z=0 and z=T (extrude would give an open shell). Boss cylinder unioned, bore and
4 lug holes subtracted (tools overshoot both faces), 6 slots subtracted via `circularPattern`.
All arcs are written CCW from a1 to a2 (OCCT `GC_MakeArcOfCircle(circ, a1, a2, true)`).

Verified with `mcp-server: npx tsx src/build-cli.ts <dsl>`: 1 coloured part, 2118 triangles,
bbox x[-48, 48] y[-70, 70] z[0, 16] = drawing extents (60·sin30 + 18 = 48; 60·cos30 + 18 = 69.96).

## Revision history
- 2026-09-04 r1 — first build from the drawing; pushed once, request #7 done. Bug-free as far as
  checked; `validate_cad`'s "Solids" is a primitive-leaf count, not a body count — use build-cli
  for the real bbox.
