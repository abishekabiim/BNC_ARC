WID = Param.number("Overall Width 80", 80, 40, 140)
EAR = Param.number("Ear Width 10", 10, 2, 30)
VANG = Param.number("Vee Included Angle 100", 100, 40, 160)
VDEEP = Param.number("Vee Depth 20", 20, 5, 50)
SIDEH = Param.number("Side Height 40", 40, 10, 90)
DEYE = Param.number("Eye Dia 75", 75, 30, 140)
DBORE = Param.number("Bore Dia 45", 45, 10, 100)
RW = Param.number("Waist Radius 20", 20, 5, 50)
THK = Param.number("Thickness 50", 50, 10, 120)
DREL = Param.number("Relief Hole Dia 12.5", 12.5, 4, 30)
ha = VANG / 2 * Math.PI / 180
ta = Math.tan(ha)
sa = Math.sin(ha)
ca = Math.cos(ha)
RE = DEYE / 2
HW = WID / 2
dC = RE + RW
cxA = dC * sa
czA = dC * ca
dx = cxA - HW
dz = Math.sqrt(RW * RW - dx * dx)
zS = czA + dz
zT = zS + SIDEH
vHalf = HW - EAR
zV = zT - VDEEP
vBot = vHalf - VDEEP * ta
aR1 = Math.atan2(dz, 0 - dx) * 180 / Math.PI
aR2 = 180 + (90 - VANG / 2)
aL1 = 360 - (90 - VANG / 2)
aL2 = 540 - aR1
aE1 = 90 + VANG / 2
aE2 = 450 - VANG / 2
skA = sketch("xz", 0)
skA.line(0 - HW, zT, HW, zT)
skA.line(HW, zT, HW, zS)
skA.arc(cxA, czA, RW, aR1, aR2)
skA.arc(0, 0, RE, aE1, aE2)
skA.arc(0 - cxA, czA, RW, aL1, aL2)
skA.line(0 - HW, zS, 0 - HW, zT)
skB = sketch("xz", THK)
skB.line(0 - HW, zT, HW, zT)
skB.line(HW, zT, HW, zS)
skB.arc(cxA, czA, RW, aR1, aR2)
skB.arc(0, 0, RE, aE1, aE2)
skB.arc(0 - cxA, czA, RW, aL1, aL2)
skB.line(0 - HW, zS, 0 - HW, zT)
link = loft(skA, skB)
bore = cylinder(THK + 20, DBORE / 2)
bore = rotateX(bore, 90)
bore = translate(bore, 0, THK + 10, 0)
link = subtract(link, bore)
vA = sketch("xz", 0 - 5)
vA.polygon([[0 - vHalf, zT + 10], [vHalf, zT + 10], [vHalf, zT], [vBot, zV], [0 - vBot, zV], [0 - vHalf, zT]])
vB = sketch("xz", THK + 5)
vB.polygon([[0 - vHalf, zT + 10], [vHalf, zT + 10], [vHalf, zT], [vBot, zV], [0 - vBot, zV], [0 - vHalf, zT]])
vTool = loft(vA, vB)
relief = cylinder(zT + 20, DREL / 2)
relief = translate(relief, 0, THK / 2, 0)
cutter = union(vTool, relief)
link = subtract(link, cutter)
color(link, "#8d97a3", "veeNotchEyeLink Steel")
