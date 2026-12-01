L = Param.number("Overall length 156", 156, 120, 200, 0.5)
D = Param.number("Overall width 44.4", 44.4, 30, 60, 0.1)
T = Param.number("Thickness 14", 14, 8, 20, 0.1)
NL = Param.number("End step length 15", 15, 5, 30, 0.5)
ND = Param.number("End step depth 3", 3, 1, 8, 0.1)
PC = Param.number("Hole centres 140", 140, 100, 180, 0.5)
HD = Param.number("Hole dia 8 at the mouths", 8, 4, 12, 0.1)
HM = Param.number("Hole dia 7.5 at the parting line", 7.5, 4, 12, 0.1)
HZ = Param.number("Hole centre height 5.4", 5.4, 3, 10, 0.1)
DA = Param.number("Draft 1.5 deg on the front half", 1.5, 0, 3, 0.25)
RE = Param.number("Top end corner radius (drawn R3, printed R6)", 3, 1, 6, 0.5)
RMIN = Param.number("Unspecified fillet R1 (note 1)", 1, 0.5, 2, 0.1)
A = L / 2
B = L / 2 - NL
C = D / 2
E = D / 2 - ND
TD = Math.tan(DA * Math.PI / 180)
DC = (C + 1) * TD
// Lying as drawn: the front view is the 156 x 14 view with the two holes seen end-on (Z up, its face looks -Y);
// the top view below it (first angle) is the 156 x 44.4 face with the 15 x 3 steps at its four corners.
// The mould parts at Y = 0: the parting line runs along the middle of the top face and down both end faces (the
// plan view's double line, the pictorial's line across the end face), and the two core pins meet there (Ø7.5).
// Section A-A: the back half stands square at 14; the front half's top and end walls are drafted 1.5° from the
// parting plane towards the front. Each half is its end section (156 x 14, the top end corners R3, the bottom
// end corners R1) lofted along Y - for the front half to a section shrunk by the draft - so the rounds that run
// across the parting line are drawn in the section, keep their radius, and meet exactly at Y = 0. The R50 of
// section A-A is the round over that 1.5° crease: 1.31 wide (the plan's two lines are 1.3 apart) and within
// 0.004 of the crease itself, so the crease is left as it is - the kernel counts a 1.5° turn as smooth.
// R3 at the top end corners is what both views draw (front and plan, 3.0 measured); the sheet prints R6 TYP.
s0 = sketch("xz", 0)
s0.line(0 - A + RMIN, 0, A - RMIN, 0)
s0.arc(A - RMIN, RMIN, RMIN, -90, 0)
s0.line(A, RMIN, A, T - RE)
s0.arc(A - RE, T - RE, RE, 0, 90)
s0.line(A - RE, T, 0 - A + RE, T)
s0.arc(0 - A + RE, T - RE, RE, 90, 180)
s0.line(0 - A, T - RE, 0 - A, RMIN)
s0.arc(0 - A + RMIN, RMIN, RMIN, 180, 270)
sF = sketch("xz", 0 - C - 1)
sF.line(0 - A + DC + RMIN, 0, A - DC - RMIN, 0)
sF.arc(A - DC - RMIN, RMIN, RMIN, -90, 0)
sF.line(A - DC, RMIN, A - DC, T - DC - RE)
sF.arc(A - DC - RE, T - DC - RE, RE, 0, 90)
sF.line(A - DC - RE, T - DC, 0 - A + DC + RE, T - DC)
sF.arc(0 - A + DC + RE, T - DC - RE, RE, 90, 180)
sF.line(0 - A + DC, T - DC - RE, 0 - A + DC, RMIN)
sF.arc(0 - A + DC + RMIN, RMIN, RMIN, 180, 270)
sB = sketch("xz", C + 1)
sB.line(0 - A + RMIN, 0, A - RMIN, 0)
sB.arc(A - RMIN, RMIN, RMIN, -90, 0)
sB.line(A, RMIN, A, T - RE)
sB.arc(A - RE, T - RE, RE, 0, 90)
sB.line(A - RE, T, 0 - A + RE, T)
sB.arc(0 - A + RE, T - RE, RE, 90, 180)
sB.line(0 - A, T - RE, 0 - A, RMIN)
sB.arc(0 - A + RMIN, RMIN, RMIN, 180, 270)
front = loft(sF, s0)
back = loft(s0, sB)
// the 15 x 3 steps at the four corners: the front pair's side walls drafted like the rest of the front half
nFR = sketch("xy", -1)
nFR.polygon([[B - E * TD, 0 - E], [A + 5, 0 - E], [A + 5, 0 - C - 5], [B - (C + 5) * TD, 0 - C - 5]])
nFR2 = sketch("xy", T + 1)
nFR2.polygon([[B - E * TD, 0 - E], [A + 5, 0 - E], [A + 5, 0 - C - 5], [B - (C + 5) * TD, 0 - C - 5]])
notchFR = loft(nFR, nFR2)
notchFL = mirror(notchFR, "yz")
front = subtract(front, notchFR)
front = subtract(front, notchFL)
front = intersect(front, translate(box(L + 20, C, T + 10), 0, 0 - C / 2, -5))
notchBR = translate(box(NL + 10, ND + 10, T + 10), B + (NL + 10) / 2, E + (ND + 10) / 2, -5)
notchBL = mirror(notchBR, "yz")
back = subtract(back, notchBR)
back = subtract(back, notchBL)
back = intersect(back, translate(box(L + 20, C, T + 10), 0, C / 2, -5))
part = union(front, back)
// Note 1 "unspecified fillet size 1.0", note 2 "avoid sharp edges and corners", R1 TYP at the step roots: the
// edges left are the plan corners, the long edges and the tabs' faces - none of them crosses the parting line
part = fillet(part, RMIN, "break")
// Two cored holes through the end tabs along Y, 8 from each end, 5.4 above the floor: Ø8 at both mouths,
// Ø7.5 where the two drafted pins meet at the parting line
PL = E + 2
RT = HM / 2 + (HD / 2 - HM / 2) * PL / E
pc = cylinder(PL, HM / 2, RT)
pinF = rotateX(pc, 90)
pinB = rotateX(pc, -90)
pin = union(pinF, pinB)
pinR = translate(pin, PC / 2, 0, HZ)
pinL = translate(pin, 0 - PC / 2, 0, HZ)
part = subtract(part, pinR)
part = subtract(part, pinL)
// the mouths of the holes: 1.4 of wall under each hole leaves a 0.4 strip above the floor round, so they take half the radius
mouthR = translate(box(12, 2, 12), PC / 2, 0 - E, 0)
mouthL = translate(box(12, 2, 12), 0 - PC / 2, 0 - E, 0)
mouthR2 = translate(box(12, 2, 12), PC / 2, E, 0)
mouthL2 = translate(box(12, 2, 12), 0 - PC / 2, E, 0)
mouths = union(union(mouthR, mouthL), union(mouthR2, mouthL2))
part = fillet(part, RMIN / 2, mouths)
part = fillet(part, RMIN, "break")
part = color(part, "#1a1a1a", "Cell Base Rubber EPDM")
part
