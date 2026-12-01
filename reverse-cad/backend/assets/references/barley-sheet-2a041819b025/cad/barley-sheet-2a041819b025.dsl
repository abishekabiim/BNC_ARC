// BARLEY SHEET 2A041819B025 (BITS) — 195 x 150 x 0.5 THK insulation sheet, lying flat
L = Param.number("Length 195 (cut in production)", 195, 50, 400, 0.5)
W = Param.number("Width 150", 150, 20, 300, 0.5)
T = Param.number("Thickness 0.5 THK", 0.5, 0.1, 3, 0.05)
RMIN = Param.number("Minimum edge radius 0.2", 0.2, 0.1, 0.25, 0.05)
blank = box(L, W, T)
sheet1 = fillet(blank, RMIN, "break")
part = color(sheet1, "#d8c48a", "Barley sheet")
part