// STEEL_HINGE — BNC Motors, sheet metal, 2.5 thick, 75 wide (Y), front view in XZ.
// Profile = the OUTER face (underside / wall outside) through its virtual-sharp corners,
// walked from the lip tip to the end of the 300° knuckle curl; metal on the right.
T = Param.number("Sheet thickness 2.5", 2.5, 1, 4, 0.1)
K = Param.number("K-factor 0.32", 0.32, 0.2, 0.5, 0.01)
W = Param.number("Width 75", 75, 40, 120, 0.5)
H = Param.number("Overall height 63", 63, 40, 90, 0.5)
L = Param.number("Overall length 45", 45, 30, 70, 0.5)
LIP = Param.number("Top lip 10", 10, 5, 20, 0.5)
STEP1 = Param.number("Wall to upper step 44.5", 44.5, 30, 60, 0.5)
RISE1 = Param.number("Upper joggle 11", 11, 6, 20, 0.5)
RISE2 = Param.number("Lower joggle 7.5", 7.5, 5, 15, 0.5)
X1 = Param.number("Knuckle to lower joggle 22.5", 22.5, 15, 30, 0.5)
X2 = Param.number("Middle step 8.5", 8.5, 5, 15, 0.5)
X3 = Param.number("Upper step 14", 14, 8, 20, 0.5)
RW = Param.number("Wall bends R2.5", 2.5, 1, 5, 0.1)
RJ = Param.number("Joggle bends R2", 2, 1, 5, 0.1)
RK = Param.number("Knuckle inside R2.5", 2.5, 1, 5, 0.1)
HD = Param.number("Hole dia 9", 9, 4, 14, 0.5)
HZ = Param.number("Hole from top 22", 22, 10, 40, 0.5)
HP = Param.number("Hole pitch 50", 50, 20, 70, 0.5)
NW = Param.number("Knuckle gap width 27", 27, 10, 50, 0.5)
ND = Param.number("Knuckle gap depth 20", 20, 10, 30, 0.5)

zU = H - STEP1
zM = zU - RISE1
xM = X1 + X2
sm = sheet(T, RW, K)
sm.name("Steel hinge")
sm.profile([[L - LIP, H], [L, H, RW], [L, zU, RW], [xM, zU, RJ], [xM, zM, RJ], [X1, zM, RJ], [X1, 0, RJ], [-5.970, 0, RK], [-3.897, 11.760, RK], [7.324, 7.676, RK], [4.339, 2.505]], W, "right")
sm.hole(1, HZ, HP / 2, HD)
sm.hole(1, HZ, -HP / 2, HD)
part = sm.solid()
gap = translate(box(ND + 3, NW, 14), (ND - 5 + -8) / 2, 0, -1)
hinge = subtract(part, gap)
hinge