rimD = Param.number("Rim Outer Dia", 48, 30, 80)
rimInD = Param.number("Rim Inner Dia", 43, 25, 75)
floorD = Param.number("Inner Floor Dia", 31, 15, 50)
depth = Param.number("Inner Depth", 28, 15, 50)
sideR = Param.number("Side Radius", 58, 30, 120)
footR = Param.number("Foot Radius", 5, 1, 10)
lipR = Param.number("Rim Edge Radius", 1, 0.2, 1.2)
hOutR = Param.number("Handle Outer Radius", 9, 5, 15)
hInR = Param.number("Handle Inner Radius", 7, 3, 13)
hOff = Param.number("Handle Offset", 6, 2, 12)
legL = Param.number("Handle Leg Length", 16, 8, 30)
hW = Param.number("Handle Width", 5, 3, 10)
hEndR = Param.number("Handle End Radius", 2, 0.5, 2.5)
wall = (rimD - rimInD) / 2
H = depth + wall
cz = 27
cx = rimD / 2 - sideR
inR = sideR - wall
d2r = Math.PI / 180
fX = cx + Math.sqrt((sideR - footR) * (sideR - footR) - (cz - footR) * (cz - footR))
fA = Math.atan2(footR - cz, fX - cx) / d2r
oX = cx + Math.sqrt((sideR - lipR) * (sideR - lipR) - (cz - H + lipR) * (cz - H + lipR))
oA = Math.atan2(H - lipR - cz, oX - cx) / d2r
iX = cx + Math.sqrt((inR + lipR) * (inR + lipR) - (cz - H + lipR) * (cz - H + lipR))
iA = Math.atan2(H - lipR - cz, iX - cx) / d2r
flX = floorD / 2
fa = flX - cx
fh = cz - wall
flR = (inR * inR - fa * fa - fh * fh) / (2 * (inR - fh))
flA = Math.atan2(wall + flR - cz, flX - cx) / d2r
sk = sketch("xz")
sk.line(0, 0, 0, wall)
sk.line(0, wall, flX, wall)
sk.arc(flX, wall + flR, flR, 270, 360 + flA)
sk.arc(cx, cz, inR, flA, iA)
sk.arc(iX, H - lipR, lipR, 90, 180 + iA)
sk.line(iX, H, oX, H)
sk.arc(oX, H - lipR, lipR, oA, 90)
sk.arc(cx, cz, sideR, fA, oA)
sk.arc(fX, footR, footR, 270, 360 + fA)
sk.line(fX, 0, 0, 0)
cupBody = revolve(sk)
phi = 30
hcx = oX + hOff
hcz = 20.2
nA = phi - 90
ncx = Math.cos(nA * d2r)
ncz = Math.sin(nA * d2r)
dcx = Math.cos(phi * d2r)
dcz = Math.sin(phi * d2r)
t9x = hcx + hOutR * ncx
t9z = hcz + hOutR * ncz
t7x = hcx + hInR * ncx
t7z = hcz + hInR * ncz
q1x = t9x - (legL + 1) * dcx
q1z = t9z - (legL + 1) * dcz
q2x = t7x - (legL + 1) * dcx
q2z = t7z - (legL + 1) * dcz
ax = 22.5
aA = Math.acos((ax - hcx) / hOutR) / d2r
az = hcz + hOutR * Math.sin(aA * d2r)
bA = Math.acos((ax - hcx) / hInR) / d2r
bz = hcz + hInR * Math.sin(bA * d2r)
hs1 = sketch("xz", 0 - hW / 2)
hs1.arc(hcx, hcz, hOutR, nA, aA)
hs1.line(t9x, t9z, q1x, q1z)
hs1.line(q1x, q1z, q2x, q2z)
hs1.line(q2x, q2z, t7x, t7z)
hs1.arc(hcx, hcz, hInR, nA, bA)
hs1.line(ax, bz, ax, az)
hs2 = sketch("xz", hW / 2)
hs2.arc(hcx, hcz, hOutR, nA, aA)
hs2.line(t9x, t9z, q1x, q1z)
hs2.line(q1x, q1z, q2x, q2z)
hs2.line(q2x, q2z, t7x, t7z)
hs2.arc(hcx, hcz, hInR, nA, bA)
hs2.line(ax, bz, ax, az)
band = loft(hs1, hs2)
xEnd = hcx + hOutR
planLen = xEnd - hEndR - 10
planA = box(planLen, hW, 40)
planA = translate(planA, 10 + planLen / 2, 0, 0)
planB = box(2 * hEndR, hW - 2 * hEndR, 40)
planB = translate(planB, xEnd - hEndR, 0, 0)
capA = cylinder(40, hEndR)
capA = translate(capA, xEnd - hEndR, hW / 2 - hEndR, 0)
capB = cylinder(40, hEndR)
capB = translate(capB, xEnd - hEndR, 0 - hW / 2 + hEndR, 0)
plan = union(union(planA, planB), union(capA, capB))
handle = intersect(band, plan)
teacup = union(cupBody, handle)
teacup = color(teacup, "#f4f1ea", "teacup")
teacup