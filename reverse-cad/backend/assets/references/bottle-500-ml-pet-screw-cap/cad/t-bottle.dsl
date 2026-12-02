D = Param.number("Bottle diameter", 65, 55, 75, 0.5)
S = Param.number("Shoulder start height", 134, 110, 150, 1)
WALL = Param.number("PET wall thickness", 0.35, 0.25, 0.8, 0.05)
RMIN = Param.number("Minimum edge radius 0.5", 0.5, 0.2, 1, 0.05)
R = D / 2
NR = 12.535
R1 = 40
R2 = 35
c1x = R - R1
c2x = NR + R2
dx = c2x - c1x
dz = Math.sqrt((R1 + R2) * (R1 + R2) - dx * dx)
c2z = S + dz
phi = Math.atan2(dz, dx) * 180 / Math.PI
ZR = S + 64
TOP = ZR + 18
LOW = ZR - 1
pa = Math.atan2(34.125, 17) * 180 / Math.PI
sk = sketch("xz")
sk.arc(0, -31.125, 38.125, pa, 90)
sk.arc(20, 3, 3, 180, 270)
sk.line(20, 0, R - 8, 0)
sk.arc(R - 8, 8, 8, 270, 360)
sk.line(R, 8, R, 44)
sk.line(R, 44, R - 0.7, 45.5)
sk.line(R - 0.7, 45.5, R - 0.7, 113.5)
sk.line(R - 0.7, 113.5, R, 115)
sk.line(R, 115, R, S)
sk.arc(c1x, S, R1, 0, phi)
sk.arc(c2x, c2z, R2, 180, 180 + phi)
sk.line(NR, c2z, NR, TOP)
sk.line(NR, TOP, 0, TOP)
sk.line(0, TOP, 0, 7)
vessel = revolve(sk)
rho = 38.125 + WALL
z17 = Math.sqrt(rho * rho - 289) - 31.125
pa2 = Math.atan2(z17 + 31.125, 17) * 180 / Math.PI
skc = sketch("xz")
skc.arc(0, -31.125, rho, pa2, 90)
skc.line(17, z17, 21, WALL)
skc.line(21, WALL, R - 8, WALL)
skc.arc(R - 8, 8, 8 - WALL, 270, 360)
skc.line(R - WALL, 8, R - WALL, 44)
skc.line(R - WALL, 44, R - 0.7 - WALL, 45.5)
skc.line(R - 0.7 - WALL, 45.5, R - 0.7 - WALL, 113.5)
skc.line(R - 0.7 - WALL, 113.5, R - WALL, 115)
skc.line(R - WALL, 115, R - WALL, S)
skc.arc(c1x, S, R1 - WALL, 0, phi)
skc.arc(c2x, c2z, R2 + WALL, 180, 180 + phi)
skc.line(NR - WALL, c2z, NR - WALL, LOW)
skc.line(NR - WALL, LOW, 0, LOW)
skc.line(0, LOW, 0, 7 + WALL)
inner = revolve(skc)
bore = cylinder(TOP - ZR + 6, 10.87)
bore = translate(bore, 0, 0, ZR - 4)
cavity = union(inner, bore)
bottle = subtract(vessel, cavity)
bottle
