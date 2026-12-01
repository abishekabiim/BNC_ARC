// Ceramic coffee mug, 11 oz class, with a rounded loop handle
// Researched size: 95 mm tall, 83 mm diameter without the handle (standard 11 oz / 330 ml mug)
H = Param.number("Mug height", 95, 70, 130, 0.5)
D = Param.number("Mug outer diameter", 83, 60, 110, 0.5)
T = Param.number("Wall thickness", 4.5, 3, 8, 0.1)
TB = Param.number("Base thickness", 7, 4, 12, 0.1)
HR = Param.number("Handle loop radius (centreline)", 24, 16, 34, 0.5)
HT = Param.number("Handle section thickness", 11, 7, 16, 0.5)
HW = Param.number("Handle section width", 15, 9, 22, 0.5)
RRIM = Param.number("Rim radius", 2, 0.5, 2.2, 0.1)
RMIN = Param.number("Minimum edge radius 0.5", 0.5, 0.2, 1, 0.05)
R = D / 2
RI = R - T
RF = 4
RC = 6
FR = R - 11.5
FD = 1
HX = R + HR - 14.5
HZ = H * 0.55
sko = sketch("xz")
sko.line(0, FD, FR - FD, FD)
sko.line(FR - FD, FD, FR, 0)
sko.line(FR, 0, R - RF, 0)
sko.arc(R - RF, RF, RF, 270, 360)
sko.line(R, RF, R, H)
sko.line(R, H, 0, H)
sko.line(0, H, 0, FD)
outer = revolve(sko)
HS = HW / 2 - HT / 2
skh = sketch("xy")
skh.line(0 - HS, HR - HT / 2, HS, HR - HT / 2)
skh.arc(HS, HR, HT / 2, 270, 360)
skh.arc(HS, HR, HT / 2, 0, 90)
skh.line(HS, HR + HT / 2, 0 - HS, HR + HT / 2)
skh.arc(0 - HS, HR, HT / 2, 90, 270)
handle = revolve(skh, { angle: 360, axis: "x" })
handle = rotateZ(handle, 90)
handle = translate(handle, HX, 0, HZ)
body = union(outer, handle)
skc = sketch("xz")
skc.line(0, TB, RI - RC, TB)
skc.arc(RI - RC, TB + RC, RC, 270, 360)
skc.line(RI, TB + RC, RI, H + 5)
skc.line(RI, H + 5, 0, H + 5)
skc.line(0, H + 5, 0, TB)
cavity = revolve(skc)
mug = subtract(body, cavity)
rimZone = cylinder(4, R + 2)
rimZone = translate(rimZone, 0, 0, H - 2)
mug = fillet(mug, RRIM, rimZone)
mug = fillet(mug, RMIN, "break")
mug = color(mug, "#f3efe6", "coffeeMugEnamel")
mug
