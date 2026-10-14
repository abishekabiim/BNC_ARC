tipD = Param.number("Terminal tip dia", 2.8)
tipL = Param.number("Terminal cone length", 4.9)
neckD = Param.number("Terminal neck dia", 3.3)
neckL = Param.number("Terminal neck length", 3.1)
shaftD = Param.number("Insulator dia", 7.5)
shaftL = Param.number("Insulator length", 15)
hexAF = Param.number("Hex across flats", 12.5)
hexL = Param.number("Hex length", 5)
collarD = Param.number("Collar dia", 11.4)
lipL = Param.number("Collar lip", 0.7)
grooveR = Param.number("Undercut radius", 1.4)
bandL = Param.number("Collar band", 3.6)
seatD = Param.number("Seat dia", 10.2)
seatL = Param.number("Seat width", 1.2)
threadD = Param.number("Thread major dia", 9)
threadL = Param.number("Thread length", 17.4)
pitch = Param.number("Thread pitch", 2)
crestR = Param.number("Thread crest radius", 0.2)
noseD = Param.number("Shell bore dia", 5.3)
insTipD = Param.number("Insulator nose tip dia", 2.9)
elecD = Param.number("Centre electrode dia", 0.9)
gndW = Param.number("Ground electrode width", 2)
gndT = Param.number("Ground electrode thickness", 1)
reach = Param.number("Firing end reach", 6.4)
rimR = Param.number("Shell rim radius", 0.4)
coneAng = Param.number("Terminal cone angle", 110.4)

coneD = tipD + 2 * tipL * Math.tan((coneAng - 90) * Math.PI / 180)
zNeck = tipL
zShaft = zNeck + neckL
zHex = zShaft + shaftL
zCollar = zHex + hexL
grooveW = 35.2 - zCollar - lipL - bandL - seatL
zGroove = zCollar + lipL + grooveW / 2
zSeat = zCollar + lipL + grooveW + bandL
zThread = zSeat + seatL
zEnd = zThread + threadL
noseL = 1.7
zNoseEnd = zEnd + noseL
zTip = zEnd + reach

termCone = cylinder(tipL, tipD / 2, coneD / 2)
termNeck = cylinder(neckL + 0.2, neckD / 2)
termNeck = translate(termNeck, 0, 0, zNeck - 0.1)
insul = cylinder(shaftL + 0.2, shaftD / 2)
insul = translate(insul, 0, 0, zShaft - 0.1)

hb1 = box(hexAF, 40, hexL)
hb2 = rotateZ(hb1, 60)
hb3 = rotateZ(hb1, 120)
hexP = intersect(intersect(hb1, hb2), hb3)
// The nut has FLAT hexagon faces over most of its height with a short chamfer at each
// end -- see the drawing's isometric. Chamfering across the full half-height (as before)
// left no parallel flats at all and the nut read as a barrel.
hexAC = hexAF / Math.cos(30 * Math.PI / 180)
chamf = Param.number("Hex end chamfer", 1, 0.2, 2)
chA = cylinder(chamf, hexAF / 2, hexAC / 2)
chMid = cylinder(hexL - 2 * chamf, hexAC / 2 + 0.5)
chMid = translate(chMid, 0, 0, chamf)
chB = cylinder(chamf, hexAC / 2, hexAF / 2)
chB = translate(chB, 0, 0, hexL - chamf)
hexCh = union(union(chA, chMid), chB)
hexNut = intersect(hexP, hexCh)
hexNut = translate(hexNut, 0, 0, zHex)

gHalf = grooveW / 2
gRing = collarD / 2 + Math.sqrt(grooveR * grooveR - gHalf * gHalf)
dt = grooveW / 6
t0 = 0 - gHalf
t1 = t0 + dt
t2 = t1 + dt
t3 = t2 + dt
t4 = t3 + dt
t5 = t4 + dt
t6 = t5 + dt
r0 = gRing - Math.sqrt(grooveR * grooveR - t0 * t0)
r1 = gRing - Math.sqrt(grooveR * grooveR - t1 * t1)
r2 = gRing - Math.sqrt(grooveR * grooveR - t2 * t2)
r3 = gRing - Math.sqrt(grooveR * grooveR - t3 * t3)
r4 = gRing - Math.sqrt(grooveR * grooveR - t4 * t4)
r5 = gRing - Math.sqrt(grooveR * grooveR - t5 * t5)
r6 = gRing - Math.sqrt(grooveR * grooveR - t6 * t6)
g1 = translate(cylinder(dt, r0, r1), 0, 0, zGroove + t0)
g2 = translate(cylinder(dt, r1, r2), 0, 0, zGroove + t1)
g3 = translate(cylinder(dt, r2, r3), 0, 0, zGroove + t2)
g4 = translate(cylinder(dt, r3, r4), 0, 0, zGroove + t3)
g5 = translate(cylinder(dt, r4, r5), 0, 0, zGroove + t4)
g6 = translate(cylinder(dt, r5, r6), 0, 0, zGroove + t5)
lip = cylinder(lipL + 0.1, collarD / 2)
lip = translate(lip, 0, 0, zCollar - 0.1)
band = cylinder(bandL + 0.1, collarD / 2)
band = translate(band, 0, 0, zGroove + gHalf)
grooveBody = union(union(union(g1, g2), union(g3, g4)), union(g5, g6))
collar = union(union(lip, grooveBody), band)

seat = cylinder(seatL + 0.1, seatD / 2)
seat = translate(seat, 0, 0, zSeat)

minorR = threadD / 2 - 0.5
core = cylinder(threadL + 0.1, minorR)
core = translate(core, 0, 0, zThread)
fl = (pitch - 0.4) / 2
rUp = cylinder(fl, minorR, threadD / 2)
rTop = cylinder(0.4, threadD / 2)
rTop = translate(rTop, 0, 0, fl)
rDn = cylinder(fl, threadD / 2, minorR)
rDn = translate(rDn, 0, 0, fl + 0.4)
ridge = union(union(rUp, rTop), rDn)
ridge = fillet(ridge, crestR)
ridge = translate(ridge, 0, 0, zThread + 0.7)
ridges = linearPattern(ridge, 8, 0, 0, pitch)
thread = union(core, ridges)

rimO = cylinder(noseL + 3, 3.5)
rimI = cylinder(noseL + 5, noseD / 2)
rimI = translate(rimI, 0, 0, 3)
rim = subtract(rimO, rimI)
rim = fillet(rim, rimR)
rim = translate(rim, 0, 0, zEnd - 3)

insNose = cylinder(3 + 2 + noseL, noseD / 2 - 0.4, insTipD / 2)
insNose = translate(insNose, 0, 0, zEnd - 3)
zInsTip = zNoseEnd + 2
elec = cylinder(zTip - gndT - 1 - zInsTip + 0.2, elecD / 2)
elec = translate(elec, 0, 0, zInsTip - 0.2)

legZ0 = zNoseEnd - 0.5
leg = box(gndT, gndW, zTip - legZ0)
leg = translate(leg, -3, 0, legZ0)
bar = box(4.5, gndW, gndT)
bar = translate(bar, -1.25, 0, zTip - gndT)
gnd = union(leg, bar)

b1 = union(termCone, termNeck)
b2 = union(b1, insul)
b3 = union(b2, hexNut)
b4 = union(b3, collar)
b5 = union(b4, seat)
b6 = union(b5, thread)
b7 = union(b6, rim)
b8 = union(b7, insNose)
b9 = union(b8, elec)
b10 = union(b9, gnd)
plug = rotateY(b10, 90)
plug = color(plug, "#8a9099", "sparkPlugSteel")
plug