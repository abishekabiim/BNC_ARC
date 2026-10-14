L = Param.number("Overall Length", 40.89, 30, 60, 0.01)
SL = Param.number("Shank Length", 28.19, 15, 45, 0.01)
SD = Param.number("Shank Diameter", 12.7, 6, 20, 0.01)
TD = Param.number("Tip Diameter", 10.37, 4, 18, 0.01)
TC = Param.number("Tip Chamfer 45deg", 1.16, 0.2, 3, 0.01)
FD = Param.number("Flange Diameter", 24.64, 15, 35, 0.01)
FT = Param.number("Flange Thickness", 3.3, 1, 6, 0.01)
HR = Param.number("Hex Corner Radius", 11.05, 6, 16, 0.01)
CD = Param.number("Hex Top Chamfer Diameter", 17.53, 10, 22, 0.01)
CH = Param.number("Hex Chamfer Drop At Flat", 0.38, 0.1, 2, 0.01)
hexBase = SL + FT
hexH = L - hexBase
hx = HR / 2
hy = HR * 0.8660254
tip = cylinder(TC, TD / 2, SD / 2)
shank = cylinder(SL - TC, SD / 2)
shank = translate(shank, 0, 0, TC)
flange = cylinder(FT, FD / 2)
flange = translate(flange, 0, 0, SL)
hb = sketch("xy", hexBase - 0.5)
hb.polygon([[HR, 0], [hx, hy], [0 - hx, hy], [0 - HR, 0], [0 - hx, 0 - hy], [hx, 0 - hy]])
ht = sketch("xy", L)
ht.polygon([[HR, 0], [hx, hy], [0 - hx, hy], [0 - HR, 0], [0 - hx, 0 - hy], [hx, 0 - hy]])
hexPrism = loft(hb, ht)
slope = CH / (hy - CD / 2)
coneH = hexH + 1
cone = cylinder(coneH, CD / 2 + coneH / slope, CD / 2)
cone = translate(cone, 0, 0, L - coneH)
hexHead = intersect(hexPrism, cone)
bolt = union(tip, shank)
bolt = union(bolt, flange)
bolt = union(bolt, hexHead)
bolt = color(bolt, "#8a929c", "hexagonalBoltSteel")
bolt