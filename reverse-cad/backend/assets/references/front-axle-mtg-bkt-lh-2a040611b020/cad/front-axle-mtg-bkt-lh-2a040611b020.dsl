T = Param.number("Sheet thickness 4", 4, 2, 6, 0.5)
R = Param.number("Inside bend radius 4", 4, 1, 8, 0.5)
K = Param.number("K-factor 0.32", 0.32, 0.2, 0.5, 0.01)
OFF = Param.number("Joggle offset 34.5", 34.5, 20, 50, 0.1)
DEV = Param.number("Flat lobe top to bend line 62.6", 62.6, 40, 80, 0.1)
TH = Param.number("Joggle bend line angle 11.63", 11.63, 0, 25, 0.01)
LW = Param.number("Lower plate width 78.8", 78.8, 60, 100, 0.1)
TAB = Param.number("Tab depth 24", 24, 12, 40, 0.5)
D1 = Param.number("Hole dia 8.5", 8.5, 4, 12, 0.1)
D2 = Param.number("Centre hole dia 18", 18, 10, 25, 0.5)
ZB = Param.number("Centre hole height 48", 48, 30, 60, 0.1)
HP = Param.number("Small hole pitch 7.5", 7.5, 4, 12, 0.1)
X28 = Param.number("Small holes to centre hole 28.5", 28.5, 15, 40, 0.1)
X137 = Param.number("Top hole offset 13.7", 13.7, 0, 25, 0.1)
X335 = Param.number("Middle hole offset 33.5", 33.5, 20, 45, 0.1)
ZM = Param.number("Middle hole height 85.5", 85.5, 70, 100, 0.1)
ZT = Param.number("Top hole height 123.7", 123.7, 100, 140, 0.1)
RL = Param.number("Lobe radius 14.5", 14.5, 10, 20, 0.1)

XB = 48.5
XT = XB + X137
XM = XB + X335
XS = XB - X28
BA = (Math.PI / 2) * (R + K * T)
STOP = Math.sin(TH * Math.PI / 180) * XT + Math.cos(TH * Math.PI / 180) * ZT + RL
QM = STOP - DEV - (2 * R + T) + BA / 2 + R

jsm = sheet(T, R, K)
jsm.name("Front axle mtg bkt LH")
jsm.profile([[0, -5], [0, QM], [0 - OFF, QM], [0 - OFF, 165]], 260, "right")
joggle = jsm.solid()
joggle = rotateZ(joggle, 90)
joggle = rotateY(joggle, TH)

olA = sketch("xy", -60)
olA.roundedPoly([[R + T, 0, 4], [LW, 0, 5], [LW, 31.0], [97.715, 86.690, RL], [59.09, 161.21, RL], [27.776, 64.375, 4], [R + T, 62.2]])
olB = sketch("xy", 60)
olB.roundedPoly([[R + T, 0, 4], [LW, 0, 5], [LW, 31.0], [97.715, 86.690, RL], [59.09, 161.21, RL], [27.776, 64.375, 4], [R + T, 62.2]])
outline = loft(olA, olB)
outline = rotateX(outline, 90)
joggle = intersect(joggle, outline)

tsm = sheet(T, R, K)
tsm.name("Front axle mtg bkt LH tab")
tsm.profile([[0, TAB], [0, 0], [R + T + 2, 0]], 46.2)
tab = tsm.solid()
tab = rotateX(tab, -90)
tab = translate(tab, 0, 0, 39.1)

kpA = sketch("xy", -3)
kpA.roundedPoly([[-2, 30.58], [15.1, 30.58, 11.8], [15.1, 18.1], [TAB, 18.1, 4], [TAB, 31.27, 2], [14.03, 62.2, 4], [-2, 62.2]])
kpB = sketch("xy", 9)
kpB.roundedPoly([[-2, 30.58], [15.1, 30.58, 11.8], [15.1, 18.1], [TAB, 18.1, 4], [TAB, 31.27, 2], [14.03, 62.2, 4], [-2, 62.2]])
keep = loft(kpA, kpB)
keep = rotateX(keep, 90)
keep = rotateZ(keep, 90)
tabCut = translate(box(10, 28, 52), 3, 12, 14)
tabCut = subtract(tabCut, keep)
tab = subtract(tab, tabCut)

bkt = union(joggle, tab)

hc1 = translate(rotateX(cylinder(90, D1 / 2), 90), XT, 45, ZT)
hc2 = translate(rotateX(cylinder(90, D1 / 2), 90), XM, 45, ZM)
hc3 = translate(rotateX(cylinder(90, D2 / 2), 90), XB, 45, ZB)
hc4 = translate(rotateX(cylinder(90, D1 / 2), 90), XS, 45, ZB - HP)
hc5 = translate(rotateX(cylinder(90, D1 / 2), 90), XS, 45, ZB + HP)
bkt = subtract(bkt, hc1)
bkt = subtract(bkt, hc2)
bkt = subtract(bkt, hc3)
bkt = subtract(bkt, hc4)
bkt = subtract(bkt, hc5)
bkt = color(bkt, "#7a8a9a", "Front axle mtg bkt LH")
bkt