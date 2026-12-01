T = Param.number("Sheet thickness 2.5 (E34)", 2.5, 1, 5, 0.1)
RB = Param.number("Inside bend radius R2 (note: unspecified radius 2.0)", 2, 0.5, 6, 0.1)
KF = Param.number("K-factor 0.40 (assumed, R/T 0.8)", 0.4, 0.2, 0.5, 0.01)
SPAN = Param.number("Span between tab inner faces 296.4", 296.4, 200, 400, 0.1)
WID = Param.number("Arm width over web 30", 30, 20, 40, 0.1)
NOTCH = Param.number("Head tube notch width 42.7", 42.7, 30, 60, 0.1)
RN = Param.number("Notch radius R21", 21, 15, 30, 0.1)
ZA = Param.number("Notch arc centre 6.3 back (scaled)", 6.3, 0, 15, 0.1)
ARM = Param.number("Arm angle 16.5 deg", 16.5, 5, 30, 0.1)
TABA = Param.number("Tab to arm angle 106.5 deg", 106.5, 90, 130, 0.1)
HT = Param.number("Overall depth 81 (to the tab backs)", 81, 60, 100, 0.1)
HD = Param.number("Arm hole dia 10.6", 10.6, 5, 15, 0.1)
HX = Param.number("Arm hole from notch side 16", 16, 5, 40, 0.1)
HW = Param.number("Arm hole from web face 16.5", 16.5, 5, 25, 0.1)
SL = Param.number("Tab slot length 12", 12, 9, 20, 0.1)
SW = Param.number("Tab slot width 9", 9, 4, 12, 0.1)
SZ = Param.number("Tab slot depth 63.2", 63.2, 50, 75, 0.1)
SY = Param.number("Tab slot from web face 36", 36, 20, 50, 0.1)
AL = Param.number("Tab lobe angle 48.2 deg (fitted to the 54 reach)", 48.2, 30, 60, 0.1)
HWL = Param.number("Tab lobe half width 12 (scaled)", 12, 8, 16, 0.1)
RT = Param.number("Tab upper corner radius R10 (scaled)", 10, 2, 15, 0.1)
RA = Param.number("Arm inner corner radius R5 (scaled)", 5, 1, 8, 0.1)
RC = Param.number("Outline corner radius R2 (note: unspecified radius 2.0)", 2, 0.5, 5, 0.1)
c = Math.cos(ARM * Math.PI / 180)
sn = Math.sin(ARM * Math.PI / 180)
tn = sn / c
XO = SPAN / 2 + T
XI = SPAN / 2
XN = NOTCH / 2
zv = 0 - XN * tn
zc = zv + XO * tn
BA = 180 - TABA
SB = (RB + T) * Math.sin(BA * Math.PI / 360) / Math.cos(BA * Math.PI / 360)
ZL = zc + SB + 3.3
PW = WID - T - RB
YC = PW / 2 - WID / 2
sm = sheet(T, RB, KF)
sm.name("Head Tube Support Bracket 2A040511B069")
sm.profile([[0 - XO, ZL], [0 - XO, zc], [0, zv], [XO, zc], [XO, ZL]], PW, "left")
plates = sm.solid()
plates = translate(plates, 0, YC, 0)
OB = T + RB
sE = XO / c - SB
xw = sE * c - OB * sn
zw = zv + sE * sn + OB * c
xe = xw - ((47 - zw) / c) * sn
zap = zv + OB / c
wk1 = sketch("xz", WID / 2 - T)
wk1.polygon([[0 - xe, 47], [-142.8, 47.55], [-140.6, 49.1], [-138.4, 50.15], [-134.7, 50.15], [-28.85, 31.3], [-21, 29.95], [-17.5, 30], [-13.6, 30.46], [-9.1, 31.95], [-4.6, 33.06], [0, 33.43], [4.6, 33.06], [9.1, 31.95], [13.6, 30.46], [17.5, 30], [21, 29.95], [28.85, 31.3], [134.7, 50.15], [138.4, 50.15], [140.6, 49.1], [142.8, 47.55], [xe, 47], [xw, zw], [0, zap], [0 - xw, zw]])
wk2 = sketch("xz", WID / 2)
wk2.polygon([[0 - xe, 47], [-142.8, 47.55], [-140.6, 49.1], [-138.4, 50.15], [-134.7, 50.15], [-28.85, 31.3], [-21, 29.95], [-17.5, 30], [-13.6, 30.46], [-9.1, 31.95], [-4.6, 33.06], [0, 33.43], [4.6, 33.06], [9.1, 31.95], [13.6, 30.46], [17.5, 30], [21, 29.95], [28.85, 31.3], [134.7, 50.15], [138.4, 50.15], [140.6, 49.1], [142.8, 47.55], [xe, 47], [xw, zw], [0, zap], [0 - xw, zw]])
web = loft(wk1, wk2)
s0 = 15
LR = sE - s0
ringO = cylinder(LR, RB + T)
ringI = cylinder(LR + 2, RB)
ringI = translate(ringI, 0, 0, -1)
ring = subtract(ringO, ringI)
qbox = box(RB + T + 1, RB + T + 1, LR)
qbox = translate(qbox, (RB + T + 1) / 2, 0 - (RB + T + 1) / 2, 0)
ring = intersect(ring, qbox)
ring = rotateZ(ring, 90)
ring = rotateY(ring, 90 - ARM)
bendR = translate(ring, s0 * c - OB * sn, WID / 2 - OB, zv + s0 * sn + OB * c)
bendL = mirror(bendR, "yz")
sa = Math.sin(AL * Math.PI / 180)
ca = Math.cos(AL * Math.PI / 180)
LE = RC + (HT - SZ - RC - (HWL - RC) * sa) / ca
zb = zc + SB + 0.5
p4aw = SY + (LE - RC) * sa + HWL * ca
p4az = SZ + (LE - RC) * ca - HWL * sa
p4bw = SY + LE * sa + (HWL - RC) * ca
p4bz = SZ + LE * ca - (HWL - RC) * sa
p5bw = SY + LE * sa - (HWL - RC) * ca
p5bz = SZ + LE * ca + (HWL - RC) * sa
p5aw = SY + (LE - RC) * sa - HWL * ca
p5az = SZ + (LE - RC) * ca + HWL * sa
p6z = SZ + HWL * sa + (OB - (SY - HWL * ca)) * ca / sa
YW = WID / 2
yc = YW - OB - RT
zt1 = p6z - RT * Math.sin(AL * Math.PI / 360) / Math.cos(AL * Math.PI / 360)
yt2 = yc + RT * ca
zt2 = zt1 + RT * sa
tk1 = sketch("yz", XI)
tk1.line(YW - OB, zb, YW - OB, zt1)
tk1.arc(yc, zt1, RT, 0, AL)
tk1.line(yt2, zt2, YW - p5aw, p5az)
tk1.line(YW - p5aw, p5az, YW - p5bw, p5bz)
tk1.line(YW - p5bw, p5bz, YW - p4bw, p4bz)
tk1.line(YW - p4bw, p4bz, YW - p4aw, p4az)
tk1.line(YW - p4aw, p4az, YW - WID, zb)
tk1.line(YW - WID, zb, YW - OB, zb)
tk2 = sketch("yz", XO)
tk2.line(YW - OB, zb, YW - OB, zt1)
tk2.arc(yc, zt1, RT, 0, AL)
tk2.line(yt2, zt2, YW - p5aw, p5az)
tk2.line(YW - p5aw, p5az, YW - p5bw, p5bz)
tk2.line(YW - p5bw, p5bz, YW - p4bw, p4bz)
tk2.line(YW - p4bw, p4bz, YW - p4aw, p4az)
tk2.line(YW - p4aw, p4az, YW - WID, zb)
tk2.line(YW - WID, zb, YW - OB, zb)
tabR = loft(tk1, tk2)
cc = cylinder(T, RC)
cc = rotateY(cc, 90)
ccA = translate(cc, XI, YW - (SY + (LE - RC) * sa + (HWL - RC) * ca), SZ + (LE - RC) * ca - (HWL - RC) * sa)
ccB = translate(cc, XI, YW - (SY + (LE - RC) * sa - (HWL - RC) * ca), SZ + (LE - RC) * ca + (HWL - RC) * sa)
tabR = union(tabR, ccA)
tabR = union(tabR, ccB)
tabL = mirror(tabR, "yz")
body = union(plates, web)
body = union(body, bendR)
body = union(body, bendL)
body = union(body, tabR)
body = union(body, tabL)
nbox = box(NOTCH, 100, ZA + 30)
nbox = translate(nbox, 0, 0, -30)
ncyl = cylinder(100, RN)
ncyl = rotateX(ncyl, 90)
ncyl = translate(ncyl, 0, 50, ZA)
ctb = box(RA + 1, RA + 1, 20)
ctb = translate(ctb, XN + (RA + 1) / 2 - 1, (RA + 1) / 2 - 1 - WID / 2, -5)
ctc = cylinder(24, RA)
ctc = translate(ctc, XN + RA, RA - WID / 2, -7)
cornR = subtract(ctb, ctc)
cornL = mirror(cornR, "yz")
body = subtract(body, cornR)
body = subtract(body, cornL)
body = subtract(body, nbox)
body = subtract(body, ncyl)
xh = XN + HX
zh = zv + (xh + 0.5 * T * sn) * tn + 0.5 * T * c
hcyl = cylinder(30, HD / 2)
hcyl = translate(hcyl, 0, 0, -15)
holeR = rotateY(hcyl, 0 - ARM)
holeR = translate(holeR, xh, YW - HW, zh)
holeL = mirror(holeR, "yz")
body = subtract(body, holeR)
body = subtract(body, holeL)
sbx = box(SL - SW, SW, T + 4)
sbx = translate(sbx, 0, 0, -2)
sc1 = cylinder(T + 4, SW / 2)
sc1 = translate(sc1, (SL - SW) / 2, 0, -2)
sc2 = cylinder(T + 4, SW / 2)
sc2 = translate(sc2, 0 - (SL - SW) / 2, 0, -2)
slot = union(sbx, sc1)
slot = union(slot, sc2)
slot = rotateY(slot, 90)
slot = rotateX(slot, AL - 90)
slotR = translate(slot, XI, YW - SY, SZ)
slotL = mirror(slotR, "yz")
body = subtract(body, slotR)
body = subtract(body, slotL)
body = rotateX(body, 90)
body = rotateZ(body, 180)
WMAX = SY + (LE - RC) * sa + (HWL - RC) * ca + RC
body = translate(body, 0, 0, WMAX - WID / 2)
body = color(body, "#8a96a3", "Head Tube Support Bracket")
body