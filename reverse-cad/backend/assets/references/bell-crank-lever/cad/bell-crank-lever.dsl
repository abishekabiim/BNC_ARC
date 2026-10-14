TH = Param.number("Thickness", 10, 4, 30)
RU = Param.number("Upper Lobe Radius R20", 20, 10, 40)
RL = Param.number("Lower Lobe Radius R15", 15, 8, 30)
HD = Param.number("Hole Diameter", 14, 6, 24)
EDGE = Param.number("Back Edge Height", 60, 30, 120)
TOP = Param.number("Top Edge Offset", 25, 10, 50)
AU = Param.number("Upper Arm Angle", 40, 20, 70)
AL = Param.number("Lower Arm Angle", 45, 20, 70)
PITCH = 30
ZB = 75
RAD = Math.PI / 180
CU = Math.cos(AU * RAD)
SU = Math.sin(AU * RAD)
CL = Math.cos(AL * RAD)
SL = Math.sin(AL * RAD)
BX = 0
BZ = ZB
AX = 0
AZ = ZB + EDGE
P1X = TOP
P1Z = AZ + TOP * SU / CU
CUX = P1X + RU * SU
CUZ = P1Z - RU * CU
P2X = P1X + 2 * RU * SU
P2Z = P1Z - 2 * RU * CU
H1X = RL / SL
H1Z = ZB
H2X = H1X + PITCH
H2Z = ZB - PITCH
H3X = H1X + 2 * PITCH
H3Z = ZB - 2 * PITCH
TX = H3X - RL * SL
TZ = H3Z - RL * CL
P3X = H3X + RL * SL
P3Z = H3Z + RL * CL
L0X = 2 * RL * SL
L0Z = ZB + 2 * RL * CL
DX = L0X - P2X
DZ = L0Z - P2Z
TT = (DX * SL + DZ * CL) / (CU * SL + SU * CL)
VX = P2X + TT * CU
VZ = P2Z + TT * SU
skA = sketch("xz", 0 - TH / 2)
skA.line(BX, BZ, TX, TZ)
skA.arc(H3X, H3Z, RL, 270 - AL, 450 - AL)
skA.line(P3X, P3Z, VX, VZ)
skA.line(VX, VZ, P2X, P2Z)
skA.arc(CUX, CUZ, RU, AU - 90, AU + 90)
skA.line(P1X, P1Z, AX, AZ)
skA.line(AX, AZ, BX, BZ)
skB = sketch("xz", TH / 2)
skB.line(BX, BZ, TX, TZ)
skB.arc(H3X, H3Z, RL, 270 - AL, 450 - AL)
skB.line(P3X, P3Z, VX, VZ)
skB.line(VX, VZ, P2X, P2Z)
skB.arc(CUX, CUZ, RU, AU - 90, AU + 90)
skB.line(P1X, P1Z, AX, AZ)
skB.line(AX, AZ, BX, BZ)
bellCrankLever = loft(skA, skB)
boreTool = cylinder(TH + 10, HD / 2)
boreTool = rotateX(boreTool, 90)
bore1 = translate(boreTool, H1X, TH / 2 + 5, H1Z)
bore2 = translate(boreTool, H2X, TH / 2 + 5, H2Z)
bore3 = translate(boreTool, H3X, TH / 2 + 5, H3Z)
bores = union(union(bore1, bore2), bore3)
bellCrankLever = subtract(bellCrankLever, bores)
color(bellCrankLever, "#9aa0aa", "bellCrankLever")