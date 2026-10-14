PW = Param.number("Plate Width", 20, 10, 60)
PH = Param.number("Plate Height", 16, 10, 60)
PT = Param.number("Plate Thickness", 2, 1, 6)
FT = Param.number("Hook Flange Thickness", 2, 1, 6)
HD = Param.number("Screw Hole Dia", 2, 1, 6)
HS = Param.number("Hole Offset X", 6, 2, 15)
HT = Param.number("Hole Below Plate Top", 5, 1, 12)
LR = Param.number("Lobe Radius", 3, 1, 8)
TR = Param.number("Top Radius", 20, 5, 60)
BR = Param.number("Waist Radius", 15, 5, 60)
CR = Param.number("Hook Curl Radius", 9, 4, 30)
RD = Param.number("Hook Rod Dia", 2, 1, 6)
RO = Param.number("Rod Offset From Wall", 3, 1, 10)
TL = Param.number("Hook Tip Rise", 15, 0, 45)
rr = RD / 2
hr = HD / 2
hz = PH - HT
c20 = hz - Math.sqrt((TR - LR) * (TR - LR) - HS * HS)
a20 = Math.atan2(hz - c20, HS) * 180 / Math.PI
a20b = 180 - a20
bx = rr + BR
bz = hz - Math.sqrt((BR + LR) * (BR + LR) - (bx - HS) * (bx - HS))
ab = Math.atan2(hz - bz, HS - bx) * 180 / Math.PI
abl = 180 - ab
al = ab - 180
alb = 180 - al
sb = bz - 2.5
y0 = PT - 0.2
y1 = PT + FT
sk = sketch("xz", y0)
sk.line(rr, sb, rr, bz)
sk.arc(bx, bz, BR, ab, 180)
sk.arc(HS, hz, LR, al, a20)
sk.arc(0, c20, TR, a20, a20b)
sk.arc(0 - HS, hz, LR, a20b, alb)
sk.arc(0 - bx, bz, BR, 0, abl)
sk.line(0 - rr, bz, 0 - rr, sb)
sk.line(0 - rr, sb, rr, sb)
sk2 = sketch("xz", y1)
sk2.line(rr, sb, rr, bz)
sk2.arc(bx, bz, BR, ab, 180)
sk2.arc(HS, hz, LR, al, a20)
sk2.arc(0, c20, TR, a20, a20b)
sk2.arc(0 - HS, hz, LR, a20b, alb)
sk2.arc(0 - bx, bz, BR, 0, abl)
sk2.line(0 - rr, bz, 0 - rr, sb)
sk2.line(0 - rr, sb, rr, sb)
flange = loft(sk, sk2)
plate = box(PW, PT, PH)
plate = translate(plate, 0, PT / 2, 0)
base = union(plate, flange)
bore = cylinder(PT + FT + 8, hr)
bore = rotateX(bore, 0 - 90)
boreR = translate(bore, HS, 0 - 4, hz)
boreL = translate(bore, 0 - HS, 0 - 4, hz)
base = subtract(base, boreR)
base = subtract(base, boreL)
ringO = cylinder(RD, CR + rr)
ringI = cylinder(RD + 4, CR - rr)
ringI = translate(ringI, 0, 0, 0 - 2)
ringD = subtract(ringO, ringI)
ringD = translate(ringD, 0, 0, 0 - RD / 2)
curl = rotateY(ringD, 90)
curl = translate(curl, 0, RO + CR, bz)
cutTop = box(40, 40, 40)
cutTop = rotateX(cutTop, TL)
cutTop = translate(cutTop, 0, RO + CR, bz)
curl = subtract(curl, cutTop)
wallHook = union(base, curl)
wallHook = color(wallHook, "#b9bfc7", "wallHook Stainless")
wallHook