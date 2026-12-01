L = Param.number("Overall length 76", 76, 70, 82, 0.1)
LL = Param.number("Left stub length 8", 8, 6, 10, 0.1)
LR = Param.number("Right stub length 19", 19, 15, 23, 0.1)
L8 = Param.number("Dia 8 spigot length 7", 7, 5, 9, 0.1)
DF = Param.number("Flange dia 40", 40, 36, 44, 0.1)
DH = Param.number("Hub dia 15", 15, 12, 18, 0.1)
DS = Param.number("Shaft dia 10", 10, 8, 12, 0.1)
D8 = Param.number("Spigot dia 8", 8, 6, 9, 0.1)
R19 = Param.number("Flare radius R19", 19, 16, 22, 0.1)
YC = Param.number("Flare centre height 21.5", 21.5, 20.5, 23, 0.1)
XC = Param.number("Flare centre from flange face 21.9", 21.9, 20, 24, 0.1)
R3 = Param.number("Hub blend R3", 3, 1, 5, 0.1)
R1 = Param.number("Shaft root R1", 1, 0.5, 2, 0.1)
R03 = Param.number("Flange rim R0.3", 0.3, 0.1, 0.6, 0.05)
CF = Param.number("Flange chamfer 1x45", 1, 0.5, 1.5, 0.1)
UT = Param.number("Undercut depth 0.2", 0.2, 0.1, 0.4, 0.05)
UR = Param.number("Undercut radius 0.4", 0.4, 0.2, 0.8, 0.05)
UF = Param.number("Undercut width 2", 2, 1, 3, 0.1)
DM = Param.number("M4 tap drill dia 3.3", 3.3, 3, 4, 0.05)
HM = Param.number("M4 hole depth 12", 12, 8, 14, 0.1)
D4 = Param.number("Right hole dia 4", 4, 3, 5, 0.1)
H4 = Param.number("Right hole depth 12", 12, 8, 14, 0.1)
HC = Param.number("Hole chamfer 0.5x45", 0.5, 0.2, 1, 0.05)
D3 = Param.number("Flange hole dia 3", 3, 2.5, 3.5, 0.05)
PCD = Param.number("Flange hole PCD 30", 30, 26, 34, 0.1)
NH = Param.number("Flange holes per flange 4", 4, 2, 8, 1)
RMIN = Param.number("Minimum edge radius 0.3", 0.3, 0.1, 0.3, 0.05)
RF = DF / 2
RH = DH / 2
RS = DS / 2
R8 = D8 / 2
zL = LL
zR = L - LR
zM = (zL + zR) / 2
zC = zL + XC
f1r = RF - R03
f1z = zC - Math.sqrt((R19 + R03) * (R19 + R03) - (YC - f1r) * (YC - f1r))
k1 = R19 / (R19 + R03)
t1r = YC + (f1r - YC) * k1
t1z = zC + (f1z - zC) * k1
f2r = RH + R3
f2z = zC - Math.sqrt((R19 - R3) * (R19 - R3) - (YC - f2r) * (YC - f2r))
k2 = R19 / (R19 - R3)
t2r = YC + (f2r - YC) * k2
t2z = zC + (f2z - zC) * k2
DEG = 180 / Math.PI
aF1 = Math.atan2(t1z - f1z, t1r - f1r) * DEG
aCs = Math.atan2(t2z - zC, t2r - YC) * DEG + 360
aCe = Math.atan2(t1z - zC, t1r - YC) * DEG + 360
aF2 = Math.atan2(t2z - f2z, t2r - f2r) * DEG + 360
zS = L - L8
uR = R8 - UT
uZ = zS + UF - UT / Math.tan(15 / DEG)
sk = sketch("xz")
sk.line(0, 0, RS, 0)
sk.line(RS, 0, RS, zL - R1)
sk.arc(RS + R1, zL - R1, R1, 90, 180)
sk.line(RS + R1, zL, RF - CF, zL)
sk.line(RF - CF, zL, RF, zL + CF)
sk.line(RF, zL + CF, RF, f1z)
sk.arc(f1r, f1z, R03, 0, aF1)
sk.arc(YC, zC, R19, aCs, aCe)
sk.arc(f2r, f2z, R3, 180, aF2)
sk.line(RH, f2z, RH, 2 * zM - f2z)
sk.arc(f2r, 2 * zM - f2z, R3, 360 - aF2, 180)
sk.arc(YC, 2 * zM - zC, R19, 360 - aCe, 360 - aCs)
sk.arc(f1r, 2 * zM - f1z, R03, 360 - aF1, 360)
sk.line(RF, 2 * zM - f1z, RF, zR - CF)
sk.line(RF, zR - CF, RF - CF, zR)
sk.line(RF - CF, zR, RS + R1, zR)
sk.arc(RS + R1, zR + R1, R1, 180, 270)
sk.line(RS, zR + R1, RS, zS)
sk.line(RS, zS, uR + UR, zS)
sk.arc(uR + UR, zS + UR, UR, 180, 270)
sk.line(uR, zS + UR, uR, uZ)
sk.line(uR, uZ, R8, zS + UF)
sk.line(R8, zS + UF, R8, L)
sk.line(R8, L, 0, L)
sk.line(0, L, 0, 0)
turned = revolve(sk)
turned = fillet(turned, RMIN, "break")
mBore = cylinder(HM + 1, DM / 2)
mBore = translate(mBore, 0, 0, -1)
mTip = cylinder(DM / 2 / Math.tan(59 / DEG), DM / 2, 0)
mTip = translate(mTip, 0, 0, HM)
mSink = cylinder(HC + 1, DM / 2 + HC + 1, DM / 2)
mSink = translate(mSink, 0, 0, -1)
rBore = cylinder(H4 + 1, D4 / 2)
rBore = translate(rBore, 0, 0, L - H4)
rTip = cylinder(D4 / 2 / Math.tan(59 / DEG), 0, D4 / 2)
rTip = translate(rTip, 0, 0, L - H4 - D4 / 2 / Math.tan(59 / DEG))
rSink = cylinder(HC + 1, D4 / 2, D4 / 2 + HC + 1)
rSink = translate(rSink, 0, 0, L - HC)
fHole = cylinder(11, D3 / 2)
fHoleL = translate(fHole, PCD / 2, 0, zL - 4)
fHolesL = circularPattern(fHoleL, NH)
fHoleR = translate(fHole, PCD / 2, 0, zR - 7)
fHolesR = circularPattern(fHoleR, NH)
body = subtract(turned, mBore)
body = subtract(body, mTip)
body = subtract(body, mSink)
body = subtract(body, rBore)
body = subtract(body, rTip)
body = subtract(body, rSink)
body = subtract(body, fHolesL)
body = subtract(body, fHolesR)
body = fillet(body, RMIN, "break")
body = rotateY(body, 90)
body = translate(body, 0, 0, RF)
spool = color(body, "#b4bcc6", "xometryLatheSpoolStainless")
spool