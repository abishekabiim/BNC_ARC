LEN_TOP = Param.number("Top width 20.4", 20.4, 10, 30)
LEN_RIGHT = Param.number("Right width 10.8", 10.8, 5, 20)
H_RIGHT = Param.number("Right height 18", 18, 8, 30)
H_UPPER = Param.number("Upper height 29", 29, 15, 45)
R_PEAK = Param.number("R3 peak", 3, 1, 6)
R_NECK = Param.number("R10 neck", 10, 5, 16)
R_SHOULDER = Param.number("R5 shoulder", 5, 2, 9)
R_FILLET = Param.number("R2 fillet", 2, 0.5, 4)
R_LOBE = Param.number("R7.7 lobe", 7.7, 4, 12)
R_FLANK = Param.number("R8.9 flank", 8.9, 5, 14)
R_SLOT = Param.number("R5.0 slot", 4.95, 2, 8)
X_SLOT = Param.number("Slot offset 11.4", 11.4, 5, 18)
X_END = Param.number("Slot to right 9.9", 9.9, 5, 18)
H_SLOT = Param.number("Slot side 4.2", 4.2, 1, 8)
Z_SHOULDER = Param.number("Shoulder height", 35.4, 28, 42)
THK = Param.number("Thickness", 10, 3, 25)
W = LEN_TOP + LEN_RIGHT
ZT = H_RIGHT + H_UPPER
SCX = (X_SLOT + W - X_END) / 2
SL = SCX - R_SLOT
SR = SCX + R_SLOT
C89X = W - R_FLANK
C2UX = LEN_TOP + R_FILLET
DUX = C2UX - C89X
C2UY = H_RIGHT + Math.sqrt((R_FLANK + R_FILLET) * (R_FLANK + R_FILLET) - DUX * DUX)
TUX = C89X + R_FLANK * DUX / (R_FLANK + R_FILLET)
TUY = H_RIGHT + R_FLANK * (C2UY - H_RIGHT) / (R_FLANK + R_FILLET)
A89E = Math.atan2(TUY - H_RIGHT, TUX - C89X) * 180 / Math.PI
A2UE = Math.atan2(TUY - C2UY, TUX - C2UX) * 180 / Math.PI + 360
C2LY = R_LOBE + Math.sqrt((R_LOBE + R_FILLET) * (R_LOBE + R_FILLET) - R_FILLET * R_FILLET)
TLX = R_LOBE * R_FILLET / (R_LOBE + R_FILLET)
TLY = R_LOBE + R_LOBE * (C2LY - R_LOBE) / (R_LOBE + R_FILLET)
A2LE = Math.atan2(TLY - C2LY, TLX - R_FILLET) * 180 / Math.PI + 360
A77S = Math.atan2(TLY - R_LOBE, TLX) * 180 / Math.PI
C3X = LEN_TOP - R_PEAK
DX3 = C3X - R_SHOULDER
DY3 = ZT - Z_SHOULDER
DD3 = Math.sqrt(DX3 * DX3 + DY3 * DY3)
AA3 = ((R_NECK + R_SHOULDER) * (R_NECK + R_SHOULDER) - (R_NECK + R_PEAK) * (R_NECK + R_PEAK) + DD3 * DD3) / (2 * DD3)
HH3 = Math.sqrt((R_NECK + R_SHOULDER) * (R_NECK + R_SHOULDER) - AA3 * AA3)
PX3 = R_SHOULDER + AA3 * DX3 / DD3
PY3 = Z_SHOULDER + AA3 * DY3 / DD3
C10X = PX3 - HH3 * DY3 / DD3
C10Y = PY3 + HH3 * DX3 / DD3
T1X = R_SHOULDER + R_SHOULDER * (C10X - R_SHOULDER) / (R_SHOULDER + R_NECK)
T1Y = Z_SHOULDER + R_SHOULDER * (C10Y - Z_SHOULDER) / (R_SHOULDER + R_NECK)
T2X = C3X + R_PEAK * (C10X - C3X) / (R_PEAK + R_NECK)
T2Y = ZT + R_PEAK * (C10Y - ZT) / (R_PEAK + R_NECK)
A3E = Math.atan2(T2Y - ZT, T2X - C3X) * 180 / Math.PI
A10S = Math.atan2(T1Y - C10Y, T1X - C10X) * 180 / Math.PI + 360
A10E = Math.atan2(T2Y - C10Y, T2X - C10X) * 180 / Math.PI + 360
A5S = Math.atan2(T1Y - Z_SHOULDER, T1X - R_SHOULDER) * 180 / Math.PI
skA = sketch("xz", 0 - THK / 2)
skA.line(0, 0, SL, 0)
skA.line(SL, 0, SL, H_SLOT)
skA.arc(SCX, H_SLOT, R_SLOT, 0, 180)
skA.line(SR, H_SLOT, SR, 0)
skA.line(SR, 0, W, 0)
skA.line(W, 0, W, H_RIGHT)
skA.arc(C89X, H_RIGHT, R_FLANK, 0, A89E)
skA.arc(C2UX, C2UY, R_FILLET, 180, A2UE)
skA.line(LEN_TOP, C2UY, LEN_TOP, ZT)
skA.arc(C3X, ZT, R_PEAK, 0, A3E)
skA.arc(C10X, C10Y, R_NECK, A10S, A10E)
skA.arc(R_SHOULDER, Z_SHOULDER, R_SHOULDER, A5S, 180)
skA.line(0, Z_SHOULDER, 0, C2LY)
skA.arc(R_FILLET, C2LY, R_FILLET, 180, A2LE)
skA.arc(0, R_LOBE, R_LOBE, A77S, 270)
skB = sketch("xz", THK / 2)
skB.line(0, 0, SL, 0)
skB.line(SL, 0, SL, H_SLOT)
skB.arc(SCX, H_SLOT, R_SLOT, 0, 180)
skB.line(SR, H_SLOT, SR, 0)
skB.line(SR, 0, W, 0)
skB.line(W, 0, W, H_RIGHT)
skB.arc(C89X, H_RIGHT, R_FLANK, 0, A89E)
skB.arc(C2UX, C2UY, R_FILLET, 180, A2UE)
skB.line(LEN_TOP, C2UY, LEN_TOP, ZT)
skB.arc(C3X, ZT, R_PEAK, 0, A3E)
skB.arc(C10X, C10Y, R_NECK, A10S, A10E)
skB.arc(R_SHOULDER, Z_SHOULDER, R_SHOULDER, A5S, 180)
skB.line(0, Z_SHOULDER, 0, C2LY)
skB.arc(R_FILLET, C2LY, R_FILLET, 180, A2LE)
skB.arc(0, R_LOBE, R_LOBE, A77S, 270)
stock = box(200, 200, 200)
contourPlate = loft(skA, skB)
contourPlate = intersect(contourPlate, stock)
color(contourPlate, "#9aa0aa")