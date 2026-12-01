DF = Param.number("Flange dia 12", 12, 10, 14, 0.1)
TF = Param.number("Flange thickness 2", 2, 1, 3, 0.05)
LT = Param.number("Overall length 4", 4, 3, 6, 0.05)
DS = Param.number("Shoulder dia 8", 8, 6, 10, 0.05)
DH = Param.number("Hole dia 4.3", 4.3, 3.5, 5, 0.05)
FL = Param.number("Flat from axis 4.5 (rework area)", 4.5, 4.1, 6, 0.05)
RR = Param.number("Shoulder root radius R0.2", 0.2, 0.1, 0.5, 0.05)
DA = Param.number("Draft 1 deg (given by the user)", 1, 0, 3, 0.25)
RMIN = Param.number("Minimum edge radius 0.2", 0.2, 0.1, 0.5, 0.05)
TD = Math.tan(DA * Math.PI / 180)
// Nylon moulding, axis Z, flange down, as the pictorial stands it. Pull along +Z: every wall along the axis
// tapers by the draft. Flange OD Ø12 holds at its bottom face (z 0), shoulder Ø8 at its root (z 2), and the
// cored Ø4.3 hole at mid-length (z 2), opening towards the top - Ø4.23 at the bottom mouth, Ø4.37 at the top,
// inside the ±0.1 tolerance along its whole length.
flange = cylinder(TF, DF / 2, DF / 2 - TF * TD)
SO = 0.1
shoulder = translate(cylinder(LT - TF + SO, DS / 2 + SO * TD, DS / 2 - (LT - TF) * TD), 0, 0, TF - SO)
body = union(flange, shoulder)
// the hatched REWORK AREA of the end view: the flange is machined flat 4.5 from the axis (no draft - a machined face)
flat = translate(box(10, 20, 10), FL + 5, 0, -3)
body = subtract(body, flat)
// shoulder root R0.2 (section B-B), all round
root = translate(cylinder(0.6, DS / 2 + 0.4), 0, 0, TF - 0.3)
body = fillet(body, RR, root)
// cored hole, drafted, Ø4.3 at mid-length
HB = 0 - 1
HT = LT + 1
hole = translate(cylinder(HT - HB, DH / 2 + (HB - TF) * TD, DH / 2 + (HT - TF) * TD), 0, 0, HB)
body = subtract(body, hole)
// no sharp edges: every undimensioned edge R0.2 (part under 15 mm overall)
body = fillet(body, RMIN, "break")
body = color(body, "#2b2b2b", "M4 Shoulder Washer Nylon")
body