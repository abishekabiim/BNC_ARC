T = Param.number("Sheet thickness 2 (THK 2mm)", 2, 1, 4, 0.1)
RB = Param.number("Inside bend radius 2 (assumed = T)", 2, 1, 6, 0.1)
KF = Param.number("K-factor 0.27 (from the development view)", 0.27, 0.2, 0.5, 0.01)
HX = Param.number("Hole from left corner 57.7", 57.7, 40, 80, 0.1)
HZ = Param.number("Hole above bottom face 17.6", 17.6, 10, 30, 0.1)
FL = Param.number("Flange height 27.5", 27.5, 15, 40, 0.1)
TABL = Param.number("Bottom flange length 37.7", 37.7, 20, 50, 0.1)
ANG = Param.number("Flange angle to bottom edge 122.1", 122.1, 100, 150, 0.1)
FLEN = Param.number("Inclined flange length 62", 62, 40, 80, 0.1)
RTOP = Param.number("Top profile R90", 90, 60, 150, 1)
RSC = Param.number("Flange end scallop R17.5", 17.5, 10, 30, 0.1)
DB = Param.number("Boss land diameter 36", 36, 30, 44, 0.1)
DH = Param.number("Hole diameter 10.5", 10.5, 6, 16, 0.1)
DE = Param.number("Emboss flat diameter 22", 22, 14, 28, 0.1)
EOFF = Param.number("Emboss overall 4", 4, 3, 6, 0.1)
RE = Param.number("Emboss radius R2", 2, 1, 4, 0.1)
DEVH = Param.number("Development height 104", 104, 90, 120, 0.1)
DEVW = Param.number("Development width 136", 136, 120, 150, 0.1)
LANG = Param.number("Left edge angle 48.1 (measured, undimensioned)", 48.1, 35, 60, 0.1)
OB = RB + T
BA2 = Math.PI / 4 * (RB + KF * T)
DFL = HZ
TH = (180 - ANG) * Math.PI / 180
UX = Math.cos(TH)
UZ = Math.sin(TH)
NX = UZ
NZ = 0 - UX
TOP = DEVH - FL + 2 * OB - 2 * BA2
ZC = TOP - RTOP
LR = LANG * Math.PI / 180
XC = (RTOP + Math.cos(LR) * (ZC - OB)) / Math.sin(LR)
TPX = XC - RTOP * Math.sin(LR)
TPZ = ZC + RTOP * Math.cos(LR)
B0X = HX + (DFL - OB) * NX
B0Z = HZ + (DFL - OB) * NZ
DX = B0X - XC
DZ = B0Z - ZC
DU = DX * UX + DZ * UZ
STIP = Math.sqrt(DU * DU - (DX * DX + DZ * DZ) + RTOP * RTOP) - DU
TIPX = B0X + STIP * UX
TIPZ = B0Z + STIP * UZ
NF = (DFL - OB + BA2) + (FL - OB + BA2)
SE = (DEVW - HX - NF * NX) / UX
SLO = SE - FLEN
C1X = B0X + SLO * UX
C1Z = B0Z + SLO * UZ
RL = DB / 2
P1X = HX - Math.sqrt(RL * RL - (HZ - OB) * (HZ - OB))
A1 = 360 + Math.atan2(OB - HZ, P1X - HX) * 180 / Math.PI
AT = Math.atan2(TIPZ - ZC, TIPX - XC) * 180 / Math.PI
AL = 90 + LANG
s0 = sketch("xy", 0)
s0.line(0, OB, P1X, OB)
s0.arc(HX, HZ, RL, A1, 360)
s0.line(HX + RL, HZ, C1X, C1Z)
s0.line(C1X, C1Z, TIPX, TIPZ)
s0.arc(XC, ZC, RTOP, AT, AL)
s0.line(TPX, TPZ, 0, OB)
s1 = sketch("xy", T)
s1.line(0, OB, P1X, OB)
s1.arc(HX, HZ, RL, A1, 360)
s1.line(HX + RL, HZ, C1X, C1Z)
s1.line(C1X, C1Z, TIPX, TIPZ)
s1.arc(XC, ZC, RTOP, AT, AL)
s1.line(TPX, TPZ, 0, OB)
plate = loft(s0, s1)
RM = RE + T / 2
TE = Math.acos(1 - (EOFF - T) / (2 * RM))
TED = TE * 180 / Math.PI
RBF = DE / 2 + 2 * RM * Math.sin(TE)
ZB = T - EOFF
UCZ = T / 2 - (EOFF - T) + RM
LCZ = T / 2 - RM
foot = cylinder(T + 2, RBF)
foot = translate(foot, HX, HZ, -1)
plate = subtract(plate, foot)
se = sketch("xz")
se.line(DH / 2, ZB, DE / 2, ZB)
se.arc(DE / 2, UCZ, RM + T / 2, 270, 270 + TED)
se.arc(RBF, LCZ, RM - T / 2, 90, 90 + TED)
se.line(RBF, LCZ + RM - T / 2, RBF, LCZ + RM + T / 2)
se.arc(RBF, LCZ, RM + T / 2, 90, 90 + TED)
se.arc(DE / 2, UCZ, RM - T / 2, 270, 270 + TED)
se.line(DE / 2, UCZ - RM + T / 2, DH / 2, UCZ - RM + T / 2)
se.line(DH / 2, UCZ - RM + T / 2, DH / 2, ZB)
emboss = revolve(se)
emboss = translate(emboss, HX, HZ, 0)
body = union(plate, emboss)
C0 = Math.sqrt(RSC * RSC - (FL - OB) * (FL - OB) / 4)
SCZ = T - OB - (FL - OB) / 2
rb = sketch("xy")
rb.rectangle(0, RB, TABL, T)
bendB = revolve(rb, { angle: 90, axis: "x" })
bendB = rotateX(bendB, 90)
bendB = translate(bendB, 0, OB, T - OB)
tabB = box(TABL, T, FL - OB)
tabB = translate(tabB, TABL / 2, T / 2, T - FL)
scB = cylinder(OB + 1, RSC)
scB = rotateX(scB, 90)
scB = translate(scB, 0 - C0, OB, SCZ)
tabB = subtract(tabB, scB)
flgB = union(bendB, tabB)
ri = sketch("xy")
ri.rectangle(SLO, RB, STIP - SLO, T)
bendI = revolve(ri, { angle: 90, axis: "x" })
bendI = rotateX(bendI, 90)
bendI = translate(bendI, 0, OB, T - OB)
tabI = box(STIP - SLO, T, FL - OB)
tabI = translate(tabI, (SLO + STIP) / 2, T / 2, T - FL)
flgI = union(bendI, tabI)
scI = cylinder(OB + 1, RSC)
scI = rotateX(scI, 90)
scI = translate(scI, SE + C0, OB, SCZ)
flgI = subtract(flgI, scI)
flgI = rotateZ(flgI, (180 - ANG))
flgI = translate(flgI, HX + DFL * Math.sin(TH), HZ - DFL * Math.cos(TH), 0)
body = union(body, flgB)
body = union(body, flgI)
part = rotateX(body, 90)
formedSheet(part, T, "Rear Suspension Mtg Bkt Outer 2A040511B023")