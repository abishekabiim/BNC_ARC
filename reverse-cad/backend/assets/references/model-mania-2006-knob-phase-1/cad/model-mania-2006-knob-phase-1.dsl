// Model Mania 2006 - KNOB, phase 1.  Origin on the hub axis at the base; the handle runs along -X.
// Every callout of the drawing is a parameter or follows from one; the build was measured against each of
// them in the CAD kernel (SKILL.md, 2026-10-09). The only sharp edge of the part is its outer base edge.
// Written the way the part is modelled by hand, so that it exports as a short parametric tree: a body
// (dome, the ridge as three Revolutions, one cut at the base, the R4) minus a cavity body (the same
// four Revolutions 4 in, the boss ring and the ribs cut out of it, the R1 on every edge).
L = Param.number("Overall length 92", 92, 80, 110)
RD = Param.number("Dome radius R30", 30, 24, 40)
RR = Param.number("Ridge radius R32", 32, 26, 42)
HW = Param.number("Handle width 32", 32, 20, 40)
RE = Param.number("Handle end radius R20", 20, 10, 28)
RC = Param.number("Outside fillets 2X R4", 4, 1, 6)
T = Param.number("Wall thickness 4", 4, 2, 6)
BD = Param.number("Boss bore dia 12", 12, 6, 16)
RT = Param.number("Rib thickness 3X 4", 4, 2, 6)
RZ = Param.number("Rib recess 4", 4, 0, 8)
RF = Param.number("Inside fillets R1", 1, 0.2, 1.5)
// The ridge is ONE section - an R32 arc across the 32 width, its two corners rounded R4 - carried along
// the side view's outline: R32 about the hub axis, the tangent arc "R", then R20 down to the tip.
// "R" follows from tangency to both: 92.667. Each arc of the outline is a Revolution of the section about
// that arc's own centre, through that arc's angle: A (R32) 90 degrees, B ("R") 33.4, C (R20) 56.6.
XE = L - RR - RE
RTOP = (XE * XE + RR * RR - RE * RE) / (2 * (RR - RE))
ZB = RR - RTOP
HY = HW / 2
UX = 0 - XE / (RTOP - RE)
UZ = (0 - ZB) / (RTOP - RE)
OB = RTOP - RR
OC = RE - RR
TB = Math.atan2(0 - UX, UZ) * 180 / Math.PI
TC = 90 - TB
EO = Math.sqrt((RR - RC) * (RR - RC) - (HY - RC) * (HY - RC))
AO = Math.atan2(HY - RC, EO) * 180 / Math.PI
// A: about the hub axis, from straight up round to the far end at the base
skA = sketch("yz")
skA.line(HY, 0, HY, EO)
skA.arc(HY - RC, EO, RC, 0, 90 - AO)
skA.arc(0, 0, RR, 90 - AO, 90 + AO)
skA.arc(RC - HY, EO, RC, 90 + AO, 180)
skA.line(0 - HY, EO, 0 - HY, 0)
skA.line(0 - HY, 0, HY, 0)
ridgeA = revolve(skA, { angle: 90, axis: "y" })
// B: about the centre of "R", 60.667 below the base, from straight up towards the handle
skB = sketch("yz")
skB.line(HY, 0, HY, OB + EO)
skB.arc(HY - RC, OB + EO, RC, 0, 90 - AO)
skB.arc(0, OB, RR, 90 - AO, 90 + AO)
skB.arc(RC - HY, OB + EO, RC, 90 + AO, 180)
skB.line(0 - HY, OB + EO, 0 - HY, 0)
skB.line(0 - HY, 0, HY, 0)
ridgeB = revolve(skB, { angle: 0 - TB, axis: "y" })
ridgeB = translate(ridgeB, 0, 0, ZB)
// C: about the centre of R20, on the base, from the tip up to where it meets B
skC = sketch("xy")
skC.line(0, HY, 0 - OC - EO, HY)
skC.arc(0 - OC - EO, HY - RC, RC, 90, 180 - AO)
skC.arc(0 - OC, 0, RR, 180 - AO, 180 + AO)
skC.arc(0 - OC - EO, RC - HY, RC, 180 + AO, 270)
skC.line(0 - OC - EO, 0 - HY, 0, 0 - HY)
skC.line(0, 0 - HY, 0, HY)
ridgeC = revolve(skC, { angle: TC, axis: "y" })
ridgeC = translate(ridgeC, 0 - XE, 0, 0)
skD = sketch("xz")
skD.line(0, 0, RD, 0)
skD.arc(0, 0, RD, 0, 90)
skD.line(0, RD, 0, 0)
dome = revolve(skD, { axis: "z" })
outer = union(dome, ridgeA)
outer = union(outer, ridgeB)
outer = union(outer, ridgeC)
// B is turned about a centre below the base: what of it lies under the base plane is cut away
outer = subtract(outer, translate(box(400, 400, 100), 0, 0, -100))
// 2X R4: where the ridge runs into the dome (the base edge stays sharp - it lies below the region)
aboveBase = translate(box(200, 200, 80), 0, 0, 1)
outer = fillet(outer, RC, aboveBase)
// The cavity: every outside surface 4 in. The ridge's R4 corners come to a sharp corner inside, which the
// drawing rounds R1 like every inside edge; the R4 at the dome becomes R8.
RI = RR - T
IY = HY - T
EI = Math.sqrt((RI - RF) * (RI - RF) - (IY - RF) * (IY - RF))
AI = Math.atan2(IY - RF, EI) * 180 / Math.PI
ikA = sketch("yz")
ikA.line(IY, 0, IY, EI)
ikA.arc(IY - RF, EI, RF, 0, 90 - AI)
ikA.arc(0, 0, RI, 90 - AI, 90 + AI)
ikA.arc(RF - IY, EI, RF, 90 + AI, 180)
ikA.line(0 - IY, EI, 0 - IY, 0)
ikA.line(0 - IY, 0, IY, 0)
voidA = revolve(ikA, { angle: 98, axis: "y" })
ikB = sketch("yz")
// (it starts a whole number of millimetres out from that centre, a little below the base: no need to turn the full wedge)
B0 = Math.floor(OB - T)
ikB.line(IY, B0, IY, OB + EI)
ikB.arc(IY - RF, OB + EI, RF, 0, 90 - AI)
ikB.arc(0, OB, RI, 90 - AI, 90 + AI)
ikB.arc(RF - IY, OB + EI, RF, 90 + AI, 180)
ikB.line(0 - IY, OB + EI, 0 - IY, B0)
ikB.line(0 - IY, B0, IY, B0)
voidB = revolve(ikB, { angle: 0 - TB, axis: "y" })
voidB = translate(voidB, 0, 0, ZB)
ikC = sketch("xy")
ikC.line(0, IY, 0 - OC - EI, IY)
ikC.arc(0 - OC - EI, IY - RF, RF, 90, 180 - AI)
ikC.arc(0 - OC, 0, RI, 180 - AI, 180 + AI)
ikC.arc(0 - OC - EI, RF - IY, RF, 180 + AI, 270)
ikC.line(0 - OC - EI, 0 - IY, 0, 0 - IY)
ikC.line(0, 0 - IY, 0, IY)
voidC = revolve(ikC, { angle: TC, axis: "y" })
voidC = translate(voidC, 0 - XE, 0, 0)
hollow = union(sphere(RD - T), voidA)
hollow = union(hollow, voidB)
hollow = union(hollow, voidC)
// (it reaches 2 below the base, so that its walls cross the base plane and do not end on it)
hollow = subtract(hollow, translate(box(400, 400, 100), 0, 0, -102))
hollow = fillet(hollow, RC + T, aboveBase)
// The boss (dia 12 bore, 4 wall) and the three ribs, 4 thick at 120 degrees, start 4 above the base and run
// up into the wall. They are taken OUT of the cavity - so they end at its surface and never reach the outside.
skR = sketch("xz")
skR.polygon([[BD / 2, RZ], [BD / 2 + T, RZ], [BD / 2 + T, RZ + 80], [BD / 2, RZ + 80]])
hollow = subtract(hollow, revolve(skR, { axis: "z" }))
rib = translate(box(60 - BD / 2, RT, 80), 30 + BD / 4, 0, RZ)
hollow = subtract(hollow, circularPattern(rib, 3, 360))
// Under the part the cavity is open: a slab below the base makes its rim an edge like the others.
hollow = union(hollow, translate(box(240, 160, 20), -14, 0, -20))
// ALL EDGES ON THE INSIDE: R1 - the rim, under the boss and the ribs, where the ribs meet boss, wall and ceiling,
// and the blind end of the bore. One of them cannot be R1: round the boss's root the ceiling is 1.41 wide between
// the boss and the channel's own R1 corner, and R1 in that 69 degree corner needs 1.45 - it is made at 0.9 x R,
// in the same operation as its neighbours (made before or after them, the kernel cannot join the two).
partSpace = translate(box(130, 90, 70), -14, 0, -0.5)
bossRoot = subtract(translate(cylinder(8, BD / 2 + T + 0.6), 0, 0, RR - T - 6.5), translate(cylinder(10, BD / 2 + T / 2), 0, 0, RR - T - 7.5))
hollow = fillet(hollow, RF, partSpace, RF * 0.9, bossRoot)
knob = subtract(outer, hollow)
knob = color(knob, "#d9b65a", "knob")
knob
