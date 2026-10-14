L = Param.number("Overall Length", 56, 20, 120)
W = Param.number("Overall Width", 18, 8, 60)
EH = Param.number("End Face Height", 13, 4, 40)
TOPL = Param.number("Top Face Length", 36, 10, 110)
GFL = Param.number("Groove Floor Length", 47, 10, 110)
GW = Param.number("Groove Width", 6, 2, 30)
AL = Param.number("Left End Angle", 150, 95, 179)
AR = Param.number("Right End Angle", 135, 95, 179)
kL = Math.tan((180 - AL) * Math.PI / 180)
kR = Math.tan((180 - AR) * Math.PI / 180)
zC = EH + (L - TOPL) / (kL + kR)
zT = EH + (L - GFL) / (kL + kR)
x0 = 0 - L / 2
x3 = x0 + L
c1 = x0 + (zC - EH) * kL
c2 = x3 - (zC - EH) * kR
hw = W / 2
prof = [[x0, 0], [x3, 0], [x3, EH], [c2, zC], [c1, zC], [x0, EH]]
s0 = sketch("xz", 0 - hw)
s0.polygon(prof)
s1 = sketch("xz", hw)
s1.polygon(prof)
body = loft(s0, s1)
slot = box(L + 20, GW, 20)
slot = translate(slot, 0, 0, zT)
ridgeBlock = subtract(body, slot)
ridgeBlock = color(ridgeBlock, "#8a9aa8", "ridgeBlock Steel")
ridgeBlock
