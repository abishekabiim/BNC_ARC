W = Param.number("Overall width 159 (0/-0.5)", 159, 150, 170, 0.05)
L = Param.number("Overall length 261", 261, 240, 280, 0.1)
HF = Param.number("Flange height 8.5 (outside)", 8.5, 6, 12, 0.05)
T = Param.number("Sheet thickness THK 2.0", 2, 1, 3, 0.1)
RB = Param.number("Inside bend radius R2", 2, 1, 4, 0.1)
KF = Param.number("K-factor (from 168.3 flat)", 0.32, 0.2, 0.5, 0.01)
ND = Param.number("Notch depth 37", 37, 30, 45, 0.1)
NR = Param.number("Notch corner R6", 6, 2, 10, 0.1)
FR = Param.number("Unspecified fillet radius R2", 2, 1, 3, 0.1)
EU = Param.number("Ear inner edge from outside (measured)", 12.7, 11, 14, 0.05)
BRAD = Param.number("Ear boss radius round the hole (measured)", 6.5, 5, 8, 0.05)
HU = Param.number("Ear hole from outside (144 centres)", 7.5, 5, 10, 0.05)
HV = Param.number("Ear hole from top edge (261-237.6-5.4)", 18, 14, 22, 0.05)
HD = Param.number("Hole dia 8.2 (after-bending rework)", 8.2, 4, 10, 0.05)
SU = Param.number("Slot from outside (142 centres)", 8.5, 6, 11, 0.05)
SW = Param.number("Slot width 4.2", 4.2, 3, 6, 0.05)
SL = Param.number("Slot length 6.2", 6.2, 4.2, 9, 0.05)
SH = Param.number("Slot lower arc centre above hole 11", 11, 8, 14, 0.05)
BU = Param.number("Far hole from outside 9.5", 9.5, 6, 12, 0.05)
BV = Param.number("Far hole from far edge 5.4", 5.4, 4, 8, 0.05)
sm = sheet(T, RB, KF)
sm.name("END PLATE E40 V1.5")
sm.profile([[0 - W / 2, HF], [0 - W / 2, 0], [W / 2, 0], [W / 2, HF]], L)
plate = sm.solid()
x0 = 0 - W / 2
y0 = 0 - L / 2
bc = EU + FR
dd = BRAD + FR
du = bc - HU
dv = Math.sqrt(dd * dd - du * du)
ang = Math.atan2(dv, du) * 180 / Math.PI
xA1 = x0 + EU - FR
xA2 = x0 + W - EU + FR
xE = x0 + EU
xE2 = x0 + W - EU
yTop = y0 - 3
yF = y0 + FR
yB1 = y0 + HV - dv
yB2 = y0 + HV + dv
xBC = x0 + bc
xBC2 = x0 + W - bc
xH = x0 + HU
xH2 = x0 + W - HU
yH = y0 + HV
yN = y0 + ND - NR
yND = y0 + ND
xN = x0 + EU + NR
xN2 = x0 + W - EU - NR
c1 = sketch("xy", -1)
c1.line(xA1, yTop, xA1, y0)
c1.arc(xA1, yF, FR, 270, 360)
c1.line(xE, yF, xE, yB1)
c1.arc(xBC, yB1, FR, 180 - ang, 180)
c1.arc(xH, yH, BRAD, 0 - ang, ang)
c1.arc(xBC, yB2, FR, 180, 180 + ang)
c1.line(xE, yB2, xE, yN)
c1.arc(xN, yN, NR, 90, 180)
c1.line(xN, yND, xN2, yND)
c1.arc(xN2, yN, NR, 0, 90)
c1.line(xE2, yN, xE2, yB2)
c1.arc(xBC2, yB2, FR, 0 - ang, 0)
c1.arc(xH2, yH, BRAD, 180 - ang, 180 + ang)
c1.arc(xBC2, yB1, FR, 0, ang)
c1.line(xE2, yB1, xE2, yF)
c1.arc(xA2, yF, FR, 180, 270)
c1.line(xA2, y0, xA2, yTop)
c1.line(xA2, yTop, xA1, yTop)
c2 = sketch("xy", 3)
c2.line(xA1, yTop, xA1, y0)
c2.arc(xA1, yF, FR, 270, 360)
c2.line(xE, yF, xE, yB1)
c2.arc(xBC, yB1, FR, 180 - ang, 180)
c2.arc(xH, yH, BRAD, 0 - ang, ang)
c2.arc(xBC, yB2, FR, 180, 180 + ang)
c2.line(xE, yB2, xE, yN)
c2.arc(xN, yN, NR, 90, 180)
c2.line(xN, yND, xN2, yND)
c2.arc(xN2, yN, NR, 0, 90)
c2.line(xE2, yN, xE2, yB2)
c2.arc(xBC2, yB2, FR, 0 - ang, 0)
c2.arc(xH2, yH, BRAD, 180 - ang, 180 + ang)
c2.arc(xBC2, yB1, FR, 0, ang)
c2.line(xE2, yB1, xE2, yF)
c2.arc(xA2, yF, FR, 180, 270)
c2.line(xA2, y0, xA2, yTop)
c2.line(xA2, yTop, xA1, yTop)
notch = loft(c1, c2)
plate = subtract(plate, notch)
fcb = box(W + 10, 3, 3)
fcb = translate(fcb, 0, L / 2 - FR + 1.5, HF - FR)
fcy = cylinder(W + 12, FR)
fcy = rotateY(fcy, 90)
fcy = translate(fcy, 0 - (W + 12) / 2, L / 2 - FR, HF - FR)
fcBack = subtract(fcb, fcy)
fcFront = mirror(fcBack, "xz")
plate = subtract(plate, fcBack)
plate = subtract(plate, fcFront)
xs = x0 + SU
ys1 = y0 + HV - SH
ys2 = ys1 - (SL - SW)
s1 = sketch("xy", -1)
s1.line(xs - SW / 2, ys1, xs - SW / 2, ys2)
s1.arc(xs, ys2, SW / 2, 180, 360)
s1.line(xs + SW / 2, ys2, xs + SW / 2, ys1)
s1.arc(xs, ys1, SW / 2, 0, 180)
s2 = sketch("xy", 3)
s2.line(xs - SW / 2, ys1, xs - SW / 2, ys2)
s2.arc(xs, ys2, SW / 2, 180, 360)
s2.line(xs + SW / 2, ys2, xs + SW / 2, ys1)
s2.arc(xs, ys1, SW / 2, 0, 180)
slotL = loft(s1, s2)
slotR = mirror(slotL, "yz")
plate = subtract(plate, slotL)
plate = subtract(plate, slotR)
hc = cylinder(4, HD / 2)
earHoleL = translate(hc, xH, yH, -1)
earHoleR = translate(hc, xH2, yH, -1)
farHoleL = translate(hc, x0 + BU, L / 2 - BV, -1)
farHoleR = translate(hc, W / 2 - BU, L / 2 - BV, -1)
plate = subtract(plate, earHoleL)
plate = subtract(plate, earHoleR)
plate = subtract(plate, farHoleL)
plate = subtract(plate, farHoleR)
assembly(body("END PLATE E40 V1.5", plate, "#5a6f86"))