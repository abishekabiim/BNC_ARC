RBIG = Param.number("Big Circle Radius R29", 29, 10, 60)
CV = Param.number("Big Circle Offset 34", 34, 10, 80)
CH = Param.number("Lobe Offset 40", 40, 10, 80)
RLOBE = Param.number("Lobe Outer Radius", 15, 5, 40)
RB1 = Param.number("Left Blend R100", 100, 20, 400)
RB2 = Param.number("Right Blend R50", 50, 20, 400)
RBORE = Param.number("Lobe Bore Radius", 11, 3, 20)
THK = Param.number("Plate Thickness", 10, 2, 40)
DEG = 180 / Math.PI
dAB = Math.sqrt(CH * CH + CV * CV)
ux = CH / dAB
uz = 0 - CV / dAB
sA = RB2 + RBIG
sB = RB2 + RLOBE
xr = (dAB * dAB + sA * sA - sB * sB) / (2 * dAB)
yr = Math.sqrt(sA * sA - xr * xr)
prx = xr * ux + yr * (0 - uz)
prz = CV + xr * uz + yr * ux
qA = RB1 + RBIG
qB = RB1 + RLOBE
xl = (dAB * dAB + qA * qA - qB * qB) / (2 * dAB)
yl = Math.sqrt(qA * qA - xl * xl)
vx = 0 - CH / dAB
vz = 0 - CV / dAB
plx = xl * vx + yl * vz
plz = CV + xl * vz + yl * (0 - vx)
a1 = Math.atan2(prz - CV, prx) * DEG
a2 = Math.atan2(prz, prx - CH) * DEG
a3 = Math.atan2(plz - CV, plx) * DEG
a4 = Math.atan2(plz, plx + CH) * DEG
skA = sketch("xz", 0 - THK / 2)
skA.arc(0, CV, RBIG, a1, a3)
skA.arc(plx, plz, RB1, a4 - 180, a3 - 180)
skA.arc(0 - CH, 0, RLOBE, a4, 360 - a4)
skA.arc(plx, 0 - plz, RB1, 180 - a3, 180 - a4)
skA.arc(0, 0 - CV, RBIG, 360 - a3, 360 - a1)
skA.arc(prx, 0 - prz, RB2, 180 - a2, 180 - a1)
skA.arc(CH, 0, RLOBE, 0 - a2, a2)
skA.arc(prx, prz, RB2, a1 + 180, a2 + 180)
skB = sketch("xz", THK / 2)
skB.arc(0, CV, RBIG, a1, a3)
skB.arc(plx, plz, RB1, a4 - 180, a3 - 180)
skB.arc(0 - CH, 0, RLOBE, a4, 360 - a4)
skB.arc(plx, 0 - plz, RB1, 180 - a3, 180 - a4)
skB.arc(0, 0 - CV, RBIG, 360 - a3, 360 - a1)
skB.arc(prx, 0 - prz, RB2, 180 - a2, 180 - a1)
skB.arc(CH, 0, RLOBE, 0 - a2, a2)
skB.arc(prx, prz, RB2, a1 + 180, a2 + 180)
flangePlate = loft(skA, skB)
hDeep = THK + 20
boreL = cylinder(hDeep, RBORE)
boreL = rotateX(boreL, 90)
boreL = translate(boreL, 0 - CH, hDeep / 2, 0)
boreR = cylinder(hDeep, RBORE)
boreR = rotateX(boreR, 90)
boreR = translate(boreR, CH, hDeep / 2, 0)
holeTop = cylinder(hDeep, 3)
holeTop = translate(holeTop, 0, 15.7, 0)
holesTop = circularPattern(holeTop, 6)
holesTop = rotateX(holesTop, 90)
holesTop = translate(holesTop, 0, hDeep / 2, CV)
holeBot = cylinder(hDeep, 4)
holeBot = translate(holeBot, 0, 19, 0)
holesBot = circularPattern(holeBot, 8)
holesBot = rotateX(holesBot, 90)
holesBot = translate(holesBot, 0, hDeep / 2, 0 - CV)
flangePlate = subtract(flangePlate, boreL)
flangePlate = subtract(flangePlate, boreR)
flangePlate = subtract(flangePlate, holesTop)
flangePlate = subtract(flangePlate, holesBot)
color(flangePlate, "#9aa0aa", "flangePlate Alu")