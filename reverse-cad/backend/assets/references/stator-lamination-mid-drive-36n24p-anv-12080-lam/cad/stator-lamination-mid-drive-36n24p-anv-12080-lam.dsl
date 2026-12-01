T = Param.number("Thickness 0.35 (M250-35A)", 0.35, 0.2, 1, 0.01)
OD = Param.number("Outside Ø120 (R60)", 120, 100, 140, 0.1)
ID = Param.number("Bore Ø81 (air gap R40.5)", 81, 70, 90, 0.05)
NS = Param.number("Slots 36 (pitch 10°)", 36, 12, 48, 1)
TW = Param.number("Teeth parallel-sided 5.42", 5.42, 3, 8, 0.01)
RB = Param.number("Slot bottom R56.59", 56.59, 50, 58, 0.01)
RC = Param.number("Tip and slot-bottom corners R0.5", 0.5, 0.2, 1, 0.05)
RN = Param.number("Anti-rotation notches R1.25", 1.25, 0.5, 3, 0.05)
d2r = Math.PI / 180
half = 180 / NS
// The tooth sides run straight from the slot-bottom corner to the tooth-tip corner, as the
// drawing's profile draws them (no tip relief): one line each side, TW / 2 off the tooth centre.
aB = half * d2r - Math.asin(TW / 2 / RB)
bU = RB * Math.cos(aB)
bV = RB * Math.sin(aB)
R0 = ID / 2
aG = half * d2r - Math.asin(TW / 2 / R0)
gU = R0 * Math.cos(aG)
gV = R0 * Math.sin(aG)
cV = gV + 1.2
cU = Math.sqrt(R0 * R0 - cV * cV) - 0.05
sm = sheet(T, T, 0.44)
sm.name("Stator Lamination Mid-Drive 36N24P ANV-12080-LAM")
sm.base(OD, OD)
plate = sm.solid()
rim = sketch("xz")
rim.rectangle(OD / 2, -2, 40, T + 4)
outerCut = revolve(rim)
bore = cylinder(T + 4, R0)
bore = translate(bore, 0, 0, -2)
slotA = sketch("xy", -2)
slotA.roundedPoly([[R0 - 3, 0 - cV], [cU, 0 - cV], [gU, 0 - gV, RC], [bU, 0 - bV, RC], [RB, 0], [bU, bV, RC], [gU, gV, RC], [cU, cV], [R0 - 3, cV]])
slotB = sketch("xy", T + 2)
slotB.roundedPoly([[R0 - 3, 0 - cV], [cU, 0 - cV], [gU, 0 - gV, RC], [bU, 0 - bV, RC], [RB, 0], [bU, bV, RC], [gU, gV, RC], [cU, cV], [R0 - 3, cV]])
slot = loft(slotA, slotB)
slots = circularPattern(slot, NS)
notch = cylinder(T + 4, RN)
notch = translate(notch, 0, OD / 2, -2)
notches = circularPattern(notch, 3)
lam = subtract(plate, outerCut)
lam = subtract(lam, bore)
lam = subtract(lam, slots)
lam = subtract(lam, notches)
lam
