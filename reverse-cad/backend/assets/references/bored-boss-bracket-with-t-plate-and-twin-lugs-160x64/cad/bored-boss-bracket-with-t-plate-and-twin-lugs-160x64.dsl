L = Param.number("Base length to plate end", 121)
BD = Param.number("Base depth", 32)
BH = Param.number("Base height", 29)
PH = Param.number("Plate height", 48)
PT = Param.number("Plate thickness", 12)
PW = Param.number("Plate width", 29)
CW = Param.number("Column width", 12)
RA = Param.number("Ramp angle from vertical", 30)
AX = Param.number("Bore axis from base end", 12)
AZ = Param.number("Bore axis height", 44)
BOD = Param.number("Boss diameter", 41)
BID = Param.number("Bore diameter", 28)
BL = Param.number("Boss length", 38)
BOF = Param.number("Boss front overhang", 3)
AL = Param.number("Arm reach from axis", 51)
AW = Param.number("Arm width", 20)
EBL = Param.number("End block length", 28)
EBH = Param.number("End block height", 13)
STP = Param.number("Pad step", 13)
UA = Param.number("Underside angle", 76)
LX = Param.number("Lug start", 38)
LF = Param.number("Lug flat length", 26)
LC = Param.number("Lug taper length", 16)
LP = Param.number("Lug projection", 16)
LH = Param.number("Lug height", 16)
HD = Param.number("Small hole diameter", 6)
LHS = Param.number("Lug hole spacing", 48)
CBX = Param.number("Counterbore from bore axis", 38)
CBD = Param.number("Counterbore dia", 25)
CBK = Param.number("Counterbore depth", 2)
THD = Param.number("Through hole dia", 12)
PHX = Param.number("Plate holes from counterbore", 54)
PHZ = Param.number("Plate hole low", 13)
PHS = Param.number("Plate hole spacing", 22)
FR = Param.number("Boss fillet R", 6)

YC = BD / 2
XCOL = L - PW - CW
XPL = L - PW
XR = XCOL - (PH - BH) * Math.tan(RA * Math.PI / 180)

bs0 = sketch("xz", 0)
bs0.polygon([[0, 0], [0, BH], [XR, BH], [XCOL, PH], [XPL, PH], [XPL, 0]])
bs1 = sketch("xz", BD)
bs1.polygon([[0, 0], [0, BH], [XR, BH], [XCOL, PH], [XPL, PH], [XPL, 0]])
baseBody = loft(bs0, bs1)

tPlate = box(PW, PT, PH)
tPlate = translate(tPlate, XPL + PW / 2, YC, 0)

boss = cylinder(BL, BOD / 2)
boss = rotateX(boss, 90)
boss = translate(boss, AX, BL - BOF, AZ)

TOPZ = AZ + BOD / 2
XE = AX - AL
EBT = TOPZ - STP
EBB = EBT - EBH
UB = EBB - AL * Math.tan((90 - UA) * Math.PI / 180)
as0 = sketch("xz", YC - AW / 2)
as0.polygon([[XE, EBB], [XE, EBT], [XE + EBL, EBT], [XE + EBL, TOPZ], [AX, TOPZ], [AX, UB]])
as1 = sketch("xz", YC + AW / 2)
as1.polygon([[XE, EBB], [XE, EBT], [XE + EBL, EBT], [XE + EBL, TOPZ], [AX, TOPZ], [AX, UB]])
arm = loft(as0, as1)

RB = BOD / 2
FCX = AX + Math.sqrt((RB + FR) * (RB + FR) - (AZ - BH - FR) * (AZ - BH - FR))
FCZ = BH + FR
FTZ = AZ - (AZ - FCZ) * RB / (RB + FR)
fillBlk = box(FCX - (AX + 10), BL, FTZ - BH + 0.5)
fillBlk = translate(fillBlk, (FCX + AX + 10) / 2, YC, BH - 0.5)
fillCut = cylinder(BL + 10, FR)
fillCut = rotateX(fillCut, 90)
fillCut = translate(fillCut, FCX, BL, FCZ)
bossFillet = subtract(fillBlk, fillCut)

lf0 = sketch("xy", 0)
lf0.polygon([[LX, -LP], [LX + LF, -LP], [LX + LF + LC, 0], [LX + LF + LC, 1], [LX, 1]])
lf1 = sketch("xy", LH)
lf1.polygon([[LX, -LP], [LX + LF, -LP], [LX + LF + LC, 0], [LX + LF + LC, 1], [LX, 1]])
lugFront = loft(lf0, lf1)
lb0 = sketch("xy", 0)
lb0.polygon([[LX, BD - 1], [LX + LF + LC, BD - 1], [LX + LF + LC, BD], [LX + LF, BD + LP], [LX, BD + LP]])
lb1 = sketch("xy", LH)
lb1.polygon([[LX, BD - 1], [LX + LF + LC, BD - 1], [LX + LF + LC, BD], [LX + LF, BD + LP], [LX, BD + LP]])
lugBack = loft(lb0, lb1)

body = union(baseBody, tPlate)
body = union(body, boss)
body = union(body, arm)
body = union(body, bossFillet)
body = union(body, lugFront)
body = union(body, lugBack)

bore = cylinder(BL + 20, BID / 2)
bore = rotateX(bore, 90)
bore = translate(bore, AX, BL + 10, AZ)
body = subtract(body, bore)

topHole = cylinder(30, HD / 2)
topHole = translate(topHole, AX, YC, AZ)
body = subtract(body, topHole)

CBXX = AX + CBX
lugHoleF = cylinder(LH + 10, HD / 2)
lugHoleF = translate(lugHoleF, CBXX, YC - LHS / 2, -5)
body = subtract(body, lugHoleF)
lugHoleB = cylinder(LH + 10, HD / 2)
lugHoleB = translate(lugHoleB, CBXX, YC + LHS / 2, -5)
body = subtract(body, lugHoleB)

thruHole = cylinder(BH + 10, THD / 2)
thruHole = translate(thruHole, CBXX, YC, -5)
body = subtract(body, thruHole)
cbore = cylinder(CBK + 5, CBD / 2)
cbore = translate(cbore, CBXX, YC, BH - CBK)
body = subtract(body, cbore)

PHXX = CBXX + PHX
plHole1 = cylinder(BD + 10, HD / 2)
plHole1 = rotateX(plHole1, 90)
plHole1 = translate(plHole1, PHXX, BD + 5, PHZ)
body = subtract(body, plHole1)
plHole2 = cylinder(BD + 10, HD / 2)
plHole2 = rotateX(plHole2, 90)
plHole2 = translate(plHole2, PHXX, BD + 5, PHZ + PHS)
body = subtract(body, plHole2)

body = color(body, "#8a96a3", "bossBracketCastalu")
body