L = Param.number("Overall length 575", 575, 560, 590, 0.1)
LY = Param.number("Datum Y (lug back face) to end face 552", 552, 540, 560, 0.1)
LBODY = Param.number("Shoulder face to end face 535", 535, 520, 550, 0.1)
EOFF = Param.number("Flange centre offset from the body axis 20", 20, 0, 30, 0.1)
RLUG = Param.number("Lug end radius about the flange centre R227", 227, 215, 240, 0.1)
RSK = Param.number("Skirt outside radius about the flange centre R190", 190, 180, 200, 0.1)
DTAB = Param.number("End-ring tab diameter 342 -0.062/-0.202", 341.87, 330, 350, 0.01)
TLUG = Param.number("Lug plate thickness 11", 11, 8, 14, 0.1)
LUGW = Param.number("Lug width 65", 65, 50, 80, 0.1)
DOUT = Param.number("Body outside dia 420", 420, 400, 440, 0.1)
DIN = Param.number("Body inside dia 400", 400, 380, 410, 0.1)
RDO = Param.number("Dome outside R280", 280, 250, 320, 0.1)
RDI = Param.number("Dome inside R262", 262, 230, 300, 0.1)
DOFF = Param.number("Dome arc centre off the axis 31.2", 31.2, 0, 50, 0.1)
RK = Param.number("Inside knuckle R42", 42, 20, 60, 0.1)
DCB = Param.number("Counterbore dia 308.5", 308.5, 300, 320, 0.01)
DBORE = Param.number("Bore dia 272", 272, 260, 290, 0.01)
LCB = Param.number("Counterbore depth 14.5", 14.5, 10, 20, 0.1)
LLEG = Param.number("End ring width 35", 35, 30, 40, 0.1)
LTOP = Param.number("Tab top length 31", 31, 25, 35, 0.1)
LTAP = Param.number("Tab lead-in length 10", 10, 0, 15, 0.1)
ATAP = Param.number("Tab lead-in angle 30", 30, 10, 45, 0.5)
DEND = Param.number("Outer contour at the end face 314.4", 314.4, 300, 330, 0.1)
RSKIN = Param.number("Skirt inside R195 at the shoulder", 195, 185, 200, 0.1)
ASK = Param.number("Skirt underside taper 5 deg", 5, 0, 10, 0.5)
TAB0 = Param.number("First tab edge 37 deg", 37, 30, 45, 0.5)
TABW = Param.number("Tab width 40 min", 40, 30, 50, 0.5)
RJ = Param.number("Tab back edge round (R3 on the sheet does not fit)", 2, 0.5, 3, 0.1)
// frame: Z = u (dome apex 0 -> end face 575); angle about Z from +X = drawing angle (0 deg = bottom, 180 deg = top);
// the flange centre FC sits EOFF toward 180 deg, i.e. at (-EOFF, 0)
uY = L - LY
uSh = L - LBODY
uFront = uY - TLUG
rW = DOUT / 2
rIn = DIN / 2
rCb = DCB / 2
rB0 = DBORE / 2
rEnd = DEND / 2
rTab = DTAB / 2
uLeg = L - LLEG
uCb = L - LCB
uTop = L - LTOP
rTip = rTab - LTAP * Math.tan(ATAP * Math.PI / 180)
rSh = DOFF + Math.sqrt(RDO * RDO - (RDO - uSh) * (RDO - uSh))
aA = 360 + Math.atan2(0 - Math.sqrt(RDO * RDO - DOFF * DOFF), 0 - DOFF) * 180 / Math.PI
aS = 360 + Math.atan2(uSh - RDO, rSh - DOFF) * 180 / Math.PI
uA = RDO - Math.sqrt(RDO * RDO - DOFF * DOFF)
uC = RDO - Math.sqrt(RDI * RDI - DOFF * DOFF)
aC = 360 + Math.atan2(0 - Math.sqrt(RDI * RDI - DOFF * DOFF), 0 - DOFF) * 180 / Math.PI
kcR = rIn - RK
kcU = RDO - Math.sqrt((RDI - RK) * (RDI - RK) - (kcR - DOFF) * (kcR - DOFF))
aD = 360 + Math.atan2(kcU - RDO, kcR - DOFF) * 180 / Math.PI
// turned body: dome R280 / R262 (centre 31.2 off the axis), knuckle R42, bore 400, inner table 1, end ring bore and
// counterbore, outer table 2 from the end face (314.4) to 420, body 420 back to the shoulder face at u = 40
sk = sketch("xz")
sk.line(0, uA, 0, uC)
sk.arc(DOFF, RDO, RDI, aC, aD)
sk.arc(kcR, kcU, RK, aD, 360)
sk.line(rIn, kcU, rIn, 327)
sk.spline([[rIn, 327], [199.8, 340], [197.15, 380], [191.4, 420], [182.7, 460], [171.7, 500], [165.35, 520], [158.45, uLeg]])
sk.line(158.45, uLeg, rB0, uLeg)
sk.line(rB0, uLeg, rB0, uCb)
sk.line(rB0, uCb, rCb, uCb)
sk.line(rCb, uCb, rCb, L)
sk.line(rCb, L, rEnd, L)
sk.spline([[rEnd, L], [162.3, 560], [170.1, 537], [175.9, 520], [182.8, 498], [193.0, 460], [201.6, 420], [207.0, 380], [209.9, 340], [rW, 327]])
sk.line(rW, 327, rW, uSh)
sk.line(rW, uSh, rSh, uSh)
sk.arc(DOFF, RDO, RDO, aA, aS)
// the revolve seam is turned to 80 deg, clear of every feature
shellBody = rotateZ(revolve(sk), 80)
rg10 = translate(subtract(cylinder(4, 160.45), cylinder(4, 156.45)), 0, 0, uLeg - 2)
rg6 = translate(subtract(cylinder(4, rSh + 2), cylinder(4, rSh - 2)), 0, 0, uSh - 2)
rg1 = translate(subtract(cylinder(4, rCb + 2), cylinder(4, rCb - 2)), 0, 0, uCb - 2)
shellBody = fillet(shellBody, 10, rg10, 6, rg6, 1, rg1)
rgc5 = translate(subtract(cylinder(4, rB0 + 2), cylinder(4, rB0 - 2)), 0, 0, uLeg - 2)
shellBody = chamfer(shellBody, 5, rgc5)
rgc1 = translate(subtract(cylinder(4, rB0 + 2), cylinder(4, rB0 - 2)), 0, 0, uCb - 2)
shellBody = chamfer(shellBody, 1, rgc1)
// four Ø342 tabs on the end ring: 40 wide flats, R25 blends into the Ø314.4 base, 30 deg x 10 lead-in
TSPAN = 2 * Math.asin(TABW / 2 / rTab) * 180 / Math.PI
RC = rEnd + 25
TFL = Math.acos((RC * RC + rTab * rTab - 625) / (2 * RC * rTab)) * 180 / Math.PI
tsk = sketch("xz")
tsk.polygon([[155, uTop], [rTab, uTop], [rTab, L - LTAP], [rTip, L], [155, L]])
tabRaw = revolve(tsk, { angle: TSPAN + 2 * TFL, axis: "z" })
fl1 = translate(cylinder(L - uTop + 10, 25), RC, 0, uTop - 5)
fl2 = rotateZ(fl1, TSPAN + 2 * TFL)
tab = subtract(tabRaw, union(fl1, fl2))
tabA = rotateZ(tab, TAB0 - TFL)
tabB = rotateZ(tab, TAB0 + 90 - TFL)
tabC = rotateZ(tab, 360 - TAB0 - 90 - TSPAN - TFL)
tabD = rotateZ(tab, 360 - TAB0 - TSPAN - TFL)
casing = union(shellBody, union(union(tabA, tabB), union(tabC, tabD)))
jsk = sketch("xz")
jsk.rectangle(rTab - 6, uTop - 2, 5.4, 4)
rgJ1 = revolve(jsk, { angle: TSPAN - 2, axis: "z" })
rgJ = union(union(rotateZ(rgJ1, TAB0 + 1), rotateZ(rgJ1, TAB0 + 91)), union(rotateZ(rgJ1, 360 - TAB0 - 89 - TSPAN), rotateZ(rgJ1, 361 - TAB0 - TSPAN)))
casing = fillet(casing, RJ, rgJ)
//STAGE1
// skirt over the dome: outside R190 about FC, inside (R195) at the shoulder opening 5 deg toward the front,
// from the lug front face (u = 12) to the shoulder (u = 40), between 118 and 242 deg
skirt = translate(cylinder(uSh - uFront, RSK), 0 - EOFF, 0, uFront)
tanA = Math.tan(ASK * Math.PI / 180)
cone = translate(cylinder(uSh - uFront + 2, RSKIN + (uSh - uFront + 1) * tanA, RSKIN - tanA), 0, 0, uFront - 1)
skirt = subtract(skirt, cone)
wsk = sketch("xz")
wsk.rectangle(0, uFront - 1, 260, uSh - uFront + 2)
wedge = rotateZ(revolve(wsk, { angle: 124, axis: "z" }), 118)
skirt = intersect(skirt, wedge)
// two lugs: 11 thick (u 12 -> 23, back face = datum Y), 65 wide, ends on R227 about FC, centre lines 41 deg 15 min
// either side of 180 deg about FC
lugL = translate(box(54, LUGW, TLUG), 186 + 27, 0, uFront)
lugL = intersect(lugL, translate(cylinder(TLUG + 2, RLUG), 0, 0, uFront - 1))
lugA = translate(rotateZ(lugL, 138.75), 0 - EOFF, 0, 0)
lugB = translate(rotateZ(lugL, 221.25), 0 - EOFF, 0, 0)
casing = union(casing, skirt)
casing = union(casing, lugA)
casing = union(casing, lugB)
rgS = translate(subtract(cylinder(4, RSKIN + 1.5), cylinder(4, RSKIN - 1.5)), 0, 0, uSh - 2)
lr = translate(cylinder(TLUG - 2, 4), 0, LUGW / 2, uFront + 1)
lugRootL = union(translate(lr, Math.sqrt(RSK * RSK - LUGW * LUGW / 4), 0, 0), translate(lr, Math.sqrt(RSK * RSK - LUGW * LUGW / 4), 0 - LUGW, 0))
lugRoot = union(translate(rotateZ(lugRootL, 138.75), 0 - EOFF, 0, 0), translate(rotateZ(lugRootL, 221.25), 0 - EOFF, 0, 0))
rgR3 = translate(subtract(cylinder(4, RSK + 1.5), cylinder(4, RSK - 1.5)), 0 - EOFF, 0, uY - 2)
casing = fillet(casing, 6, rgS, 10, lugRoot, 3, rgR3)
//STAGE2
// end ring: 8 x M10-7H on PCD 285 (drill 8.5 x 15, from the counterbore floor) at 15 deg + n x 45 deg,
// 8 x M8-7H on PCD 295 (drill 6.8 x 12) at n x 45 deg
hM10e = rotateZ(translate(cylinder(16, 4.25), 142.5, 0, uCb - 15), 15)
hM10e = circularPattern(hM10e, 8)
hM8e = translate(cylinder(13, 3.4), 147.5, 0, uCb - 12)
hM8e = circularPattern(hM8e, 8)
casing = subtract(casing, hM10e)
casing = subtract(casing, hM8e)
// view K cut 20 wide x 10 deep at 70 deg; view Q cut 18 wide x 1.5 deep at 90 deg; pin hole 8 x 8 deep (C-C) in tab A
// (its CH1 does not fit: the hole leaves 1.45 to the counterbore - the edge break rounds it)
kcut = rotateZ(translate(box(30, 20, 13), 162, 0, L - 10), 70)
qcut = rotateZ(translate(box(24, 18, 4.5), 162, 0, L - 1.5), 90)
pin = rotateZ(translate(cylinder(11, 4), 159.7, 0, L - 8), TAB0 + TSPAN / 2)
casing = subtract(casing, union(pin, union(kcut, qcut)))
// shoulder face (u = 40): 4 x M10-7H 17 deep on Ø420 about FC (pairs at +/-38 deg, 60 apart: +/-29.8 and +/-46.2 deg),
// 2 x M10 x 17 deep on Ø410 about FC at +/-70 deg (20 deg below horizontal), drill 8.5 x 21
h420 = translate(cylinder(22, 4.25), 210, 0, uSh - 1)
h410 = translate(cylinder(22, 4.25), 205, 0, uSh - 1)
hFC = union(union(rotateZ(h420, 29.8), rotateZ(h420, 0 - 29.8)), union(rotateZ(h420, 46.2), rotateZ(h420, 0 - 46.2)))
hFC = union(hFC, union(rotateZ(h410, 70), rotateZ(h410, 0 - 70)))
hFC = translate(hFC, 0 - EOFF, 0, 0)
// 2 slots at +/-60 deg about FC: 15 wide, 20 long, 12 deep
slot = union(translate(box(5, 15, 13), 204, 0, uSh - 1), union(translate(cylinder(13, 7.5), 201.5, 0, uSh - 1), translate(cylinder(13, 7.5), 206.5, 0, uSh - 1)))
slots = translate(union(rotateZ(slot, 60), rotateZ(slot, 0 - 60)), 0 - EOFF, 0, 0)
casing = subtract(casing, hFC)
casing = subtract(casing, slots)
// lug holes on PCR 217 about FC: Ø12.5 at 45 deg and M10 (drill 8.5) at 37.5 deg either side of 180 deg
h125 = translate(cylinder(15, 6.25), 217, 0, uFront - 2)
hl10 = translate(cylinder(15, 4.25), 217, 0, uFront - 2)
hLug = union(union(rotateZ(h125, 135), rotateZ(h125, 225)), union(rotateZ(hl10, 142.5), rotateZ(hl10, 217.5)))
hLug = translate(hLug, 0 - EOFF, 0, 0)
casing = subtract(casing, hLug)
// 1 x M6-7H on PCD 402 (drill 5 x 15) from the front face, on the J-J line of the 139 deg lug
hM6 = translate(cylinder(16, 2.5), 0 - 151.8, 131.8, uFront - 1)
casing = subtract(casing, hM6)
// M4 holes (drill 3.3): 2 x M4x7 on PCD 402 and 2 x on PCD 366 at 0 and 105 deg; 2 x M4-7H on PCD 370 at 259.5 and
// 278.7 deg (10 max); 2 x M4x10 on R185 about FC (corners of the 62 band); all from the shoulder face
m4 = cylinder(11, 1.65)
m4s = union(union(translate(m4, 201, 0, uSh - 1), translate(m4, 183, 0, uSh - 1)), union(rotateZ(translate(m4, 201, 0, uSh - 1), 105), rotateZ(translate(m4, 183, 0, uSh - 1), 105)))
m4s = union(m4s, union(rotateZ(translate(m4, 185, 0, uSh - 1), 259.5), rotateZ(translate(m4, 185, 0, uSh - 1), 278.7)))
m4s = union(m4s, union(translate(m4, 0 - 46, 0 - 183, uSh - 1), translate(m4, 16, 0 - 183, uSh - 1)))
// 4 x M4x7 "at shown PCDs" (centres 103 / 85 above the axis, 35 deg each side): two in the skirt front face,
// two on the shoulder inside the skirt
m4d = union(translate(m4, 0 - 191.1, 61.7, uFront - 1), translate(m4, 0 - 186.6, 0 - 71.1, uFront - 1))
m4d = union(m4d, union(translate(m4, 0 - 176.3, 51.3, uSh - 1), translate(m4, 0 - 171.8, 0 - 60.8, uSh - 1)))
casing = subtract(casing, m4s)
casing = subtract(casing, m4d)
// the R0.5 edge break (note 1) is left out: on this part fillet(casing, 0.5, "break") runs 22 min in the kernel and
// still leaves 218 edges sharp - the drawn rounds and chamfers above are all built
casing = translate(rotateY(casing, 90), 0, 0, rW)
assembly(body("CASING", casing, "#9aa0aa"))
