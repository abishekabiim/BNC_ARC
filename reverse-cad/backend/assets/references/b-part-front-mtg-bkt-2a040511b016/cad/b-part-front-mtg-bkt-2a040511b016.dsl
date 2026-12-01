L = Param.number("Overall length 272.3", 272.3, 200, 350, 0.1)
W = Param.number("Width 50", 50, 30, 80, 0.5)
T = Param.number("Thickness 1.6", 1.6, 1, 3, 0.1)
HC = Param.number("Crown height 24", 24, 15, 35, 0.1)
LW = Param.number("Wall bends apart 84.5", 84.5, 60, 120, 0.1)
WA = Param.number("Wall angle 59.5 (120.5 / 61 incl.)", 59.5, 45, 75, 0.5)
EF = Param.number("Tip to end bend 26.3", 26.3, 15, 40, 0.1)
DR = Param.number("End flange drop 25.2", 25.2, 15, 40, 0.1)
FA = Param.number("End flange bend 45 (135 incl.)", 45, 30, 60, 0.5)
RI = Param.number("Inside bend radius R1.6", 1.6, 0.8, 4, 0.1)
BH = Param.number("Bead height 1.6 (3.2 overall)", 1.6, 0.8, 3, 0.1)
BB = Param.number("Bead base width 22", 22, 15, 30, 0.5)
BT = Param.number("Bead top width 17", 17, 10, 25, 0.5)
BE = Param.number("Bead end on flange 17.5", 17.5, 10, 30, 0.5)
SP = Param.number("Slot pitch 140", 140, 100, 180, 0.5)
SW = Param.number("Slot width 8", 8, 4, 12, 0.5)
SL = Param.number("Slot length 10", 10, 6, 16, 0.5)
DY = Param.number("Dart offset 18", 18, 12, 22, 0.5)
DC = Param.number("Dart length 18.2", 18.2, 10, 25, 0.1)
DT = Param.number("End bend to dart toe 62", 62, 50, 70, 0.1)
d2r = Math.PI / 180
sa = Math.sin(WA * d2r)
ca = Math.cos(WA * d2r)
ta = Math.tan(WA * d2r)
fs = Math.sin(FA * d2r)
fc = Math.cos(FA * d2r)
VT = T + BH
hb = W / 2
bo = BB / 2
bt = BT / 2
rr = bo - bt
fl = Math.sqrt(rr * rr + BH * BH)
p0w = bt - T * BH / fl
p0v = VT - T * rr / fl
wi1 = p0w + (p0v - T) * rr / BH
wi0 = p0w + p0v * rr / BH
xW = LW / 2
xC = xW - HC / ta
xE = L / 2 - EF
t1 = RI * Math.tan(WA * d2r / 2)
t2 = (RI + VT) * Math.tan(WA * d2r / 2)
t3 = RI * Math.tan(FA * d2r / 2)
cx = xC - t1
crA = sketch("yz", 0 - cx)
crA.polygon([[0 - hb, HC + T], [0 - bo, HC + T], [0 - bt, HC + VT], [bt, HC + VT], [bo, HC + T], [hb, HC + T], [hb, HC], [wi0, HC], [wi1, HC + T], [0 - wi1, HC + T], [0 - wi0, HC], [0 - hb, HC]])
crB = sketch("yz", cx)
crB.polygon([[0 - hb, HC + T], [0 - bo, HC + T], [0 - bt, HC + VT], [bt, HC + VT], [bo, HC + T], [hb, HC + T], [hb, HC], [wi0, HC], [wi1, HC + T], [0 - wi1, HC + T], [0 - wi0, HC], [0 - hb, HC]])
crown = loft(crA, crB)
bA = sketch("yz", 0)
bA.polygon([[0 - hb, RI + T], [0 - bo, RI + T], [0 - bt, RI + VT], [bt, RI + VT], [bo, RI + T], [hb, RI + T], [hb, RI], [wi0, RI], [wi1, RI + T], [0 - wi1, RI + T], [0 - wi0, RI], [0 - hb, RI]])
bend1 = revolve(bA, { angle: WA, axis: "y" })
bend1 = translate(bend1, xC - t1, 0, HC - RI)
RO = RI + VT
bC = sketch("yz", 0)
bC.polygon([[0 - hb, T - RO], [0 - bo, T - RO], [0 - bt, VT - RO], [bt, VT - RO], [bo, T - RO], [hb, T - RO], [hb, 0 - RO], [wi0, 0 - RO], [wi1, T - RO], [0 - wi1, T - RO], [0 - wi0, 0 - RO], [0 - hb, 0 - RO]])
bend2 = revolve(bC, { angle: WA, axis: "y" })
bend2 = translate(bend2, xW + t2, 0, RO)
bD = sketch("yz", 0)
bD.polygon([[0 - hb, RI + T], [0 - bo, RI + T], [0 - bt, RI + VT], [bt, RI + VT], [bo, RI + T], [hb, RI + T], [hb, RI], [wi0, RI], [wi1, RI + T], [0 - wi1, RI + T], [0 - wi0, RI], [0 - hb, RI]])
bend3 = revolve(bD, { angle: FA, axis: "y" })
bend3 = translate(bend3, xE - t3, 0, 0 - RI)
LWL = HC / sa - t1 - t2
wA = sketch("yz", 0)
wA.polygon([[0 - hb, T], [0 - bo, T], [0 - bt, VT], [bt, VT], [bo, T], [hb, T], [hb, 0], [wi0, 0], [wi1, T], [0 - wi1, T], [0 - wi0, 0], [0 - hb, 0]])
wB = sketch("yz", LWL)
wB.polygon([[0 - hb, T], [0 - bo, T], [0 - bt, VT], [bt, VT], [bo, T], [hb, T], [hb, 0], [wi0, 0], [wi1, T], [0 - wi1, T], [0 - wi0, 0], [0 - hb, 0]])
wall = loft(wA, wB)
wall = rotateY(wall, WA)
wall = translate(wall, xC + t1 * ca, 0, HC - t1 * sa)
fA = sketch("yz", xW + t2)
fA.polygon([[0 - hb, T], [0 - bo, T], [0 - bt, VT], [bt, VT], [bo, T], [hb, T], [hb, 0], [wi0, 0], [wi1, T], [0 - wi1, T], [0 - wi0, 0], [0 - hb, 0]])
fB = sketch("yz", xE - t3)
fB.polygon([[0 - hb, T], [0 - bo, T], [0 - bt, VT], [bt, VT], [bo, T], [hb, T], [hb, 0], [wi0, 0], [wi1, T], [0 - wi1, T], [0 - wi0, 0], [0 - hb, 0]])
flat = loft(fA, fB)
LF = DR / fs - t3
plate = box(LF, W, T)
plate = translate(plate, LF / 2, 0, 0)
rc1 = 3
rc2 = 0.5
ue1 = BE
ue2 = BE - rr
oA = sketch("xy", T)
oA.line(0, 0 - bo, ue1 - rc1, 0 - bo)
oA.arc(ue1 - rc1, 0 - bo + rc1, rc1, -90, 0)
oA.line(ue1, 0 - bo + rc1, ue1, bo - rc1)
oA.arc(ue1 - rc1, bo - rc1, rc1, 0, 90)
oA.line(ue1 - rc1, bo, 0, bo)
oA.line(0, bo, 0, 0 - bo)
oB = sketch("xy", VT)
oB.line(0, 0 - bt, ue2 - rc2, 0 - bt)
oB.arc(ue2 - rc2, 0 - bt + rc2, rc2, -90, 0)
oB.line(ue2, 0 - bt + rc2, ue2, bt - rc2)
oB.arc(ue2 - rc2, bt - rc2, rc2, 0, 90)
oB.line(ue2 - rc2, bt, 0, bt)
oB.line(0, bt, 0, 0 - bt)
beadUp = loft(oA, oB)
hw0 = wi0 + rr / BH
he0 = BE - (bo - wi0) + rr / BH
he1 = BE - (bo - wi1)
hA = sketch("xy", -1)
hA.line(-1, 0 - hw0, he0 - rc1, 0 - hw0)
hA.arc(he0 - rc1, 0 - hw0 + rc1, rc1, -90, 0)
hA.line(he0, 0 - hw0 + rc1, he0, hw0 - rc1)
hA.arc(he0 - rc1, hw0 - rc1, rc1, 0, 90)
hA.line(he0 - rc1, hw0, -1, hw0)
hA.line(-1, hw0, -1, 0 - hw0)
hB = sketch("xy", T)
hB.line(-1, 0 - wi1, he1 - rc2, 0 - wi1)
hB.arc(he1 - rc2, 0 - wi1 + rc2, rc2, -90, 0)
hB.line(he1, 0 - wi1 + rc2, he1, wi1 - rc2)
hB.arc(he1 - rc2, wi1 - rc2, rc2, 0, 90)
hB.line(he1 - rc2, wi1, -1, wi1)
hB.line(-1, wi1, -1, 0 - wi1)
hollow = loft(hA, hB)
flange = union(plate, beadUp)
flange = subtract(flange, hollow)
flange = rotateY(flange, FA)
flange = translate(flange, xE + t3 * fc, 0, 0 - t3 * fs)
xWt = xW + T / sa - T / ta
xEt = xE + T * Math.tan(FA * d2r / 2)
p1x = xEt - DT
s1 = p1x - xWt
s2 = 0 - s1 * ca + Math.sqrt(s1 * s1 * ca * ca - s1 * s1 + DC * DC)
p2x = xWt - s2 * ca
p2z = T + s2 * sa
bx = 1 - ca
bn = Math.sqrt(bx * bx + sa * sa)
qx = xWt - bx / bn
qz = T - sa / bn
dx = (p2x - p1x) / DC
dz = (p2z - T) / DC
nx = 0 - dz
nz = dx
ax = p1x + T * nx - 1.5 * dx
az = T + T * nz - 1.5 * dz
gx = p2x + T * nx + 1.5 * dx
gz = p2z + T * nz + 1.5 * dz
gA = sketch("xz", DY - 3)
gA.polygon([[p2x, p2z], [p1x, T], [qx, qz]])
gB = sketch("xz", DY + 3)
gB.polygon([[p2x, p2z], [p1x, T], [qx, qz]])
gusset = loft(gA, gB)
kA = sketch("xz", DY - 1.4)
kA.polygon([[gx, gz], [ax, az], [ax + 8 * nx, az + 8 * nz], [gx + 8 * nx, gz + 8 * nz]])
kB = sketch("xz", DY + 1.4)
kB.polygon([[gx, gz], [ax, az], [ax + 8 * nx, az + 8 * nz], [gx + 8 * nx, gz + 8 * nz]])
groove = loft(kA, kB)
gusset2 = mirror(gusset, "xz")
groove2 = mirror(groove, "xz")
half = union(bend1, wall)
half = union(half, bend2)
half = union(half, flat)
half = union(half, bend3)
half = union(half, flange)
half = union(half, gusset)
half = union(half, gusset2)
half = subtract(half, groove)
half = subtract(half, groove2)
other = mirror(half, "yz")
part = union(crown, half)
part = union(part, other)
slotCore = box(SW, SL - SW, 20)
slotEndA = cylinder(20, SW / 2)
slotEndA = translate(slotEndA, 0, (SL - SW) / 2, 0)
slotEndB = cylinder(20, SW / 2)
slotEndB = translate(slotEndB, 0, 0 - (SL - SW) / 2, 0)
slot = union(slotCore, slotEndA)
slot = union(slot, slotEndB)
slot = translate(slot, 0, 0, -5)
slotR = translate(slot, SP / 2, 0, 0)
slotL = translate(slot, 0 - SP / 2, 0, 0)
part = subtract(part, slotR)
part = subtract(part, slotL)
part = translate(part, 0, 0, DR)
bracket = formedSheet(part, T, "B Part Front Mtg Bkt 2A040511B016")
bracket = color(bracket, "#7a8a9a", "bPartFrontMtgBkt")
bracket