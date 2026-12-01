T = Param.number("Sheet thickness 2 (SPFH 590)", 2, 1, 4, 0.1)
RB = Param.number("Rim inside bend R2", 2, 1, 6, 0.1)
H = Param.number("Overall height 7", 7, 5, 15, 0.1)
W = Param.number("Overall length 265", 265, 200, 320, 0.5)
D = Param.number("Overall width 134.8", 134.8, 100, 160, 0.1)
CW = Param.number("Corner chamfer run 31", 31, 10, 50, 0.5)
ANG = Param.number("Corner chamfer angle 33.7", 33.7, 20, 60, 0.1)
RC = Param.number("Plan corners R12", 12, 6, 20, 0.5)
HB = Param.number("Emboss top height 4", 4, 3, 6, 0.1)
HS = Param.number("Slot emboss top height 4.5", 4.5, 3, 6, 0.1)
SX1 = Param.number("Slot column from left edge 50", 50, 30, 80, 0.5)
SXP = Param.number("Slot column pitch 165", 165, 120, 200, 0.5)
SY1 = Param.number("Lower slot from bottom edge 39", 39, 25, 60, 0.5)
SYP = Param.number("Slot pitch 67", 67, 50, 90, 0.5)
HYO = Param.number("Hole above lower slot 33.6", 33.6, 20, 50, 0.1)
SLL = Param.number("Slot length 15", 15, 8, 25, 0.5)
SLW = Param.number("Slot width 7", 7, 4, 12, 0.5)
SEL = Param.number("Slot emboss top length 27", 27, 18, 34, 0.5)
SEW = Param.number("Slot emboss top width 17", 17, 12, 22, 0.5)
SER = Param.number("Slot emboss wall run 4", 4, 2, 6, 0.5)
HET = Param.number("Hole emboss top dia 14.7", 14.7, 10, 20, 0.1)
HEF = Param.number("Hole emboss foot dia 21", 21, 16, 26, 0.1)
HD = Param.number("Hole dia 6.5", 6.5, 4, 10, 0.1)
SQW = Param.number("Square emboss width 85", 85, 60, 100, 0.5)
SQH = Param.number("Square emboss height 84", 84, 60, 100, 0.5)
SQR = Param.number("Square emboss foot corners R8", 8, 4, 12, 0.5)
SQRT = Param.number("Square opening corners R4", 4, 2, 8, 0.5)
SQB = Param.number("Square emboss from bottom edge 10", 10, 5, 20, 0.5)
RO = RB + T
S1 = 0.3826834
C1 = 0.9238795
S2 = 0.7071068
tb = Math.tan(ANG * Math.PI / 360)
tc = Math.tan((90 - ANG) * Math.PI / 360)
YC = D - CW / Math.tan(ANG * Math.PI / 180)
d0 = RO
d1 = RO - RO * S1
d2 = RO - RO * S2
d3 = RO - RO * C1
o0 = sketch("xy", 0)
o0.roundedPoly([[d0, d0, RC - d0], [W - d0, d0, RC - d0], [W - d0, YC - tb * d0, RC - d0], [W - CW - tc * d0, D - d0, RC - d0], [CW + tc * d0, D - d0, RC - d0], [d0, YC - tb * d0, RC - d0]])
o1 = sketch("xy", RO - RO * C1)
o1.roundedPoly([[d1, d1, RC - d1], [W - d1, d1, RC - d1], [W - d1, YC - tb * d1, RC - d1], [W - CW - tc * d1, D - d1, RC - d1], [CW + tc * d1, D - d1, RC - d1], [d1, YC - tb * d1, RC - d1]])
o2 = sketch("xy", RO - RO * S2)
o2.roundedPoly([[d2, d2, RC - d2], [W - d2, d2, RC - d2], [W - d2, YC - tb * d2, RC - d2], [W - CW - tc * d2, D - d2, RC - d2], [CW + tc * d2, D - d2, RC - d2], [d2, YC - tb * d2, RC - d2]])
o3 = sketch("xy", RO - RO * S1)
o3.roundedPoly([[d3, d3, RC - d3], [W - d3, d3, RC - d3], [W - d3, YC - tb * d3, RC - d3], [W - CW - tc * d3, D - d3, RC - d3], [CW + tc * d3, D - d3, RC - d3], [d3, YC - tb * d3, RC - d3]])
o4 = sketch("xy", RO)
o4.roundedPoly([[0, 0, RC], [W, 0, RC], [W, YC, RC], [W - CW, D, RC], [CW, D, RC], [0, YC, RC]])
o5 = sketch("xy", H)
o5.roundedPoly([[0, 0, RC], [W, 0, RC], [W, YC, RC], [W - CW, D, RC], [CW, D, RC], [0, YC, RC]])
e1 = RO - RB * S1
e2 = RO - RB * S2
e3 = RO - RB * C1
e4 = T
i0 = sketch("xy", T)
i0.roundedPoly([[d0, d0, RC - d0], [W - d0, d0, RC - d0], [W - d0, YC - tb * d0, RC - d0], [W - CW - tc * d0, D - d0, RC - d0], [CW + tc * d0, D - d0, RC - d0], [d0, YC - tb * d0, RC - d0]])
i1 = sketch("xy", RO - RB * C1)
i1.roundedPoly([[e1, e1, RC - e1], [W - e1, e1, RC - e1], [W - e1, YC - tb * e1, RC - e1], [W - CW - tc * e1, D - e1, RC - e1], [CW + tc * e1, D - e1, RC - e1], [e1, YC - tb * e1, RC - e1]])
i2 = sketch("xy", RO - RB * S2)
i2.roundedPoly([[e2, e2, RC - e2], [W - e2, e2, RC - e2], [W - e2, YC - tb * e2, RC - e2], [W - CW - tc * e2, D - e2, RC - e2], [CW + tc * e2, D - e2, RC - e2], [e2, YC - tb * e2, RC - e2]])
i3 = sketch("xy", RO - RB * S1)
i3.roundedPoly([[e3, e3, RC - e3], [W - e3, e3, RC - e3], [W - e3, YC - tb * e3, RC - e3], [W - CW - tc * e3, D - e3, RC - e3], [CW + tc * e3, D - e3, RC - e3], [e3, YC - tb * e3, RC - e3]])
i4 = sketch("xy", RO)
i4.roundedPoly([[e4, e4, RC - e4], [W - e4, e4, RC - e4], [W - e4, YC - tb * e4, RC - e4], [W - CW - tc * e4, D - e4, RC - e4], [CW + tc * e4, D - e4, RC - e4], [e4, YC - tb * e4, RC - e4]])
i5 = sketch("xy", H + 3)
i5.roundedPoly([[e4, e4, RC - e4], [W - e4, e4, RC - e4], [W - e4, YC - tb * e4, RC - e4], [W - CW - tc * e4, D - e4, RC - e4], [CW + tc * e4, D - e4, RC - e4], [e4, YC - tb * e4, RC - e4]])
outerBend = loft(o0, o1, o2, o3, o4)
outerWall = loft(o4, o5)
outerSkin = union(outerBend, outerWall)
innerBend = loft(i0, i1, i2, i3, i4)
innerWall = loft(i4, i5)
innerSkin = union(innerBend, innerWall)
tray = subtract(outerSkin, innerSkin)
sS = SQR - SQRT
rS = HB - T
eS = sS * 0.5 / rS
kS = T * Math.sqrt(rS * rS + sS * sS) / rS
gSL = sS * (HB + 1) / rS - kS
gSU = sS * T / rS - kS
qx = SQW / 2 - sS
qy = SQH / 2 - sS
sqA = sketch("xy", T - 0.5)
sqA.roundedPoly([[0 - qx - sS - eS, 0 - qy - sS - eS, SQR + eS], [qx + sS + eS, 0 - qy - sS - eS, SQR + eS], [qx + sS + eS, qy + sS + eS, SQR + eS], [0 - qx - sS - eS, qy + sS + eS, SQR + eS]])
sqB = sketch("xy", HB)
sqB.roundedPoly([[0 - qx, 0 - qy, SQRT], [qx, 0 - qy, SQRT], [qx, qy, SQRT], [0 - qx, qy, SQRT]])
sqC = sketch("xy", -1)
sqC.roundedPoly([[0 - qx - gSL, 0 - qy - gSL, SQRT + gSL], [qx + gSL, 0 - qy - gSL, SQRT + gSL], [qx + gSL, qy + gSL, SQRT + gSL], [0 - qx - gSL, qy + gSL, SQRT + gSL]])
sqD = sketch("xy", HB - T)
sqD.roundedPoly([[0 - qx - gSU, 0 - qy - gSU, SQRT + gSU], [qx + gSU, 0 - qy - gSU, SQRT + gSU], [qx + gSU, qy + gSU, SQRT + gSU], [0 - qx - gSU, qy + gSU, SQRT + gSU]])
sqE = sketch("xy", -1)
sqE.roundedPoly([[0 - qx, 0 - qy, SQRT], [qx, 0 - qy, SQRT], [qx, qy, SQRT], [0 - qx, qy, SQRT]])
sqF = sketch("xy", H + 3)
sqF.roundedPoly([[0 - qx, 0 - qy, SQRT], [qx, 0 - qy, SQRT], [qx, qy, SQRT], [0 - qx, qy, SQRT]])
SQX = W / 2
SQY = SQB + SQH / 2
squareBump = translate(loft(sqA, sqB), SQX, SQY, 0)
squareRecess = translate(loft(sqC, sqD), SQX, SQY, 0)
squareOpening = translate(loft(sqE, sqF), SQX, SQY, 0)
sL = SER
rL = HS - T
eL = sL * 0.5 / rL
kL = T * Math.sqrt(rL * rL + sL * sL) / rL
gLL = sL * (HS + 1) / rL - kL
gLU = sL * T / rL - kL
cL = (SEL - SEW) / 2
aA = SEW / 2 + sL + eL
aB = SEW / 2
aC = SEW / 2 + gLL
aD = SEW / 2 + gLU
aE = SLW / 2
cE = (SLL - SLW) / 2
slA = sketch("xy", T - 0.5)
slA.line(aA, 0 - cL, aA, cL)
slA.arc(0, cL, aA, 0, 180)
slA.line(0 - aA, cL, 0 - aA, 0 - cL)
slA.arc(0, 0 - cL, aA, 180, 360)
slB = sketch("xy", HS)
slB.line(aB, 0 - cL, aB, cL)
slB.arc(0, cL, aB, 0, 180)
slB.line(0 - aB, cL, 0 - aB, 0 - cL)
slB.arc(0, 0 - cL, aB, 180, 360)
slC = sketch("xy", -1)
slC.line(aC, 0 - cL, aC, cL)
slC.arc(0, cL, aC, 0, 180)
slC.line(0 - aC, cL, 0 - aC, 0 - cL)
slC.arc(0, 0 - cL, aC, 180, 360)
slD = sketch("xy", HS - T)
slD.line(aD, 0 - cL, aD, cL)
slD.arc(0, cL, aD, 0, 180)
slD.line(0 - aD, cL, 0 - aD, 0 - cL)
slD.arc(0, 0 - cL, aD, 180, 360)
slE = sketch("xy", -1)
slE.line(aE, 0 - cE, aE, cE)
slE.arc(0, cE, aE, 0, 180)
slE.line(0 - aE, cE, 0 - aE, 0 - cE)
slE.arc(0, 0 - cE, aE, 180, 360)
slF = sketch("xy", H + 3)
slF.line(aE, 0 - cE, aE, cE)
slF.arc(0, cE, aE, 0, 180)
slF.line(0 - aE, cE, 0 - aE, 0 - cE)
slF.arc(0, 0 - cE, aE, 180, 360)
slotBump = loft(slA, slB)
slotRecess = loft(slC, slD)
slotCut = loft(slE, slF)
SX2 = SX1 + SXP
SY2 = SY1 + SYP
HY = SY1 + HYO
sH = (HEF - HET) / 2
rH = HB - T
kH = T * Math.sqrt(rH * rH + sH * sH) / rH
holeBump = translate(cylinder(HB - T + 0.5, HEF / 2 + sH * 0.5 / rH, HET / 2), 0, 0, T - 0.5)
holeRecess = translate(cylinder(HB - T + 1, HET / 2 + sH * (HB + 1) / rH - kH, HET / 2 + sH * T / rH - kH), 0, 0, -1)
holeCut = translate(cylinder(H + 4, HD / 2), 0, 0, -1)
body = union(tray, squareBump)
body = union(body, translate(slotBump, SX1, SY1, 0))
body = union(body, translate(slotBump, SX1, SY2, 0))
body = union(body, translate(slotBump, SX2, SY1, 0))
body = union(body, translate(slotBump, SX2, SY2, 0))
body = union(body, translate(holeBump, SX1, HY, 0))
body = union(body, translate(holeBump, SX2, HY, 0))
body = subtract(body, squareRecess)
body = subtract(body, translate(slotRecess, SX1, SY1, 0))
body = subtract(body, translate(slotRecess, SX1, SY2, 0))
body = subtract(body, translate(slotRecess, SX2, SY1, 0))
body = subtract(body, translate(slotRecess, SX2, SY2, 0))
body = subtract(body, translate(holeRecess, SX1, HY, 0))
body = subtract(body, translate(holeRecess, SX2, HY, 0))
body = subtract(body, squareOpening)
body = subtract(body, translate(slotCut, SX1, SY1, 0))
body = subtract(body, translate(slotCut, SX1, SY2, 0))
body = subtract(body, translate(slotCut, SX2, SY1, 0))
body = subtract(body, translate(slotCut, SX2, SY2, 0))
body = subtract(body, translate(holeCut, SX1, HY, 0))
body = subtract(body, translate(holeCut, SX2, HY, 0))
body = translate(body, 0 - W / 2, 0 - D / 2, 0)
bracket = formedSheet(body, T, "Secondary Battery Mtg Bkt 2A040511B020")
bracket