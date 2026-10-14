// RELAY ENCLOSURE TOP BOX - drawing 2A040114B004 (BITS), ABS, THK 3 mm, first-angle sheet.
// Z is the mould's pull direction: z = 0 the end of the lip (open side), z = 2 the shoulder (parting plane,
// where the OD holds), z = 20 the closed top. +Y is the cable-notch end; +X the side boss A stands on.
// Every wall carries the sheet's (1.5 deg) draft: the outside and the cavity are tilted about the shoulder
// plane, so the wall stays 3 thick all the way up.
W = Param.number("Width OD 52", 52, 40, 70, 0.1)
L = Param.number("Length OD 100", 100, 80, 130, 0.1)
H = Param.number("Height 20", 20, 14, 30, 0.1)
DEPTH = Param.number("Inner depth 17", 17, 10, 26, 0.1)
T = Param.number("Wall THK 3", 3, 2, 4, 0.1)
DRAFT = Param.number("Draft angle 1.5 deg", 1.5, 0.5, 3, 0.1)
LIPH = Param.number("Lip height 2", 2, 1, 4, 0.1)
LIPW = Param.number("Lip width 49", 49, 44, 51, 0.1)
LIPL = Param.number("Lip length 96.8", 96.8, 90, 99, 0.1)
LIPGAP = Param.number("Lip break on end wall 25", 25, 5, 40, 0.1)
BD = Param.number("Boss dia 8.5", 8.5, 6, 12, 0.1)
BX = Param.number("Boss from side 11", 11, 8, 20, 0.1)
BY = Param.number("Boss from end 10", 10, 8, 20, 0.1)
SX = Param.number("Boss spacing 30", 30, 10, 34, 0.1)
SY = Param.number("Boss spacing 80", 80, 40, 84, 0.1)
BF = Param.number("Boss face above lip end 2.1", 2.1, 2, 6, 0.1)
MD = Param.number("Insert thread M5", 5, 3, 6, 0.1)
INS = Param.number("Insert depth 8", 8, 4, 12, 0.1)
WEBGAP = Param.number("Boss web end above lip end 8", 8, 4, 14, 0.1)
ND = Param.number("Cable notch dia 11", 11, 6, 16, 0.1)
RIBW = Param.number("Rib face spacing 42.7", 42.7, 38, 45, 0.1)
RIBGAP = Param.number("Rib end to open face 7", 7, 3, 12, 0.1)
GW = Param.number("Grip groove width 3 TYP", 3, 1, 5, 0.1)
GS = Param.number("Grip groove gap 3 TYP", 3, 1, 5, 0.1)
GH = Param.number("Grip groove height 11", 11, 5, 15, 0.1)
GD = Param.number("Grip groove depth 0.2", 0.2, 0.1, 0.6, 0.05)
LGW = Param.number("Logo height 8", 8, 4, 12, 0.1)
LGL = Param.number("Logo length 30", 30, 20, 40, 0.1)
LGX = Param.number("Logo from side 29", 29, 15, 40, 0.1)
RT = Param.number("Top edge radius (fitted) 3.5", 3.5, 3.2, 5, 0.1)
RV = Param.number("Corner radius in plan (fitted) 3", 3, 2, 5, 0.1)
EH = Param.number("Logo raised (fitted) 0.3", 0.3, 0.1, 1, 0.05)
RMIN = Param.number("Minimum edge radius 0.5", 0.5, 0.2, 0.6, 0.05)
// ---- NO SHARP EDGES. Every edge the sheet does not dimension carries the minimum radius RMIN; each round is
// made on a simple solid (the block, the lip, the hollow) BEFORE the solids are joined or cut.
// ---- outside: block from the shoulder up, corners rounded in plan, THEN drafted, then its top and shoulder edges.
// The shoulder round takes a few hundredths off the widest section, so the block starts that much wider:
// the finished part measures OD exactly.
da = DRAFT * Math.PI / 180
odc = RMIN * Math.sin(da) / Math.tan((Math.PI / 2 - da) / 2)
outer = translate(box(W + 2 * odc, L + 2 * odc, H - LIPH), 0, 0, LIPH)
midBand = translate(box(W + 10, L + 10, 6), 0, 0, (H + LIPH) / 2 - 3)
outer = fillet(outer, RV, midBand)
outer = draft(outer, { angle: DRAFT, direction: "z", neutral: LIPH })
topBand = translate(box(W + 10, L + 10, 2), 0, 0, H - 1)
outer = fillet(outer, RT, topBand)
lowBand = translate(box(W + 10, L + 10, 1), 0, 0, LIPH - 0.5)
outer = fillet(outer, RMIN, lowBand)
// ---- the lip (tongue) below the shoulder: corners concentric with the body's, tip edge rounded
lip = box(LIPW, LIPL, LIPH + 0.5)
lipBand = translate(box(W, L, 1), 0, 0, LIPH / 2)
lip = fillet(lip, RV - (W - LIPW) / 2, lipBand)
// the lip is broken for LIPGAP on the -Y end wall, from its +X corner. Cut from the lip while it is a plain
// block, and the upright edges of the break rounded here - before the lip is joined to anything.
lipCut = translate(box(LIPGAP + 1, 4, LIPH + 2), LIPW / 2 - LIPGAP / 2 + 0.5, 2 - L / 2, -1)
lip = subtract(lip, lipCut)
lip = fillet(lip, RMIN, lipBand)
lipTip = translate(box(W, L, 1), 0, 0, -0.5)
lip = fillet(lip, RMIN, lipTip)
shell = union(outer, lip)
lipRoot = translate(box(W, L, 0.4), 0, 0, LIPH - 0.2)
shell = fillet(shell, RMIN, lipRoot)
// ---- grip grooves: 9 on each long side, GD deep INTO the drafted wall (the cutter leans with it). They are
// shallower than RMIN and stay crisp - cut after the shoulder is rounded, all 18 in one cut.
gBar = translate(box(2, GW, GH - GW / 2 + 1), 1, 0, -1)
gEnd = translate(rotateY(cylinder(2, GW / 2), 90), 0, 0, GH - GW / 2)
groove = union(gBar, gEnd)
gR = translate(rotateY(groove, 0 - DRAFT), W / 2 - GD, 0, LIPH)
gL = translate(rotateY(rotateZ(groove, 180), DRAFT), GD - W / 2, 0, LIPH)
gp = GW + GS
grooves = union(gR, gL)
grooves = union(grooves, translate(gR, 0, -4 * gp, 0))
grooves = union(grooves, translate(gR, 0, -3 * gp, 0))
grooves = union(grooves, translate(gR, 0, -2 * gp, 0))
grooves = union(grooves, translate(gR, 0, -1 * gp, 0))
grooves = union(grooves, translate(gR, 0, gp, 0))
grooves = union(grooves, translate(gR, 0, 2 * gp, 0))
grooves = union(grooves, translate(gR, 0, 3 * gp, 0))
grooves = union(grooves, translate(gR, 0, 4 * gp, 0))
grooves = union(grooves, translate(gL, 0, -4 * gp, 0))
grooves = union(grooves, translate(gL, 0, -3 * gp, 0))
grooves = union(grooves, translate(gL, 0, -2 * gp, 0))
grooves = union(grooves, translate(gL, 0, -1 * gp, 0))
grooves = union(grooves, translate(gL, 0, gp, 0))
grooves = union(grooves, translate(gL, 0, 2 * gp, 0))
grooves = union(grooves, translate(gL, 0, 3 * gp, 0))
grooves = union(grooves, translate(gL, 0, 4 * gp, 0))
shell = subtract(shell, grooves)
// ---- the BOOM logo, raised on the top face: LGW high, LGL long, its top edge LGX from the +X side.
// It reads from the notch end towards the other end, letter tops towards +X (as the top view draws it).
// Where it starts along the length is not dimensioned: 62 from the notch end, read off the top view.
lx1 = W / 2 - LGX
lx0 = lx1 - LGW
lxc = (lx0 + lx1) / 2
ly = L / 2 - 62
ls = 1.1
lh = EH + 0.2
bw = LGW / 2 + ls / 4
bowlOut = union(translate(box(bw, 2.225, lh), 0, -2.2125, 0), translate(cylinder(lh, bw / 2), 0, -3.325, 0))
bowlIn = union(translate(box(bw - 2 * ls, 2.225, lh + 1), 0, -2.2125, -0.5), translate(cylinder(lh + 1, bw / 2 - ls), 0, -3.325, -0.5))
bowl = subtract(bowlOut, bowlIn)
logo = translate(box(LGW, ls, lh), lxc, ly - ls / 2, 0)
logo = union(logo, translate(bowl, lx0 + bw / 2, ly, 0))
logo = union(logo, translate(bowl, lx1 - bw / 2, ly, 0))
ringA = subtract(cylinder(lh, LGW / 2), translate(cylinder(lh + 1, LGW / 2 - ls), 0, 0, -0.5))
logo = union(logo, translate(ringA, lxc, ly - 10.4, 0))
ringB = subtract(cylinder(lh, 3.4), translate(cylinder(lh + 1, 3.4 - ls), 0, 0, -0.5))
logo = union(logo, translate(ringB, lxc, ly - 15.6, 0))
logo = union(logo, translate(box(LGW, ls, lh), lxc, ly - 19.8 - ls / 2, 0))
logo = union(logo, translate(box(LGW, ls, lh), lxc, ly - LGL + ls / 2, 0))
mAx = lx0 + 2.5
mAy = ly - (19.8 + LGL) / 2
mDx = lx1 - ls / 2 - mAx
mDy = (LGL - 19.8) / 2 - ls / 2
mLen = Math.sqrt(mDx * mDx + mDy * mDy)
mAng = Math.atan2(mDy, mDx) * 180 / Math.PI
mBar = box(mLen + ls / 2, ls, lh)
logo = union(logo, translate(rotateZ(mBar, mAng), mAx + mDx / 2, mAy + mDy / 2, 0))
logo = union(logo, translate(rotateZ(mBar, 0 - mAng), mAx + mDx / 2, mAy - mDy / 2, 0))
shell = union(shell, translate(logo, 0, 0, H - 0.2))
// ---- cable notch: half of a dia ND hole through the +Y end wall, centred on the lip end
notch = translate(rotateX(cylinder(T + 6, ND / 2), 90), 0, L / 2 + 2, 0)
shell = subtract(shell, notch)
// ---- the hollow: same draft about the same plane, so the wall is T everywhere
cav = translate(box(W - 2 * T, L - 2 * T, DEPTH + 1), 0, 0, -1)
cav = draft(cav, { angle: DRAFT, direction: "z", neutral: LIPH })
// (its ceiling edge is rounded with every other edge of the hollow, below: one radius, one operation)
// ---- what stands inside the hollow: side-wall ribs (faces RIBW apart, ends RIBGAP above the lip end,
// full-round tips), two insert bosses with their holes, and a web from each boss to its side wall
ribT = 1.5
ribL = W / 2 - T + 1 - RIBW / 2
ribX = RIBW / 2 + ribL / 2
ribBar = translate(box(ribL, ribT, DEPTH + 0.5 - RIBGAP - ribT / 2), 0, 0, RIBGAP + ribT / 2)
ribTip = translate(rotateY(cylinder(ribL, ribT / 2), 90), 0 - ribL / 2, 0, RIBGAP + ribT / 2)
rib = union(ribBar, ribTip)
inner = translate(rib, ribX, 17, 0)
inner = union(inner, translate(rib, ribX, 9.4, 0))
inner = union(inner, translate(rib, ribX, -9.4, 0))
inner = union(inner, translate(rib, ribX, -17, 0))
inner = union(inner, translate(rib, 0 - ribX, 17, 0))
inner = union(inner, translate(rib, 0 - ribX, 9.4, 0))
inner = union(inner, translate(rib, 0 - ribX, -9.4, 0))
inner = union(inner, translate(rib, 0 - ribX, -17, 0))
bx = W / 2 - BX
by = L / 2 - BY
bossH = DEPTH + 0.5 - BF
webL = W / 2 - T + 1 - bx
webH = DEPTH + 0.5 - WEBGAP
boss = subtract(translate(cylinder(bossH, BD / 2), 0, 0, BF), translate(cylinder(INS + 1, MD / 2), 0, 0, BF - 1))
inner = union(inner, translate(box(webL, 1.2, webH), bx + webL / 2, by, WEBGAP))
inner = union(inner, translate(boss, bx, by, 0))
inner = union(inner, translate(box(webL, 1.2, webH), bx - SX - webL / 2, by - SY, WEBGAP))
inner = union(inner, translate(boss, bx - SX, by - SY, 0))
// ---- the hollow as ONE solid (a slab under the lip end makes the rim an edge of it too): all its edges
// rounded together. Inside edges are edges of the void.
hollow = subtract(cav, inner)
hollow = union(hollow, translate(box(W + 20, L + 20, 6), 0, 0, -6))
hollow = fillet(hollow, RMIN, "break")
// ---- ONE cut joins outside and inside; the edges it makes (round the notch, at the ends of the lip) get their round
body = subtract(shell, hollow)
body = fillet(body, RMIN, "break")
body = color(body, "#3a3d42", "relayEnclosureTopBoxPlastic")
body