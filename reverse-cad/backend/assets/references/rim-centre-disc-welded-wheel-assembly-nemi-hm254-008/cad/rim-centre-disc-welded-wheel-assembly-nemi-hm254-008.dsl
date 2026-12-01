DB = Param.number("Disc bore 274.4", 274.4, 270, 280, 0.1)
DOD = Param.number("Disc OD 316 (TBC)", 316, 300, 330, 0.5)
DT = Param.number("Disc thickness 3", 3, 2, 5, 0.1)
SOD = Param.number("Shell OD 274", 274, 260, 290, 0.5)
SW = Param.number("Shell width 72", 72, 50, 100, 0.5)
SL = Param.number("Shell land diameter 258", 258, 250, 266, 0.5)
SM = Param.number("Shell middle bore 262 (measured)", 262, 256, 268, 0.5)
LW = Param.number("Shell land width 13 (measured)", 13, 5, 25, 0.5)
AW = Param.number("Weld throat a3", 3, 2, 5, 0.5)
WL = Param.number("Stitch length 30", 30, 10, 60, 1)
RMIN = Param.number("Minimum edge radius 0.3 (edges broken 0.3)", 0.3, 0.2, 1, 0.05)
BS = Param.number("Rim bead seat diameter 355.6 (14 in)", 355.6, 340, 370, 0.1)
RWI = Param.number("Rim width between flanges 54.6 (2.15 in)", 54.6, 45, 65, 0.1)
RT = Param.number("Rim sheet thickness 2.5 (measured)", 2.5, 1.5, 4, 0.1)
FH = Param.number("Rim flange height 10.4 (measured)", 10.4, 6, 15, 0.1)
TOD = Param.number("Tyre OD 517.6 (90/90-14)", 517.6, 480, 560, 0.5)
TW = Param.number("Tyre section as drawn 84 (90/90 nominal)", 84, 70, 100, 1)
rs = SOD / 2
rl = SL / 2
rm = SM / 2
hw = SW / 2
shSk = sketch("xz")
shSk.polygon([[rl, 0 - hw], [rl, LW - hw], [rm, LW - hw], [rm, hw - LW], [rl, hw - LW], [rl, hw], [rs, hw], [rs, 0 - hw]])
shellRaw = revolve(shSk)
cornerZone = subtract(translate(cylinder(SW + 10, rs + 3), 0, 0, 0 - hw - 5), translate(cylinder(SW + 10, rs - 3), 0, 0, 0 - hw - 5))
shell = fillet(shellRaw, 1.5, cornerZone)
shell = fillet(shell, RMIN, "break")
rb = DB / 2
ro = DOD / 2
dh = DT / 2
dSk = sketch("xz")
dSk.polygon([[rb, 0 - dh], [rb, dh], [ro, dh], [ro, 0 - dh]])
disc = revolve(dSk)
disc = fillet(disc, RMIN, "break")
rw0 = ro + 0.1
rw1 = rw0 + RT
rbs = BS / 2
rbu = rbs - RT
rft = rbs + FH
af = RWI / 2
afo = af + RT
aw0 = 15.25
aw1 = 20.5
au1 = 13.395
au2 = 18.64
rSk = sketch("xz")
rSk.polygon([[rft, 0 - afo], [rbu, 0 - afo], [rbu, 0 - aw1], [rw0, 0 - aw0], [rw0, aw0], [rbu, aw1], [rbu, afo], [rft, afo], [rft, af], [rbs, af], [rbs, au2], [rw1, au1], [rw1, 0 - au1], [rbs, 0 - au2], [rbs, 0 - af], [rft, 0 - af]])
rim = revolve(rSk)
rim = fillet(rim, RMIN, "break")
trr = TW / 2
trc = TOD / 2 - trr
toSk = sketch("xz")
toSk.circle(trc, 0, trr)
tiSk = sketch("xz")
tiSk.circle(trc, 0, trr - 7)
tyre = subtract(revolve(toSk), revolve(tiSk))
tyre = subtract(tyre, translate(cylinder(200, rft + 0.05), 0, 0, -100))
bSk = sketch("xz")
bSk.polygon([[rbs + 0.05, 20], [rbs + 0.05, af - 0.05], [rft + 0.6, af - 0.05], [rft + 0.6, 20]])
beadF = revolve(bSk)
beadB = mirror(beadF, "xy")
tyre = union(tyre, beadF)
tyre = union(tyre, beadB)
tyre = fillet(tyre, RMIN, "break")
leg = AW * 1.41421356
thS = WL / rs * 57.29578
wsSk = sketch("xz")
wsSk.polygon([[rs, dh], [rs, dh + leg], [rs + leg, dh]])
stS = revolve(wsSk, { angle: thS, axis: "z" })
stS = fillet(fillet(stS, RMIN, "break"), RMIN, "break")
stS = rotateZ(stS, 0 - thS / 2)
wShellF = circularPattern(stS, 6)
wShellB = mirror(wShellF, "xy")
thR = WL / ro * 57.29578
wrSk = sketch("xz")
wrSk.polygon([[rw0 - leg, dh], [rw0, dh + leg], [rw0, dh]])
stR = revolve(wrSk, { angle: thR, axis: "z" })
stR = fillet(fillet(stR, RMIN, "break"), RMIN, "break")
stR = rotateZ(stR, 30 - thR / 2)
wRimF = circularPattern(stR, 6)
wRimB = mirror(wRimF, "xy")
z0 = TOD / 2
shellP = translate(rotateX(shell, 90), 0, 0, z0)
discP = translate(rotateX(disc, 90), 0, 0, z0)
rimP = translate(rotateX(rim, 90), 0, 0, z0)
tyreP = translate(rotateX(tyre, 90), 0, 0, z0)
wsFP = translate(rotateX(wShellF, 90), 0, 0, z0)
wsBP = translate(rotateX(wShellB, 90), 0, 0, z0)
wrFP = translate(rotateX(wRimF, 90), 0, 0, z0)
wrBP = translate(rotateX(wRimB, 90), 0, 0, z0)
assembly(body("Rim centre disc", discP, "#8a96a3"), body("Rotor shell", shellP, "#5a6470"), body("Rim 14 x 2.15 MT", rimP, "#b8bec6"), body("Tyre 90/90-14 (ref.)", tyreP, "#1e1e1e"), body("Fillet weld a3 6x30 disc to shell", wsFP, "#c08a3e"), body("Fillet weld a3 6x30 disc to shell", wsBP, "#c08a3e"), body("Fillet weld a3 6x30 disc to rim", wrFP, "#c08a3e"), body("Fillet weld a3 6x30 disc to rim", wrBP, "#c08a3e"))