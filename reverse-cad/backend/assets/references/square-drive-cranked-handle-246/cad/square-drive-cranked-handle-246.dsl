L = Param.number("Overall Length", 246, 150, 400)
HubR = Param.number("Hub Sphere R", 22, 15, 40)
HubH = Param.number("Hub Height", 22, 12, 40)
FaceR = Param.number("Hub Face R", 18, 10, 30)
Sq = Param.number("Square Hole", 21, 10, 30)
SqR = Param.number("Square Corner R", 2, 0.5, 4)
Rb = Param.number("Bend Radius", 51, 30, 80)
GripW = Param.number("Grip End Width", 20, 12, 30)
TipR = Param.number("Tip R", 2, 1, 4)
Tp = Param.number("Grip Taper Angle", 2, 0, 5)
PinD = Param.number("Pin Dia", 4, 2, 8)
PinOff = Param.number("Pin Offset From Square", 12.4, 5, 20)
PinY = Param.number("Pin Inset From Square Edge", 1, 0, 5)
PinLen = Param.number("Pin Length", 10, 4, 20)
d = Math.PI / 180
s45 = Math.sin(45 * d)
c45 = Math.cos(45 * d)
ArmT = 12
RootW = 24
zTop = 43
Xb = 25.4
Xc1 = 33.645
R1t = 25
R2b = 27
x0 = 5
zB = HubH / 2 - ArmT / 2
zT = zB + ArmT
b1x = Xb + Rb * s45
b1z = zB + Rb - Rb * c45
cB = b1x - b1z
tipX = L - HubR
tcx = tipX - TipR
tcz = zTop - TipR
t2 = Math.tan(Tp * d)
s2 = Math.sin(Tp * d)
c2 = Math.cos(Tp * d)
px = tcx + TipR * s2
pz = tcz - TipR * c2
k1 = cB + R2b * Math.sqrt(2)
bb = pz - px * t2 - R2b / c2
c2x = (k1 + bb) / (1 - t2)
c2z = c2x - k1
q1x = c2x - R2b * s45
q1z = c2z + R2b * c45
q2x = c2x - R2b * s2
q2z = c2z + R2b * c2
t1x = Xc1 + R1t * s45
t1z = zT + R1t - R1t * c45
tz2 = zTop - Rb + Rb * c45
Xt = t1x - t1z + tz2 + Rb * s45
tx2 = Xt - Rb * s45
fa = sketch("xy", -15)
fa.line(x0, zB, Xb, zB)
fa.arc(Xb, zB + Rb, Rb, 270, 315)
fa.line(b1x, b1z, q1x, q1z)
fa.arc(c2x, c2z, R2b, 90 + Tp, 135)
fa.line(q2x, q2z, px, pz)
fa.arc(tcx, tcz, TipR, 270 + Tp, 360)
fa.arc(tcx, tcz, TipR, 0, 90)
fa.line(tcx, zTop, Xt, zTop)
fa.arc(Xt, zTop - Rb, Rb, 90, 135)
fa.line(tx2, tz2, t1x, t1z)
fa.arc(Xc1, zT + R1t, R1t, 270, 315)
fa.line(Xc1, zT, x0, zT)
fa.line(x0, zT, x0, zB)
fb = sketch("xy", 15)
fb.line(x0, zB, Xb, zB)
fb.arc(Xb, zB + Rb, Rb, 270, 315)
fb.line(b1x, b1z, q1x, q1z)
fb.arc(c2x, c2z, R2b, 90 + Tp, 135)
fb.line(q2x, q2z, px, pz)
fb.arc(tcx, tcz, TipR, 270 + Tp, 360)
fb.arc(tcx, tcz, TipR, 0, 90)
fb.line(tcx, zTop, Xt, zTop)
fb.arc(Xt, zTop - Rb, Rb, 90, 135)
fb.line(tx2, tz2, t1x, t1z)
fb.arc(Xc1, zT + R1t, R1t, 270, 315)
fb.line(Xc1, zT, x0, zT)
fb.line(x0, zT, x0, zB)
side = loft(fa, fb)
side = rotateX(side, 90)
Re = GripW / 2
ex = tipX - Re
m = (RootW / 2 - Re) / (ex - 20)
aDeg = Math.atan(m) / d
ux = ex + Re * Math.sin(aDeg * d)
uy = Re * Math.cos(aDeg * d)
xs = 0
y0 = uy + (ux - xs) * m
pa = sketch("xy", -10)
pa.line(xs, 0 - y0, ux, 0 - uy)
pa.arc(ex, 0, Re, 270 + aDeg, 360)
pa.arc(ex, 0, Re, 0, 90 - aDeg)
pa.line(ux, uy, xs, y0)
pa.line(xs, y0, xs, 0 - y0)
pb = sketch("xy", 60)
pb.line(xs, 0 - y0, ux, 0 - uy)
pb.arc(ex, 0, Re, 270 + aDeg, 360)
pb.arc(ex, 0, Re, 0, 90 - aDeg)
pb.line(ux, uy, xs, y0)
pb.line(xs, y0, xs, 0 - y0)
plan = loft(pa, pb)
arm = intersect(side, plan)
arm = fillet(arm, 1.2)
hh = HubH / 2
rf = (HubR * HubR - hh * hh - FaceR * FaceR) / (2 * (HubR - hh))
tzz = (hh - rf) * HubR / (HubR - rf)
trr = FaceR * HubR / (HubR - rf)
slope = (trr - FaceR) / (hh - tzz)
rBig = FaceR + 2 * slope
sph = sphere(HubR)
sph = translate(sph, 0, 0, hh)
frTop = cylinder(2, rBig, FaceR)
frTop = translate(frTop, 0, 0, HubH - 2)
frBot = cylinder(2, FaceR, rBig)
midSlab = cylinder(HubH - 3.6, HubR + 8)
midSlab = translate(midSlab, 0, 0, 1.8)
clip = union(union(frTop, frBot), midSlab)
hub = intersect(sph, clip)
pin = cylinder(PinLen + 3, PinD / 2)
pin = translate(pin, Sq / 2 + PinOff, 0 - (Sq / 2 - PinY), zB - PinLen)
body = union(hub, arm)
body = union(body, pin)
sqA = box(Sq - 2 * SqR, Sq, HubH + 20)
sqB = box(Sq, Sq - 2 * SqR, HubH + 20)
cr = cylinder(HubH + 20, SqR)
cr1 = translate(cr, Sq / 2 - SqR, Sq / 2 - SqR, 0)
cr2 = translate(cr, 0 - (Sq / 2 - SqR), Sq / 2 - SqR, 0)
cr3 = translate(cr, Sq / 2 - SqR, 0 - (Sq / 2 - SqR), 0)
cr4 = translate(cr, 0 - (Sq / 2 - SqR), 0 - (Sq / 2 - SqR), 0)
sqTool = union(union(sqA, sqB), union(union(cr1, cr2), union(cr3, cr4)))
sqTool = translate(sqTool, 0, 0, -10)
body = subtract(body, sqTool)
handle = color(body, "#b3221b", "handle")
handle