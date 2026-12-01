W = Param.number("Overall width 35.3", 35.3, 30, 40, 0.1)
H = Param.number("Overall height 38", 38, 30, 45, 0.1)
T = Param.number("Plate thickness 8", 8, 4, 12, 0.1)
S = Param.number("Top to step 15.3", 15.3, 10, 20, 0.1)
AC = Param.number("Top to R10.3 centre 25.6", 25.6, 20, 30, 0.1)
R1 = Param.number("Inside arc R10.3", 10.3, 6, 14, 0.1)
CX = Param.number("R10.3 centre to right 30.8", 30.8, 25, 35, 0.1)
AZ = Param.number("Top to R3 nose 29", 29, 24, 34, 0.1)
ANG = Param.number("Incline angle 47", 47, 35, 60, 0.5)
R3 = Param.number("Nose radius R3", 3, 1, 5, 0.1)
RB = Param.number("Heel radius (undimensioned, measured R3)", 3, 1, 5, 0.1)
BV = Param.number("Bevel width 8.2", 8.2, 4, 10, 0.1)
LAND = Param.number("Bevel land 1.7", 1.7, 0.5, 4, 0.1)
RMIN = Param.number("Minimum edge radius 0.5", 0.5, 0.2, 1, 0.05)
c1x = W - CX
c1y = H - AC
c3x = W - R3
c3y = H - AZ
sa = Math.sin(ANG * Math.PI / 180)
ca = Math.cos(ANG * Math.PI / 180)
t1x = c3x + R3 * sa
t1y = c3y + R3 * ca
xt = t1x - (H - t1y) * ca / sa
cbx = c1x + R1 + RB
cby = RB
ddx = c3x - cbx
ddy = c3y - cby
dl = Math.sqrt(ddx * ddx + ddy * ddy)
psi = Math.atan2(ddy, ddx) + Math.asin((RB - R3) / dl)
nlx = Math.sin(psi)
nly = 0 - Math.cos(psi)
tbx = cbx + RB * nlx
tby = cby + RB * nly
t3x = c3x + R3 * nlx
t3y = c3y + R3 * nly
aB = Math.atan2(nly, nlx) * 180 / Math.PI
stepY = H - S
skA = sketch("xy", 0)
skA.line(0, H, 0, stepY)
skA.line(0, stepY, c1x, stepY)
skA.arc(c1x, c1y, R1, 0, 90)
skA.line(c1x + R1, c1y, c1x + R1, cby)
skA.arc(cbx, cby, RB, 180, 360 + aB)
skA.line(tbx, tby, t3x, t3y)
skA.arc(c3x, c3y, R3, aB, 90 - ANG)
skA.line(t1x, t1y, xt, H)
skA.line(xt, H, 0, H)
skB = sketch("xy", T)
skB.line(0, H, 0, stepY)
skB.line(0, stepY, c1x, stepY)
skB.arc(c1x, c1y, R1, 0, 90)
skB.line(c1x + R1, c1y, c1x + R1, cby)
skB.arc(cbx, cby, RB, 180, 360 + aB)
skB.line(tbx, tby, t3x, t3y)
skB.arc(c3x, c3y, R3, aB, 90 - ANG)
skB.line(t1x, t1y, xt, H)
skB.line(xt, H, 0, H)
plate = loft(skA, skB)
plate = rotateX(plate, 90)
plate = translate(plate, 0, T / 2, 0)
ax = BV * 1.5
ay = 0 - T / 2 - 0.5 * (T - LAND)
bx = 0 - BV * 0.5
by = T / 2 - LAND + 0.5 * (T - LAND)
bvA = sketch("xy", 0 - 2)
bvA.line(ax, ay, bx, by)
bvA.line(bx, by, bx, ay)
bvA.line(bx, ay, ax, ay)
bvB = sketch("xy", H + 2)
bvB.line(ax, ay, bx, by)
bvB.line(bx, by, bx, ay)
bvB.line(bx, ay, ax, ay)
bevel = loft(bvA, bvB)
part = subtract(plate, bevel)
part = fillet(part, RMIN, "break")
part = color(part, "#6a7a8a", "stopperSteel")
part