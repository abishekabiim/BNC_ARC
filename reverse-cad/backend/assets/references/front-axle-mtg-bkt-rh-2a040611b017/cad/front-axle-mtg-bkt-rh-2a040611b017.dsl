T = Param.number("Sheet thickness 4", 4, 2, 6, 0.5)
R = Param.number("Inside bend radius 4", 4, 1, 8, 0.5)
K = Param.number("K-factor 0.32", 0.32, 0.2, 0.5, 0.01)
OFF = Param.number("Joggle offset 38.5", 38.5, 25, 50, 0.1)
TH = Param.number("Joggle bend line angle 11.63", 11.63, 0, 25, 0.01)
DEV = Param.number("Flat lobe top to bend line 62.6", 62.6, 40, 80, 0.1)
H = Param.number("Overall height 138", 138, 120, 160, 0.1)
W = Param.number("Overall width 96.5", 96.5, 80, 110, 0.1)
LW = Param.number("Lower plate width 78.8", 78.8, 60, 100, 0.1)
TAB = Param.number("Tab depth 24", 24, 12, 40, 0.1)
D1 = Param.number("Hole dia 8.5", 8.5, 4, 12, 0.1)
D2 = Param.number("Centre hole dia 18.2", 18.2, 10, 25, 0.1)
ZB = Param.number("Centre hole height 48", 48, 30, 60, 0.1)
XB = Param.number("Centre hole from left edge 30.3", 30.3, 20, 40, 0.1)
X285 = Param.number("Small holes to centre hole 28.5", 28.5, 15, 40, 0.1)
HP = Param.number("Small hole pitch 15", 15, 8, 25, 0.1)
V375 = Param.number("Middle hole above centre hole 37.5", 37.5, 25, 50, 0.1)
V381 = Param.number("Top hole above middle hole 38.1", 38.1, 25, 50, 0.1)
X335 = Param.number("Middle hole offset 33.5", 33.5, 20, 45, 0.1)
X137 = Param.number("Top hole offset 13.7", 13.7, 0, 25, 0.1)
A161 = Param.number("Lower left edge angle 161", 161, 150, 175, 0.1)
A1081 = Param.number("Right edge angle 108.1", 108.1, 95, 120, 0.1)
TTOP = Param.number("Tab top height 62.15 (43.99 + 18.16)", 62.15, 50, 70, 0.01)
HOOK = Param.number("Hook bottom height 18.16", 18.16, 10, 30, 0.01)
RHK = Param.number("Hook corner R4", 4, 1, 8, 0.5)
G13 = Param.number("Upper gusset depth 13", 13, 6, 20, 0.1)
G34 = Param.number("Upper gusset length 34", 34, 20, 45, 0.1)
G2D = Param.number("Lower gusset depth 11.3", 11.3, 6, 20, 0.1)
G2L = Param.number("Lower gusset length 28.8", 28.8, 15, 40, 0.1)
GW = Param.number("Gusset width 10", 10, 4, 16, 0.5)
G18 = Param.number("Lower gusset position 18", 18, 8, 30, 0.1)
G25 = Param.number("Gusset pitch 25", 25, 15, 35, 0.1)

c = Math.cos(TH * Math.PI / 180)
s = Math.sin(TH * Math.PI / 180)
BA = (Math.PI / 2) * (R + K * T)
LMID = OFF - 2 * (R + T)
SHIFT = 2 * BA + LMID - (2 * R + T)
XT = XB - X137
ZT = ZB + V375 + V381
XM = XB - X335
ZM = ZB + V375
RT = H - ZT
RL = XM - (LW - W)
aL = (180 - A161) * Math.PI / 180
aR = (A1081 - 90) * Math.PI / 180
ZC = ZM - (RL - XM * Math.cos(aL)) / Math.sin(aL)
nLx = Math.cos(aL)
nLz = Math.sin(aL)
cL = nLz * ZC
nRx = Math.cos(aR)
nRz = Math.sin(aR)
cR = nRx * XT + nRz * ZT + RT
dx = XT - XM
dz = ZT - ZM
dl = Math.sqrt(dx * dx + dz * dz)
se = (RL - RT) / dl
ce = Math.sqrt(1 - se * se)
nTx = (0 - dz / dl) * ce + (dx / dl) * se
nTz = (dx / dl) * ce + (dz / dl) * se
cT = nTx * XT + nTz * ZT + RT
detA = nRx * nTz - nTx * nRz
VTx = (cR * nTz - cT * nRz) / detA
VTz = (nRx * cT - nTx * cR) / detA
detB = nTx * nLz - nLx * nTz
VLx = (cT * nLz - cL * nTz) / detB
VLz = (nTx * cL - nLx * cT) / detB
XR = LW - R - T
SLP = 6.5 * Math.PI / 180
mS = Math.tan(SLP)
cRx = (cR - nRz * (TTOP + mS * XR)) / (nRx - nRz * mS)
cRz = TTOP + mS * (XR - cRx)
ST = 0 - XT * s + ZT * c
S1 = ST + SHIFT + RT - DEV - 1.5 * BA - LMID
SW = S1 + R
T0 = XM * c + ZM * s - RL
TG2 = T0 + G18
TG1 = T0 + G18 + G25

jsm = sheet(T, R, K)
jsm.name("Front axle mtg bkt RH")
jsm.formed("stamped stiffening gussets in both joggle bends")
jsm.profile([[OFF - T, -25], [OFF - T, SW], [0, SW], [0, 145]], 230, "right")
jog = jsm.solid()

sA1 = SW + G34
sW1 = SW + T
n1y = sA1 - sW1
n1s = G13
k1 = n1y * T + n1s * sA1
k1b = k1 - T * Math.sqrt(n1y * n1y + n1s * n1s)
r1a = sketch("xy", TG1 - GW / 2)
r1a.polygon([[T - 2, sW1 - 2], [(k1 - n1s * (sW1 - 2)) / n1y, sW1 - 2], [T - 2, (k1 - n1y * (T - 2)) / n1s]])
r1b = sketch("xy", TG1 + GW / 2)
r1b.polygon([[T - 2, sW1 - 2], [(k1 - n1s * (sW1 - 2)) / n1y, sW1 - 2], [T - 2, (k1 - n1y * (T - 2)) / n1s]])
ridge1 = rotateX(loft(r1a, r1b), 90)
g1a = sketch("xy", TG1 - GW / 2)
g1a.polygon([[-2, SW - 2], [(k1b - n1s * (SW - 2)) / n1y, SW - 2], [-2, (k1b + n1y * 2) / n1s]])
g1b = sketch("xy", TG1 + GW / 2)
g1b.polygon([[-2, SW - 2], [(k1b - n1s * (SW - 2)) / n1y, SW - 2], [-2, (k1b + n1y * 2) / n1s]])
groove1 = rotateX(loft(g1a, g1b), 90)

yi2 = OFF - T
k2 = G2L * yi2 + G2D * (SW - G2L)
k2b = k2 + T * Math.sqrt(G2L * G2L + G2D * G2D)
r2a = sketch("xy", TG2 - GW / 2)
r2a.polygon([[yi2 + 2, SW + 2], [(k2 - G2D * (SW + 2)) / G2L, SW + 2], [yi2 + 2, (k2 - G2L * (yi2 + 2)) / G2D]])
r2b = sketch("xy", TG2 + GW / 2)
r2b.polygon([[yi2 + 2, SW + 2], [(k2 - G2D * (SW + 2)) / G2L, SW + 2], [yi2 + 2, (k2 - G2L * (yi2 + 2)) / G2D]])
ridge2 = rotateX(loft(r2a, r2b), 90)
g2a = sketch("xy", TG2 - GW / 2)
g2a.polygon([[OFF + 2, SW + T + 2], [(k2b - G2D * (SW + T + 2)) / G2L, SW + T + 2], [OFF + 2, (k2b - G2L * (OFF + 2)) / G2D]])
g2b = sketch("xy", TG2 + GW / 2)
g2b.polygon([[OFF + 2, SW + T + 2], [(k2b - G2D * (SW + T + 2)) / G2L, SW + T + 2], [OFF + 2, (k2b - G2L * (OFF + 2)) / G2D]])
groove2 = rotateX(loft(g2a, g2b), 90)

jog = union(jog, ridge1)
jog = union(jog, ridge2)
jog = subtract(jog, groove1)
jog = subtract(jog, groove2)
jog = rotateZ(jog, 90)
jog = rotateY(jog, 0 - TH)

olA = sketch("xy", -45)
olA.roundedPoly([[0, 0, 4], [XR, 0, 4], [XR, TTOP], [cRx, cRz, 5], [VTx, VTz, RT], [VLx, VLz, RL], [0, ZC]])
olB = sketch("xy", 5)
olB.roundedPoly([[0, 0, 4], [XR, 0, 4], [XR, TTOP], [cRx, cRz, 5], [VTx, VTz, RT], [VLx, VLz, RL], [0, ZC]])
outline = rotateX(loft(olA, olB), 90)
jog = intersect(jog, outline)

tsm = sheet(T, R, K)
tsm.name("Front axle mtg bkt RH hook tab")
tsm.profile([[XR - 5, OFF - T], [LW, OFF - T], [LW, OFF - T + TAB + 1.5]], 48)
tab = tsm.solid()
tab = rotateX(tab, -90)
tab = translate(tab, 0, 0, (TTOP + HOOK) / 2)

YT = OFF - T + TAB
RN = 12.5
YN = 49.65
kpA = sketch("xy", XR - 8)
kpA.roundedPoly([[OFF - 8, HOOK + RN + 0.1], [YN, HOOK + RN + 0.1, RN], [YN, HOOK], [YT, HOOK, RHK], [YT, 30.75], [48.81, TTOP, 3], [OFF - 8, TTOP]])
kpB = sketch("xy", LW + 5)
kpB.roundedPoly([[OFF - 8, HOOK + RN + 0.1], [YN, HOOK + RN + 0.1, RN], [YN, HOOK], [YT, HOOK, RHK], [YT, 30.75], [48.81, TTOP, 3], [OFF - 8, TTOP]])
keep = rotateZ(rotateX(loft(kpA, kpB), 90), 90)
tab = intersect(tab, keep)

bkt = union(jog, tab)

hc1 = translate(rotateX(cylinder(60, D1 / 2), 90), XT, 50, ZT)
hc2 = translate(rotateX(cylinder(60, D1 / 2), 90), XM, 50, ZM)
hc3 = translate(rotateX(cylinder(60, D2 / 2), 90), XB, 50, ZB)
hc4 = translate(rotateX(cylinder(60, D1 / 2), 90), XB + X285, 50, ZB - HP / 2)
hc5 = translate(rotateX(cylinder(60, D1 / 2), 90), XB + X285, 50, ZB + HP / 2)
bkt = subtract(bkt, hc1)
bkt = subtract(bkt, hc2)
bkt = subtract(bkt, hc3)
bkt = subtract(bkt, hc4)
bkt = subtract(bkt, hc5)
bkt = color(bkt, "#7a8a9a", "Front axle mtg bkt RH")
bkt