L = Param.number("Overall Length", 150)
LF = Param.number("Front Section Length", 50)
RB1 = Param.number("Front Bore Radius", 15)
FH = Param.number("Flange Height", 20)
FW = Param.number("Flange Width", 10)
GD = Param.number("Groove Depth", 10)
RF = Param.number("Groove Fillet R", 10)
WH = Param.number("Groove Wall Height", 21.3)
SA = Param.number("Chamfer Angle", 146)
TF = Param.number("Top Flat", 15)
FT = Param.number("Fin Thickness", 2.5)
FG = Param.number("Fin Gap", 5)
TIP = Param.number("Fin Tip R", 42.8)
EF = Param.number("End Flat", 10)
EW = Param.number("End Step Width", 20)
BT = Param.number("Bore To Top", 36.3)
ES = Param.number("End Step Height", 15)
HD = Param.number("Radial Hole Dia", 15)
DD = Param.number("Axial Hole Dia", 5)
RB2 = Param.number("Rear Bore Radius", 30)
FRD = Param.number("Fin Root Depth", 15)
PK = Param.number("Fin Peak Radius", 81)
DR = Param.number("Axial Hole Radius Pos", 46.5)
DL = Param.number("Axial Hole Depth", 15)
RFL = RB1 + FH
RGB = RFL - GD
RW = RFL + WH
RT = RB2 + BT
RS = RB2 + ES
RR = RT - FRD
RC = PK - TIP
FE = L - EW - EF
FS = FE - 8 * FT - 9 * FG
ZC = (FS + FE) / 2
DZ = (RT - RW) / Math.tan((180 - SA) * Math.PI / 180)
ZW = FS - TF - DZ
P = FT + FG
a0 = FS + FG
b0 = a0 + FT
a1 = a0 + P
b1 = a1 + FT
a2 = a1 + P
b2 = a2 + FT
a3 = a2 + P
b3 = a3 + FT
a4 = a3 + P
b4 = a4 + FT
a5 = a4 + P
b5 = a5 + FT
a6 = a5 + P
b6 = a6 + FT
a7 = a6 + P
b7 = a7 + FT
ra0 = RC + Math.sqrt(TIP * TIP - (a0 - ZC) * (a0 - ZC))
rb0 = RC + Math.sqrt(TIP * TIP - (b0 - ZC) * (b0 - ZC))
ra1 = RC + Math.sqrt(TIP * TIP - (a1 - ZC) * (a1 - ZC))
rb1 = RC + Math.sqrt(TIP * TIP - (b1 - ZC) * (b1 - ZC))
ra2 = RC + Math.sqrt(TIP * TIP - (a2 - ZC) * (a2 - ZC))
rb2 = RC + Math.sqrt(TIP * TIP - (b2 - ZC) * (b2 - ZC))
ra3 = RC + Math.sqrt(TIP * TIP - (a3 - ZC) * (a3 - ZC))
rb3 = RC + Math.sqrt(TIP * TIP - (b3 - ZC) * (b3 - ZC))
ra4 = RC + Math.sqrt(TIP * TIP - (a4 - ZC) * (a4 - ZC))
rb4 = RC + Math.sqrt(TIP * TIP - (b4 - ZC) * (b4 - ZC))
ra5 = RC + Math.sqrt(TIP * TIP - (a5 - ZC) * (a5 - ZC))
rb5 = RC + Math.sqrt(TIP * TIP - (b5 - ZC) * (b5 - ZC))
ra6 = RC + Math.sqrt(TIP * TIP - (a6 - ZC) * (a6 - ZC))
rb6 = RC + Math.sqrt(TIP * TIP - (b6 - ZC) * (b6 - ZC))
ra7 = RC + Math.sqrt(TIP * TIP - (a7 - ZC) * (a7 - ZC))
rb7 = RC + Math.sqrt(TIP * TIP - (b7 - ZC) * (b7 - ZC))
k = 180 / Math.PI
sk = sketch("xz")
sk.line(RB1, 0, RFL, 0)
sk.line(RFL, 0, RFL, FW)
sk.line(RFL, FW, RGB, FW)
sk.line(RGB, FW, RGB, ZW - RF)
sk.arc(RFL, ZW - RF, RF, 90, 180)
sk.line(RFL, ZW, RW, ZW)
sk.line(RW, ZW, RT, ZW + DZ)
sk.line(RT, ZW + DZ, RT, FS)
sk.line(RT, FS, RR, FS)
sk.line(RR, FS, RR, a0)
sk.line(RR, a0, ra0, a0)
sk.arc(RC, ZC, TIP, Math.atan2(a0 - ZC, ra0 - RC) * k, Math.atan2(b0 - ZC, rb0 - RC) * k)
sk.line(rb0, b0, RR, b0)
sk.line(RR, b0, RR, a1)
sk.line(RR, a1, ra1, a1)
sk.arc(RC, ZC, TIP, Math.atan2(a1 - ZC, ra1 - RC) * k, Math.atan2(b1 - ZC, rb1 - RC) * k)
sk.line(rb1, b1, RR, b1)
sk.line(RR, b1, RR, a2)
sk.line(RR, a2, ra2, a2)
sk.arc(RC, ZC, TIP, Math.atan2(a2 - ZC, ra2 - RC) * k, Math.atan2(b2 - ZC, rb2 - RC) * k)
sk.line(rb2, b2, RR, b2)
sk.line(RR, b2, RR, a3)
sk.line(RR, a3, ra3, a3)
sk.arc(RC, ZC, TIP, Math.atan2(a3 - ZC, ra3 - RC) * k, Math.atan2(b3 - ZC, rb3 - RC) * k)
sk.line(rb3, b3, RR, b3)
sk.line(RR, b3, RR, a4)
sk.line(RR, a4, ra4, a4)
sk.arc(RC, ZC, TIP, Math.atan2(a4 - ZC, ra4 - RC) * k, Math.atan2(b4 - ZC, rb4 - RC) * k)
sk.line(rb4, b4, RR, b4)
sk.line(RR, b4, RR, a5)
sk.line(RR, a5, ra5, a5)
sk.arc(RC, ZC, TIP, Math.atan2(a5 - ZC, ra5 - RC) * k, Math.atan2(b5 - ZC, rb5 - RC) * k)
sk.line(rb5, b5, RR, b5)
sk.line(RR, b5, RR, a6)
sk.line(RR, a6, ra6, a6)
sk.arc(RC, ZC, TIP, Math.atan2(a6 - ZC, ra6 - RC) * k, Math.atan2(b6 - ZC, rb6 - RC) * k)
sk.line(rb6, b6, RR, b6)
sk.line(RR, b6, RR, a7)
sk.line(RR, a7, ra7, a7)
sk.arc(RC, ZC, TIP, Math.atan2(a7 - ZC, ra7 - RC) * k, Math.atan2(b7 - ZC, rb7 - RC) * k)
sk.line(rb7, b7, RR, b7)
sk.line(RR, b7, RR, FE)
sk.line(RR, FE, RT, FE)
sk.line(RT, FE, RT, L - EW)
sk.line(RT, L - EW, RS, L - EW)
sk.line(RS, L - EW, RS, L)
sk.line(RS, L, RB2, L)
sk.line(RB2, L, RB2, LF)
sk.line(RB2, LF, RB1, LF)
sk.line(RB1, LF, RB1, 0)
body = revolve(sk, 270)
radialHole = cylinder(RR, HD / 2)
radialHole = rotateY(radialHole, -90)
radialHole = translate(radialHole, 0, 0, ZC)
body = subtract(body, radialHole)
axialDrill = cylinder(DL + 2, DD / 2)
axialDrill = translate(axialDrill, 0 - DR, 0, ZW - 2)
body = subtract(body, axialDrill)
drillTip = cylinder(5, DD / 2, 0)
drillTip = translate(drillTip, 0 - DR, 0, ZW + DL)
body = subtract(body, drillTip)
body = rotateY(body, 90)
body = translate(body, 0, 0, PK)
finnedSleeve = color(body, "#9aa0aa", "finnedSleeveAlu")
finnedSleeve