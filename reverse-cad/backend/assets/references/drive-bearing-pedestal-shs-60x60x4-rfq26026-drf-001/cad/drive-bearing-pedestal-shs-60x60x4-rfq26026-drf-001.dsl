// Drive bearing pedestal SHS 60x60x4, base plate, drilled top plate - RFQ26026-DRF-001 Rev A (weldment)
// Datum 0,0,0 = front-left corner of the top plate outline at floor level (pit bottom).
W = Param.number("Top plate length 250", 250)
D = Param.number("Plate width 70", 70)
H = Param.number("Overall height 287.25 (pit_d 200 + top_z 87.25)", 287.25)
T = Param.number("Plate thickness 12", 12)
BW = Param.number("Base plate length 200", 200)
S = Param.number("SHS size 60", 60)
ST = Param.number("SHS wall 4", 4)
CX = Param.number("Column left face X 95", 95)
HX1 = Param.number("Hole A1 X 39.5", 39.5)
HX2 = Param.number("Hole A2 X 210.5", 210.5)
HY = Param.number("Hole Y 35", 35)
HD = Param.number("Hole dia 18 (M16 clearance)", 18)
RMIN = Param.number("Minimum edge radius 0.5", 0.5, 0.2, 1, 0.05)

top0 = translate(box(W, D, T), W / 2, D / 2, H - T)
top1 = fillet(top0, RMIN, "break")
h1 = translate(cylinder(T + 4, HD / 2), HX1, HY, H - T - 2)
h2 = translate(cylinder(T + 4, HD / 2), HX2, HY, H - T - 2)
top2 = subtract(subtract(top1, h1), h2)
top = fillet(top2, RMIN, "break")

base0 = translate(box(BW, D, T), W / 2, D / 2, 0)
base = fillet(base0, RMIN, "break")

L = H - 2 * T
outer = translate(box(S, S, L), CX + S / 2, HY, T)
inner = translate(box(S - 2 * ST, S - 2 * ST, L + 2), CX + S / 2, HY, T - 1)
col = fillet(subtract(outer, inner), RMIN, "break")

assembly(body("Top plate", top, "#7a8a99"), body("SHS 60x60x4 column", col, "#5f6f7f"), body("Base plate", base, "#7a8a99"))