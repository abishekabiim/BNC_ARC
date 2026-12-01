T = Param.number("Thickness THK 3.0", 3, 1, 6, 0.1)
RI = Param.number("Inside bend radius R3", 3, 1, 10, 0.1)
KF = Param.number("K-factor (assumed, R/T = 1)", 0.41, 0.3, 0.5, 0.01)
ANG = Param.number("Included angle 52 (bend 128)", 52, 30, 90, 0.5)
LEN = Param.number("Overall length 164.5", 164.5, 120, 200, 0.1)
WS = Param.number("Slotted leg outside width 35.4", 35.4, 20, 50, 0.1)
D1 = Param.number("Leg depth 24.4", 24.4, 15, 35, 0.1)
D2 = Param.number("Leg depth 26.8", 26.8, 15, 35, 0.1)
FLAT = Param.number("Development width 68.2", 68.2, 50, 80, 0.1)
LB = Param.number("Tab length 18.5", 18.5, 5, 40, 0.1)
H121 = Param.number("Slotted leg length 121.5", 121.5, 80, 140, 0.1)
N115 = Param.number("Lower notch 11.5", 11.5, 2, 30, 0.1)
N40 = Param.number("Edge land 40", 40, 10, 60, 0.1)
N30 = Param.number("Middle notch 30", 30, 5, 60, 0.1)
NT = Param.number("Notch depth 3 (scaled)", 3, 0.5, 6, 0.1)
NT2 = Param.number("Middle notch depth 2 (scaled)", 2, 0.5, 6, 0.1)
L24 = Param.number("Leg step 37.5", 37.5, 20, 60, 0.1)
L40 = Param.number("Leg step pitch 40", 40, 20, 60, 0.1)
LSE = Param.number("Tab blend ends at 35.4 (scaled)", 35.4, 25, 37, 0.1)
RC = Param.number("Tab root corner R2.5 (scaled)", 2.5, 0.5, 5, 0.1)
LTOP = Param.number("Leg and bend end 137.9 (scaled)", 137.9, 130, 140, 0.1)
SLW = Param.number("Slot width 12", 12, 4, 20, 0.1)
SLL = Param.number("Slot length 36", 36, 14, 60, 0.1)
SLX = Param.number("Slot centre from edge 14.4", 14.4, 7, 25, 0.1)
S135 = Param.number("Lower slot end centre 13.5", 13.5, 6, 30, 0.1)
S43 = Param.number("Slot to slot 43", 43, 20, 70, 0.1)
R6 = Param.number("Top corner R6", 6, 2, 10, 0.1)
R16 = Param.number("Top sweep R16", 16, 8, 30, 0.1)
BETA = Param.number("Top sweep flank angle 66.5 (scaled)", 66.5, 45, 85, 0.5)
P16 = Param.number("R16 ends at 30.0 from edge (scaled)", 30, 25, 33, 0.1)
DEG = Math.PI / 180
BEND = 180 - ANG
SA = Math.sin(ANG * DEG)
CA = Math.cos(ANG * DEG)
OSSB = (RI + T) * Math.tan(BEND / 2 * DEG)
P0 = WS - (RI + T)
BS = P0 + OSSB
BA = BEND * DEG * (RI + KF * T)
ATAB = OSSB + FLAT - P0 - BA
A1 = D1 / SA
A2 = D2 / SA
HALF = LEN / 2
L140 = LB + H121
LN1 = LB + N115
LN2 = LN1 + N40
LN3 = LN2 + N30
YT = LB - HALF
YS = LSE - HALF
Y375 = L24 - HALF
Y775 = L24 + L40 - HALF
Y1175 = L24 + L40 + L40 - HALF
YTOP = LTOP - HALF
SD = ATAB - A2
SL = LSE - LB
RS = (SD * SD + SL * SL) / (4 * SD)
PHI1 = Math.atan2(SL / 2, SD / 2 - RS) / DEG
PHI2 = Math.atan2(0 - SL / 2, RS - SD / 2) / DEG
AM = (ATAB + A2) / 2
YM = (LB + LSE) / 2 - HALF
SB = Math.sin(BETA * DEG)
CB = Math.cos(BETA * DEG)
C16Z = L140 + R16
T16X = P16 - R16 * SB
T16Z = C16Z - R16 * CB
TT = (LEN - R6 - T16Z + R6 * CB) / SB
T6X = T16X - TT * CB
T6Z = T16Z + TT * SB
C6X = T6X - R6 * SB
E16A = 180 + Math.acos((P16 - P0) / R16) / DEG
E16Z = C16Z + R16 * Math.sin(E16A * DEG)
LC1 = LB + S135 + (SLL - SLW) / 2
LC2 = LC1 + (SLL - SLW) + S43
SR = SLW / 2
SH = (SLL - SLW) / 2
sm = sheet(T, RI, KF)
sm.name("KEY LOCK BKT 2A040511B064")
sm.profile([[0 - ATAB, 0], [0, 0], [0 - BS * CA, BS * SA]], LEN, "left")
body = sm.solid()
bA = sketch("xy", -2)
bA.line(0 - A2, 0 - HALF - 5, 30, 0 - HALF - 5)
bA.line(30, 0 - HALF - 5, 30, YT)
bA.line(30, YT, 0 - A2 + RC, YT)
bA.arc(0 - A2 + RC, YT - RC, RC, 90, 180)
bA.line(0 - A2, YT - RC, 0 - A2, 0 - HALF - 5)
bB = sketch("xy", 45)
bB.line(0 - A2, 0 - HALF - 5, 30, 0 - HALF - 5)
bB.line(30, 0 - HALF - 5, 30, YT)
bB.line(30, YT, 0 - A2 + RC, YT)
bB.arc(0 - A2 + RC, YT - RC, RC, 90, 180)
bB.line(0 - A2, YT - RC, 0 - A2, 0 - HALF - 5)
cutBottom = loft(bA, bB)
body = subtract(body, cutBottom)
eA = sketch("xy", -2)
eA.arc(0 - (ATAB - RS), YT, RS, PHI1, 180)
eA.arc(0 - (A2 + RS), YS, RS, PHI2, 0)
eA.line(0 - A2, YS, 0 - A2, Y375)
eA.line(0 - A2, Y375, 0 - A1, Y375)
eA.line(0 - A1, Y375, 0 - A1, Y775)
eA.line(0 - A1, Y775, 0 - A2, Y775)
eA.line(0 - A2, Y775, 0 - A2, Y1175)
eA.line(0 - A2, Y1175, 0 - A1, Y1175)
eA.line(0 - A1, Y1175, 0 - A1, HALF + 5)
eA.line(0 - A1, HALF + 5, -60, HALF + 5)
eA.line(-60, HALF + 5, -60, YT)
eA.line(-60, YT, 0 - ATAB, YT)
eB = sketch("xy", 5)
eB.arc(0 - (ATAB - RS), YT, RS, PHI1, 180)
eB.arc(0 - (A2 + RS), YS, RS, PHI2, 0)
eB.line(0 - A2, YS, 0 - A2, Y375)
eB.line(0 - A2, Y375, 0 - A1, Y375)
eB.line(0 - A1, Y375, 0 - A1, Y775)
eB.line(0 - A1, Y775, 0 - A2, Y775)
eB.line(0 - A2, Y775, 0 - A2, Y1175)
eB.line(0 - A2, Y1175, 0 - A1, Y1175)
eB.line(0 - A1, Y1175, 0 - A1, HALF + 5)
eB.line(0 - A1, HALF + 5, -60, HALF + 5)
eB.line(-60, HALF + 5, -60, YT)
eB.line(-60, YT, 0 - ATAB, YT)
cutEdge = loft(eA, eB)
body = subtract(body, cutEdge)
zLow = OSSB * SA - T * CA
cutLegTop = box(80, LEN - LTOP + 10, zLow + 5)
cutLegTop = translate(cutLegTop, -20, YTOP + (LEN - LTOP + 10) / 2, -5)
body = subtract(body, cutLegTop)
cutBendTop = box(30, LEN - LTOP + 10, 30)
cutBendTop = translate(cutBendTop, P0 + 15, YTOP + HALF + (LEN - LTOP + 10) / 2, -15)
cutBendTop = rotateY(translate(cutBendTop, 0 - BS, 0 - HALF, 0), ANG)
body = subtract(body, cutBendTop)
tA = sketch("xy", -6)
tA.line(-10, L140, NT, L140)
tA.line(NT, L140, NT, LEN)
tA.line(NT, LEN, C6X, LEN)
tA.arc(C6X, LEN - R6, R6, 90 - BETA, 90)
tA.line(T6X, T6Z, T16X, T16Z)
tA.arc(P16, C16Z, R16, 270 - BETA, E16A)
tA.line(P0, E16Z, P0 + 0.2, E16Z)
tA.line(P0 + 0.2, E16Z, P0 + 0.2, LEN + 10)
tA.line(P0 + 0.2, LEN + 10, -10, LEN + 10)
tA.line(-10, LEN + 10, -10, L140)
tB = sketch("xy", 4)
tB.line(-10, L140, NT, L140)
tB.line(NT, L140, NT, LEN)
tB.line(NT, LEN, C6X, LEN)
tB.arc(C6X, LEN - R6, R6, 90 - BETA, 90)
tB.line(T6X, T6Z, T16X, T16Z)
tB.arc(P16, C16Z, R16, 270 - BETA, E16A)
tB.line(P0, E16Z, P0 + 0.2, E16Z)
tB.line(P0 + 0.2, E16Z, P0 + 0.2, LEN + 10)
tB.line(P0 + 0.2, LEN + 10, -10, LEN + 10)
tB.line(-10, LEN + 10, -10, L140)
cutTop = loft(tA, tB)
cutTop = rotateY(translate(cutTop, 0 - BS, 0 - HALF, 0), ANG)
body = subtract(body, cutTop)
notch1 = box(NT + 10, LN1 - LB + 10, 10)
notch1 = translate(notch1, (NT - 10) / 2, LB - 10 + (LN1 - LB + 10) / 2, -6)
notch1 = rotateY(translate(notch1, 0 - BS, 0 - HALF, 0), ANG)
body = subtract(body, notch1)
notch2 = box(NT2 + 10, LN3 - LN2, 10)
notch2 = translate(notch2, (NT2 - 10) / 2, (LN2 + LN3) / 2, -6)
notch2 = rotateY(translate(notch2, 0 - BS, 0 - HALF, 0), ANG)
body = subtract(body, notch2)
sA = sketch("xy", -6)
sA.line(SLX + SR, LC1 - SH, SLX + SR, LC1 + SH)
sA.arc(SLX, LC1 + SH, SR, 0, 180)
sA.line(SLX - SR, LC1 + SH, SLX - SR, LC1 - SH)
sA.arc(SLX, LC1 - SH, SR, 180, 360)
sB = sketch("xy", 4)
sB.line(SLX + SR, LC1 - SH, SLX + SR, LC1 + SH)
sB.arc(SLX, LC1 + SH, SR, 0, 180)
sB.line(SLX - SR, LC1 + SH, SLX - SR, LC1 - SH)
sB.arc(SLX, LC1 - SH, SR, 180, 360)
slot1 = loft(sA, sB)
slot2 = translate(slot1, 0, LC2 - LC1, 0)
slot1 = rotateY(translate(slot1, 0 - BS, 0 - HALF, 0), ANG)
slot2 = rotateY(translate(slot2, 0 - BS, 0 - HALF, 0), ANG)
body = subtract(body, slot1)
body = subtract(body, slot2)
body = color(body, "#8a96a3", "KEY LOCK BKT 2A040511B064")
body