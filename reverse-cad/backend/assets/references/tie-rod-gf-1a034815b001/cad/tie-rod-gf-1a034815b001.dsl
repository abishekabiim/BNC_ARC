L = Param.number("Overall length 178.7", 178.7, 170, 190, 0.1)
D = Param.number("Rod diameter 6", 6, 4, 10, 0.1)
DD = Param.number("Tap drill diameter 3.3", 3.3, 2.5, 4, 0.05)
DH = Param.number("Tap drill depth 20", 20, 10, 30, 0.1)
TL = Param.number("Thread length M4x0.7 15", 15, 8, 25, 0.1)
C = Param.number("Chamfer CH0.3x45 TYP", 0.3, 0.1, 1, 0.05)
DA = Param.number("Drill point angle 118", 118, 90, 140, 1)
RMIN = Param.number("Minimum edge radius 0.5", 0.5, 0.2, 1, 0.05)
R = D / 2
r = DD / 2
tip = r / Math.tan(DA / 2 * Math.PI / 180)
sk = sketch("xz")
sk.polygon([[0, DH + tip], [r, DH], [r, C], [r + C, 0], [R - C, 0], [R, C], [R, L - C], [R - C, L], [r + C, L], [r, L - C], [r, L - DH], [0, L - DH - tip]])
rod = revolve(sk)
rod = rotateY(rod, 90)
rod = translate(rod, 0 - L / 2, 0, R)
rod = fillet(rod, RMIN, "break")
rod = color(rod, "#8a96a3", "tieRodSteel")
rod