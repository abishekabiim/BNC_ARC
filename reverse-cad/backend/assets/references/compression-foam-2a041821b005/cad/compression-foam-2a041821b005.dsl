// COMPRESSION FOAM 2A041821B005 — EVA foam, FR grade UL94, Shore A 40 (BITS)
// Die-cut flat sheet 190 x 140 x 1.5, lying flat as the pictorial shows it.
W = Param.number("Length 190", 190, 50, 400, 0.5)
D = Param.number("Width 140", 140, 50, 400, 0.5)
T = Param.number("Thickness 1.5", 1.5, 0.5, 5, 0.1)
RMIN = Param.number("Minimum edge radius 0.5", 0.5, 0.2, 1, 0.05)
sheet0 = translate(box(W, D, T), 0, 0, 0)
foam = fillet(sheet0, RMIN, "break")
part = color(foam, "#2b2b2b", "EVA foam")
part