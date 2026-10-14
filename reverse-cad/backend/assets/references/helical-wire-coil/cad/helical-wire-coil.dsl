// Helical wire coil — ONE swept surface, no joints and no edge rings.
//
// helix() sweeps a disc along a true helical spine: a helix is a straight line
// in the (u,v) parameter space of a cylinder, so the spine is exact rather than
// chorded. The earlier chorded build (72 cylinders + sphere joints) drew an edge
// ring at every joint, and no loft can substitute — a sketch only sits on a
// principal plane, which cuts this wire at 14.86 deg, so circular sections
// flatten it to a ribbon and the true elliptical ones self-intersect.
LEN = Param.number("Path Length", 50, 20, 120)
WD = Param.number("Wire Diameter", 3, 1, 6)
CD = Param.number("Coil Diameter", 20, 8, 40)
T = Param.number("Turns", 3, 2, 6, 1)
coil = helix(CD, LEN / T, T, WD)
coil = rotateY(coil, 90)
coil = translate(coil, 0 - LEN / 2, 0, CD / 2 + WD / 2)
coil = color(coil, "#9aa0aa", "helixCoilSteel")
coil
