LEN = Param.number("Liner length 38 (stack + 2 x 2 cuff)", 38, 30, 50, 0.1)
SA = Param.number("Side A to first fold 14.4", 14.4, 10, 20, 0.05)
BW = Param.number("Slot bottom between folds 2", 2, 1, 5, 0.05)
SB = Param.number("Side B from second fold 16.5 (32.9 developed)", 16.5, 10, 20, 0.05)
T = Param.number("Nomex 410 thickness 0.25", 0.25, 0.1, 0.5, 0.01)
R = Param.number("Fold inside radius (assumed = T)", 0.25, 0.05, 1, 0.01)
K = Param.number("K-factor (assumed, R/T = 1)", 0.41, 0.3, 0.5, 0.01)
BA = Math.PI / 2 * (R + K * T)
OSSB = R + T
OFS = OSSB - BA / 2
L1 = SA + OFS
L2 = BW + 2 * OSSB - BA
L3 = SB + OFS
sm = sheet(T, R, K)
sm.name("Slot liner")
sm.profile([[0, L1], [0, 0], [L2, 0], [L2, L3]], LEN)
liner = sm.solid()
liner = rotateZ(liner, 90)
assembly(body("Slot liner", liner, "#efe3b8"))