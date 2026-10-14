SEATW = Param.number("Seat Width", 70, 40, 110)
FOOTSPAN = Param.number("Foot Span", 90, 60, 130)
BACKLEN = Param.number("Back Length", 87, 50, 130)
SHELLT = Param.number("Shell Thickness", 20, 8, 40)
CLEAR = Param.number("Seat Clearance", 24, 10, 60)
RSEAT = Param.number("Seat Bend Radius", 27, 10, 60)
RTOP = Param.number("Rail Top Radius", 173, 80, 300)
RCORNER = Param.number("Corner Radius", 5, 1, 12)
DEG = 0.017453292519943295
RBOT = RTOP + 10
HW = SEATW / 2
YB = FOOTSPAN + 3
ZT = CLEAR + SHELLT
FR = SHELLT - 16
GX = YB + BACKLEN * 0.1736481777
GZ = CLEAR + BACKLEN * 0.9848077530
FX = GX - SHELLT * 0.9848077530
FZ = GZ + SHELLT * 0.1736481777
BF0 = YB - SHELLT * 1.0153761930
CX = BF0 + SHELLT * 0.1763269807
CZ = ZT + RSEAT
CD = BF0 + (CZ - CLEAR) * 0.1763269807 - RSEAT * 1.0153761930
TBX = CD + RSEAT * 0.9848077530
TBZ = CZ - RSEAT * 0.1736481777
skA = sketch("xz", 0 - HW)
skA.line(0, CLEAR, YB, CLEAR)
skA.line(YB, CLEAR, GX, GZ)
skA.line(GX, GZ, FX, FZ)
skA.line(FX, FZ, CX, ZT)
skA.line(CX, ZT, FR, ZT)
skA.arc(FR, ZT - FR, FR, 90, 180)
skA.line(0, ZT - FR, 0, CLEAR)
skB = sketch("xz", HW)
skB.line(0, CLEAR, YB, CLEAR)
skB.line(YB, CLEAR, GX, GZ)
skB.line(GX, GZ, FX, FZ)
skB.line(FX, FZ, CX, ZT)
skB.line(CX, ZT, FR, ZT)
skB.arc(FR, ZT - FR, FR, 90, 180)
skB.line(0, ZT - FR, 0, CLEAR)
seatShell = loft(skA, skB)
skC = sketch("xz", 0 - HW)
skC.line(CD, ZT, CX, ZT)
skC.line(CX, ZT, TBX, TBZ)
skC.line(TBX, TBZ, CD, ZT)
skD = sketch("xz", HW)
skD.line(CD, ZT, CX, ZT)
skD.line(CX, ZT, TBX, TBZ)
skD.line(TBX, TBZ, CD, ZT)
seatBend = loft(skC, skD)
cutSeat = cylinder(SEATW + 10, RSEAT)
cutSeat = rotateX(cutSeat, 90)
cutSeat = translate(cutSeat, CD, HW + 5, CZ)
seatBend = subtract(seatBend, cutSeat)
seatShell = union(seatShell, seatBend)
FRH = CLEAR + 16
HALF = FOOTSPAN / 2
LEGDX = 11
FOOTW = 10
RCZ = FRH + Math.sqrt(RTOP * RTOP - (HALF - LEGDX) * (HALF - LEGDX))
A1 = 261.4753
A2 = 278.5247
A3 = 15.3801
A4 = 164.6199
IX1 = HALF + RBOT * Math.cos(A1 * DEG)
IZ1 = RCZ + RBOT * Math.sin(A1 * DEG)
IX2 = HALF + RBOT * Math.cos(A2 * DEG)
IZ2 = RCZ + RBOT * Math.sin(A2 * DEG)
C1X = 14.8136
C2X = 75.1864
CRZ = FRH - RCORNER
TX2 = C2X + RCORNER * Math.cos(A3 * DEG)
TZ2 = CRZ + RCORNER * Math.sin(A3 * DEG)
TX1 = C1X + RCORNER * Math.cos(A4 * DEG)
TZ1 = CRZ + RCORNER * Math.sin(A4 * DEG)
TOP2X = C2X + RCORNER * Math.cos(90 * DEG)
TOP1X = C1X + RCORNER * Math.cos(90 * DEG)
TOPZ = CRZ + RCORNER
skE = sketch("xz", 33)
skE.line(0, 0, FOOTW, 0)
skE.line(FOOTW, 0, IX1, IZ1)
skE.arc(HALF, RCZ, RBOT, A1, A2)
skE.line(IX2, IZ2, FOOTSPAN - FOOTW, 0)
skE.line(FOOTSPAN - FOOTW, 0, FOOTSPAN, 0)
skE.line(FOOTSPAN, 0, TX2, TZ2)
skE.arc(C2X, CRZ, RCORNER, A3, 90)
skE.line(TOP2X, TOPZ, TOP1X, TOPZ)
skE.arc(C1X, CRZ, RCORNER, 90, A4)
skE.line(TX1, TZ1, 0, 0)
skF = sketch("xz", 45)
skF.line(0, 0, FOOTW, 0)
skF.line(FOOTW, 0, IX1, IZ1)
skF.arc(HALF, RCZ, RBOT, A1, A2)
skF.line(IX2, IZ2, FOOTSPAN - FOOTW, 0)
skF.line(FOOTSPAN - FOOTW, 0, FOOTSPAN, 0)
skF.line(FOOTSPAN, 0, TX2, TZ2)
skF.arc(C2X, CRZ, RCORNER, A3, 90)
skF.line(TOP2X, TOPZ, TOP1X, TOPZ)
skF.arc(C1X, CRZ, RCORNER, 90, A4)
skF.line(TX1, TZ1, 0, 0)
sideFrameRight = loft(skE, skF)
trimR = cylinder(20, RTOP)
trimR = rotateX(trimR, 90)
trimR = translate(trimR, HALF, 50, RCZ)
sideFrameRight = subtract(sideFrameRight, trimR)
skG = sketch("xz", 0 - 45)
skG.line(0, 0, FOOTW, 0)
skG.line(FOOTW, 0, IX1, IZ1)
skG.arc(HALF, RCZ, RBOT, A1, A2)
skG.line(IX2, IZ2, FOOTSPAN - FOOTW, 0)
skG.line(FOOTSPAN - FOOTW, 0, FOOTSPAN, 0)
skG.line(FOOTSPAN, 0, TX2, TZ2)
skG.arc(C2X, CRZ, RCORNER, A3, 90)
skG.line(TOP2X, TOPZ, TOP1X, TOPZ)
skG.arc(C1X, CRZ, RCORNER, 90, A4)
skG.line(TX1, TZ1, 0, 0)
skH = sketch("xz", 0 - 33)
skH.line(0, 0, FOOTW, 0)
skH.line(FOOTW, 0, IX1, IZ1)
skH.arc(HALF, RCZ, RBOT, A1, A2)
skH.line(IX2, IZ2, FOOTSPAN - FOOTW, 0)
skH.line(FOOTSPAN - FOOTW, 0, FOOTSPAN, 0)
skH.line(FOOTSPAN, 0, TX2, TZ2)
skH.arc(C2X, CRZ, RCORNER, A3, 90)
skH.line(TOP2X, TOPZ, TOP1X, TOPZ)
skH.arc(C1X, CRZ, RCORNER, 90, A4)
skH.line(TX1, TZ1, 0, 0)
sideFrameLeft = loft(skG, skH)
trimL = cylinder(20, RTOP)
trimL = rotateX(trimL, 90)
trimL = translate(trimL, HALF, 0 - 30, RCZ)
sideFrameLeft = subtract(sideFrameLeft, trimL)
seatShell = rotateZ(seatShell, 90)
seatShell = translate(seatShell, 0, 0 - 54, 0)
sideFrameRight = rotateZ(sideFrameRight, 90)
sideFrameRight = translate(sideFrameRight, 0, 0 - 54, 0)
sideFrameLeft = rotateZ(sideFrameLeft, 90)
sideFrameLeft = translate(sideFrameLeft, 0, 0 - 54, 0)
chair = union(seatShell, sideFrameRight)
chair = union(chair, sideFrameLeft)
chair = color(chair, "#d5d2cb", "mouldedShellLoungeChair Plastic")
chair