ARM = Param.number("Arm Length", 180, 100, 300)
WID = Param.number("Width", 40, 20, 80)
THK = Param.number("Thickness", 15, 8, 30)
RAD = Param.number("Corner Radius", 15, 5, 25)
HDIA = Param.number("Arm Hole Dia", 30, 10, 36)
PDIA = Param.number("Pivot Hole Dia", 10, 4, 20)
HPOS = Param.number("Hole Position", 105, 40, 170)
CA = 0.8660254
SA = 0.5
CXO = RAD / SA
CXI = (THK + RAD) / SA
TXO = CXO - RAD * SA
TZO = RAD * CA
TXI = CXI - RAD * SA
OTX = ARM * CA
OTZ = ARM * SA
ITX = OTX + THK * SA
ITZ = OTZ - THK * CA
skA = sketch("xz", 0 - WID / 2)
skA.line(TXO, TZO, OTX, OTZ)
skA.line(OTX, OTZ, ITX, ITZ)
skA.line(ITX, ITZ, TXI, TZO)
skA.arc(CXI, 0, RAD, 120, 240)
skA.line(TXI, 0 - TZO, ITX, 0 - ITZ)
skA.line(ITX, 0 - ITZ, OTX, 0 - OTZ)
skA.line(OTX, 0 - OTZ, TXO, 0 - TZO)
skA.arc(CXO, 0, RAD, 120, 240)
skB = sketch("xz", WID / 2)
skB.line(TXO, TZO, OTX, OTZ)
skB.line(OTX, OTZ, ITX, ITZ)
skB.line(ITX, ITZ, TXI, TZO)
skB.arc(CXI, 0, RAD, 120, 240)
skB.line(TXI, 0 - TZO, ITX, 0 - ITZ)
skB.line(ITX, 0 - ITZ, OTX, 0 - OTZ)
skB.line(OTX, 0 - OTZ, TXO, 0 - TZO)
skB.arc(CXO, 0, RAD, 120, 240)
veeAngleBracket = loft(skA, skB)
pivotBore = cylinder(WID + 20, PDIA / 2)
pivotBore = rotateX(pivotBore, 90)
pivotBore = translate(pivotBore, CXO, (WID + 20) / 2, 0)
veeAngleBracket = subtract(veeAngleBracket, pivotBore)
HX = HPOS * CA - 10 * SA
HZ = HPOS * SA + 10 * CA
armBoreUp = cylinder(THK + 20, HDIA / 2)
armBoreUp = rotateY(armBoreUp, 150)
armBoreUp = translate(armBoreUp, HX, 0, HZ)
veeAngleBracket = subtract(veeAngleBracket, armBoreUp)
armBoreDn = cylinder(THK + 20, HDIA / 2)
armBoreDn = rotateY(armBoreDn, 30)
armBoreDn = translate(armBoreDn, HX, 0, 0 - HZ)
veeAngleBracket = subtract(veeAngleBracket, armBoreDn)
veeAngleBracket = color(veeAngleBracket, "#8a97a6", "veeAngleBracket Steel")
veeAngleBracket