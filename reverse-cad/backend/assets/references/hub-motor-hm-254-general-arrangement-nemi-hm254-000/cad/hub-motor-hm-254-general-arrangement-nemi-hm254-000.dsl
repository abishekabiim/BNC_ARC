// NEMI-HM254-000 GENERAL ARRANGEMENT - HUB MOTOR HM-254 (14" x 2.15)
// Assembled from the stored part models 002..011; axis = X, motor centre plane at x = 0,
// drive side (M18, brake disc, 6205) at -X, cable side (M24, 6206, torque arm) at +X.
RMIN = Param.number("Minimum edge radius 0.3 (edges broken 0.3)", 0.3, 0.2, 1, 0.05)
LAX = Param.number("Axle length 215", 215, 200, 230, 0.1)
DROP = Param.number("Drop-outs inside 145 (assumed)", 145, 130, 160, 0.5)
XDL = Param.number("Drive drop-out inner face x -70 (scaled)", -70, -75, -62, 0.1)
TOD = Param.number("Tyre OD 518 (ref) 517.6", 517.6, 480, 560, 0.5)
ZA = TOD / 2
XDR = XDL + DROP

// ---------- 006 AXLE (stationary, hollow cable end) ----------
A_LT1 = 40
A_LU = 3
A_LS25 = 25
A_LS35 = 64
A_LS30 = 28
A_D18 = 18
A_D25 = 25
A_D35 = 35
A_D30 = 30
A_D24 = 24
A_DU1 = 15.8
A_DU2 = 21.8
A_DCG = 28.6
A_WCG = 1.6
A_XCG = 48.2
A_DB = 14
A_LB = 100
A_KW = 10
A_KD = 5
A_KL = 32
A_WL = 10
A_WW = 12
A_WX = 21
A_WR = 1
A_F1 = 14
A_F1L = 38
A_F2 = 19
A_F2L = 49
a_z1 = A_LT1
a_z2 = a_z1 + A_LU
a_z3 = a_z2 + A_LS25
a_z4 = a_z3 + A_LS35
a_z5 = a_z4 + A_LS30
a_z6 = a_z5 + A_LU
a_zc = a_z3 + A_LS35 / 2
a_zg = a_zc + A_XCG
a_zb = LAX - A_LB
a_sk = sketch("xz")
a_sk.polygon([[0, 0], [A_D18 / 2, 0], [A_D18 / 2, a_z1], [A_DU1 / 2, a_z1], [A_DU1 / 2, a_z2], [A_D25 / 2, a_z2], [A_D25 / 2, a_z3], [A_D35 / 2, a_z3], [A_D35 / 2, a_z4], [A_D30 / 2, a_z4], [A_D30 / 2, a_zg], [A_DCG / 2, a_zg], [A_DCG / 2, a_zg + A_WCG], [A_D30 / 2, a_zg + A_WCG], [A_D30 / 2, a_z5], [A_DU2 / 2, a_z5], [A_DU2 / 2, a_z6], [A_D24 / 2, a_z6], [A_D24 / 2, LAX], [A_DB / 2, LAX], [A_DB / 2, a_zb], [0, a_zb]])
a_shaft = revolve(a_sk)
a_fl1 = translate(box(40, 20, A_F1L + 1), 0, A_F1 / 2 + 10, -1)
a_fl1b = translate(box(40, 20, A_F1L + 1), 0, 0 - A_F1 / 2 - 10, -1)
a_shaft = subtract(a_shaft, a_fl1)
a_shaft = subtract(a_shaft, a_fl1b)
a_fl2 = translate(box(40, 20, A_F2L + 1), 0, A_F2 / 2 + 10, LAX - A_F2L)
a_fl2b = translate(box(40, 20, A_F2L + 1), 0, 0 - A_F2 / 2 - 10, LAX - A_F2L)
a_shaft = subtract(a_shaft, a_fl2)
a_shaft = subtract(a_shaft, a_fl2b)
axle = rotateY(a_shaft, 90)
axle = translate(axle, 0, 0, A_D35 / 2)
a_kz = A_D35 - A_KD
a_key1 = translate(box(A_KL - A_KW, A_KW, 10), a_zc, 0, a_kz)
a_key2 = translate(cylinder(10, A_KW / 2), a_zc - A_KL / 2 + A_KW / 2, 0, a_kz)
a_key3 = translate(cylinder(10, A_KW / 2), a_zc + A_KL / 2 - A_KW / 2, 0, a_kz)
a_keyway = union(union(a_key1, a_key2), a_key3)
axle = subtract(axle, a_keyway)
a_wx = a_zc + A_WX + A_WL / 2
a_wz = A_D35 / 2
a_win1 = translate(box(A_WL - 2 * A_WR, A_WW, 30), a_wx, 0, a_wz)
a_win2 = translate(box(A_WL, A_WW - 2 * A_WR, 30), a_wx, 0, a_wz)
a_wc1 = translate(cylinder(30, A_WR), a_wx - A_WL / 2 + A_WR, A_WW / 2 - A_WR, a_wz)
a_wc2 = translate(cylinder(30, A_WR), a_wx + A_WL / 2 - A_WR, A_WW / 2 - A_WR, a_wz)
a_wc3 = translate(cylinder(30, A_WR), a_wx - A_WL / 2 + A_WR, A_WR - A_WW / 2, a_wz)
a_wc4 = translate(cylinder(30, A_WR), a_wx + A_WL / 2 - A_WR, A_WR - A_WW / 2, a_wz)
a_win = union(union(a_win1, a_win2), union(union(a_wc1, a_wc2), union(a_wc3, a_wc4)))
axle = subtract(axle, a_win)
axleP = translate(axle, 0 - a_zc, 0, ZA - A_D35 / 2)

// ---------- 005 STATOR CARRIER (spider) ----------
S_DSH = 190
S_DRIM = 183.08
S_DRI = 170
S_DHUB = 60
S_DBORE = 35
S_LRIM = 38
S_TSH = 3
S_LHUB = 40
S_TWEB = 6
S_DLH = 40
S_PCD = 120
S_NLH = 6
S_KW = 10
S_KD = 3.3
S_RRIB = 1.2
S_ARIB = 5
S_DA = 1
s_RO = S_DRIM / 2
s_RI = S_DRI / 2
s_RH = S_DHUB / 2
s_ZR0 = S_TSH
s_ZR1 = S_TSH + S_LRIM
s_ZMID = S_TSH + S_LRIM / 2
s_ZH0 = s_ZMID - S_LHUB / 2
s_ZH1 = s_ZMID + S_LHUB / 2
s_ZW0 = s_ZMID - S_TWEB / 2
s_ZW1 = s_ZMID + S_TWEB / 2
s_shoulder = cylinder(S_TSH, S_DSH / 2)
s_rimO = translate(cylinder(S_LRIM, s_RO), 0, 0, s_ZR0)
s_hubTop = translate(cylinder(s_ZH1 - s_ZR1 + 1, s_RH + 1), 0, 0, s_ZR1 - 1)
s_rib = translate(cylinder(S_LRIM, S_RRIB), s_RO, 0, s_ZR0)
s_rib = rotateZ(s_rib, 180 - S_ARIB - 120)
s_ribs = circularPattern(s_rib, 3)
s_out = union(s_shoulder, s_rimO)
s_out = union(s_out, s_hubTop)
s_out = union(s_out, s_ribs)
s_skU = sketch("xz")
s_skU.rectangle(s_RH, s_ZW1, s_RI - s_RH, s_ZH1 + 4 - s_ZW1)
s_cavU = revolve(s_skU)
s_cavU = draft(s_cavU, { angle: 0 - S_DA, direction: "z", neutral: s_ZW1 })
s_skL = sketch("xz")
s_skL.rectangle(s_RH, -5, s_RI - s_RH, s_ZW0 + 5)
s_cavL = revolve(s_skL)
s_cavL = draft(s_cavL, { angle: S_DA, direction: "z", neutral: s_ZW0 })
s_core = translate(cylinder(s_ZH0 + 5, s_RH - 0.1), 0, 0, -5)
s_lh = translate(cylinder(S_TWEB + 4, S_DLH / 2), 0, 0, s_ZW0 - 2)
s_lh = draft(s_lh, { angle: 0 - S_DA, direction: "z", neutral: s_ZW1 })
s_lh = translate(s_lh, S_PCD / 2, 0, 0)
s_lh = rotateZ(s_lh, 30)
s_lhs = circularPattern(s_lh, S_NLH)
s_hollow = union(s_cavU, s_cavL)
s_hollow = union(s_hollow, s_core)
s_hollow = union(s_hollow, s_lhs)
s_carrier = subtract(s_out, s_hollow)
s_bore = translate(cylinder(s_ZH1 + 10, S_DBORE / 2), 0, 0, -5)
s_key = translate(box(S_DBORE / 2 + S_KD, S_KW, s_ZH1 + 10), 0 - (S_DBORE / 2 + S_KD) / 2, 0, -5)
s_bore = union(s_bore, s_key)
s_carrier = subtract(s_carrier, s_bore)
spiderP = translate(rotateY(translate(s_carrier, 0, 0, 0 - s_ZMID), 90), 0, 0, ZA)

// ---------- 009 WOUND STATOR (stack LAM-001, coils, liners, NTC) ----------
T_OD = 253.975
T_LS = 38
T_EW = 58
T_ENV = 251.6
T_NS = 36
T_BORE = 183.3
T_LT = 0.25
t_RO = T_OD / 2
t_RB = T_BORE / 2
t_HL = T_LS / 2
t_ZE = T_EW / 2
t_RE = T_ENV / 2
t_blankO = translate(cylinder(T_LS, t_RO), 0, 0, 0 - t_HL)
t_blankI = translate(cylinder(T_LS + 4, t_RB), 0, 0, 0 - t_HL - 2)
t_blank = subtract(t_blankO, t_blankI)
t_skS1 = sketch("xy", 0 - t_HL - 2)
t_skS1.polygon([[90, 3.35], [130, 3.35], [128.607, 19.275], [89.215, 12.329]])
t_skS2 = sketch("xy", t_HL + 2)
t_skS2.polygon([[90, 3.35], [130, 3.35], [128.607, 19.275], [89.215, 12.329]])
t_slotPrism = loft(t_skS1, t_skS2)
t_slotRingO = translate(cylinder(T_LS + 4, 123), 0, 0, 0 - t_HL - 2)
t_slotRingI = translate(cylinder(T_LS + 6, 97.5), 0, 0, 0 - t_HL - 3)
t_slotRing = subtract(t_slotRingO, t_slotRingI)
t_slotBody = intersect(t_slotPrism, t_slotRing)
t_opening = translate(box(10, 2, T_LS + 4), 126, 0, 0 - t_HL - 2)
t_opening = rotateZ(t_opening, 5)
t_slot = union(t_slotBody, t_opening)
t_slots = circularPattern(t_slot, T_NS)
t_stack = subtract(t_blank, t_slots)
t_coilBlock = translate(box(29.3, 40, T_EW), 112.35, 0, 0 - t_ZE)
t_cutU = translate(box(80, 30, T_EW + 10), 0, 15, 0 - t_ZE - 5)
t_cutU = rotateZ(t_cutU, 5)
t_cutU = translate(t_cutU, 111.75, 8.773, 0)
t_cutL = mirror(t_cutU, "xz")
t_coilOuter = subtract(t_coilBlock, t_cutU)
t_coilOuter = subtract(t_coilOuter, t_cutL)
t_envO = translate(cylinder(T_EW + 10, 140), 0, 0, 0 - t_ZE - 5)
t_envI = translate(cylinder(T_EW + 12, t_RE), 0, 0, 0 - t_ZE - 6)
t_envCut = subtract(t_envO, t_envI)
t_coilOuter = subtract(t_coilOuter, t_envCut)
t_toothHole = translate(box(50, 7.1 + 2 * T_LT, T_LS + 0.4), 110, 0, 0 - t_HL - 0.2)
t_toothHole = fillet(t_toothHole, 1)
t_shoeO = translate(cylinder(T_LS + 0.4, 140), 0, 0, 0 - t_HL - 0.2)
t_shoeI = translate(cylinder(T_LS + 2, 122.8), 0, 0, 0 - t_HL - 1)
t_shoeZone = subtract(t_shoeO, t_shoeI)
t_coil = subtract(t_coilOuter, t_toothHole)
t_coil = subtract(t_coil, t_shoeZone)
t_linerO = translate(box(25.2, 6.9 + 2 * T_LT, T_LS), 110.2, 0, 0 - t_HL)
t_linerI = translate(box(30, 6.9, T_LS + 2), 110, 0, 0 - t_HL - 1)
t_liner = subtract(t_linerO, t_linerI)
t_ntc = translate(cylinder(5, 0.9), 110, 0, 22)
t_ntc = rotateZ(t_ntc, 245)
stackP = translate(rotateY(t_stack, 90), 0, 0, ZA)
ntcP = translate(rotateY(t_ntc, 90), 0, 0, ZA)

// ---------- 002 ROTOR SHELL ----------
H_OD = Param.number("Shell OD 274", 274, 260, 290, 0.5)
H_L = 72
H_SEAT = 262
H_SEATL = 46
H_LAND = 258
H_CH = 1
H_PCD = 266
H_NH = 12
H_TAPD = 10
H_DRILLD = 13
H_DRILL = 4.2
h_RO = H_OD / 2
h_RS = H_SEAT / 2
h_RL = H_LAND / 2
h_z1 = (H_L - H_SEATL) / 2
h_z2 = h_z1 + H_SEATL
h_sk = sketch("xz")
h_sk.polygon([[h_RL, 0], [h_RL, h_z1], [h_RS, h_z1], [h_RS, h_z2], [h_RL, h_z2], [h_RL, H_L], [h_RO - H_CH, H_L], [h_RO, H_L - H_CH], [h_RO, H_CH], [h_RO - H_CH, 0]])
h_ring = revolve(h_sk)
h_drill = translate(cylinder(H_DRILLD + 2, H_DRILL / 2), 0, 0, -2)
h_tap = translate(cylinder(H_TAPD + 2, 2.5), 0, 0, -2)
h_hole = union(h_drill, h_tap)
h_holeA = translate(h_hole, H_PCD / 2, 0, 0)
h_holesA = circularPattern(h_holeA, H_NH)
h_holeB = mirror(h_hole, "xy")
h_holeB = translate(h_holeB, H_PCD / 2, 0, H_L)
h_holesB = circularPattern(h_holeB, H_NH)
h_ring = subtract(h_ring, h_holesA)
h_ring = subtract(h_ring, h_holesB)
shellP = translate(rotateY(translate(h_ring, 0, 0, 0 - H_L / 2), 90), 0, 0, ZA)

// ---------- 008 CENTRE DISC + 007 MAGNETS (rotor assembly 011) ----------
R_DBORE = 255.76
R_MT = 3
R_ML = 38
R_MARC = 7.92
R_DDISC = 316
R_TDISC = 3
R_GAPW = 0.05
r_RDI = h_RO + R_GAPW
r_dSk = sketch("xz")
r_dSk.line(r_RDI, 0 - R_TDISC / 2, r_RDI, R_TDISC / 2)
r_dSk.line(r_RDI, R_TDISC / 2, R_DDISC / 2, R_TDISC / 2)
r_dSk.line(R_DDISC / 2, R_TDISC / 2, R_DDISC / 2, 0 - R_TDISC / 2)
r_dSk.line(R_DDISC / 2, 0 - R_TDISC / 2, r_RDI, 0 - R_TDISC / 2)
r_disc = revolve(r_dSk)
discP = translate(rotateY(r_disc, 90), 0, 0, ZA)
r_RI = R_DBORE / 2
r_mSk = sketch("xz")
r_mSk.line(r_RI, 0 - R_ML / 2, r_RI, R_ML / 2)
r_mSk.line(r_RI, R_ML / 2, r_RI + R_MT, R_ML / 2)
r_mSk.line(r_RI + R_MT, R_ML / 2, r_RI + R_MT, 0 - R_ML / 2)
r_mSk.line(r_RI + R_MT, 0 - R_ML / 2, r_RI, 0 - R_ML / 2)
r_mag = revolve(r_mSk, { angle: R_MARC, axis: "z" })
r_mag = rotateZ(r_mag, 90 - R_MARC / 2)

// ---------- 008 RIM 14 x 2.15, TYRE (ref.), WELDS ----------
W_RT = 2.5
W_FH = 10.4
W_BS = 355.6
W_RWI = 54.6
W_TW = 84
W_AW = 3
W_WL = 30
w_rs = h_RO
w_ro = R_DDISC / 2
w_dh = R_TDISC / 2
w_rw0 = w_ro + 0.1
w_rw1 = w_rw0 + W_RT
w_rbs = W_BS / 2
w_rbu = w_rbs - W_RT
w_rft = w_rbs + W_FH
w_af = W_RWI / 2
w_afo = w_af + W_RT
w_aw0 = 15.25
w_aw1 = 20.5
w_au1 = 13.395
w_au2 = 18.64
w_rSk = sketch("xz")
w_rSk.polygon([[w_rft, 0 - w_afo], [w_rbu, 0 - w_afo], [w_rbu, 0 - w_aw1], [w_rw0, 0 - w_aw0], [w_rw0, w_aw0], [w_rbu, w_aw1], [w_rbu, w_afo], [w_rft, w_afo], [w_rft, w_af], [w_rbs, w_af], [w_rbs, w_au2], [w_rw1, w_au1], [w_rw1, 0 - w_au1], [w_rbs, 0 - w_au2], [w_rbs, 0 - w_af], [w_rft, 0 - w_af]])
w_rim = revolve(w_rSk)
w_trr = W_TW / 2
w_trc = TOD / 2 - w_trr
w_toSk = sketch("xz")
w_toSk.circle(w_trc, 0, w_trr)
w_tiSk = sketch("xz")
w_tiSk.circle(w_trc, 0, w_trr - 7)
w_tyre = subtract(revolve(w_toSk), revolve(w_tiSk))
w_tyre = subtract(w_tyre, translate(cylinder(200, w_rft + 0.05), 0, 0, -100))
w_bSk = sketch("xz")
w_bSk.polygon([[w_rbs + 0.05, 20], [w_rbs + 0.05, w_af - 0.05], [w_rft + 0.6, w_af - 0.05], [w_rft + 0.6, 20]])
w_beadF = revolve(w_bSk)
w_beadB = mirror(w_beadF, "xy")
w_tyre = union(w_tyre, w_beadF)
w_tyre = union(w_tyre, w_beadB)
w_leg = W_AW * 1.41421356
w_thS = W_WL / w_rs * 57.29578
w_wsSk = sketch("xz")
w_wsSk.polygon([[w_rs, w_dh], [w_rs, w_dh + w_leg], [w_rs + w_leg, w_dh]])
w_stS = revolve(w_wsSk, { angle: w_thS, axis: "z" })
w_stS = rotateZ(w_stS, 0 - w_thS / 2)
w_wShellF = circularPattern(w_stS, 6)
w_wShellB = mirror(w_wShellF, "xy")
w_thR = W_WL / w_ro * 57.29578
w_wrSk = sketch("xz")
w_wrSk.polygon([[w_rw0 - w_leg, w_dh], [w_rw0, w_dh + w_leg], [w_rw0, w_dh]])
w_stR = revolve(w_wrSk, { angle: w_thR, axis: "z" })
w_stR = rotateZ(w_stR, 30 - w_thR / 2)
w_wRimF = circularPattern(w_stR, 6)
w_wRimB = mirror(w_wRimF, "xy")
rimP = translate(rotateY(w_rim, 90), 0, 0, ZA)
tyreP = translate(rotateY(w_tyre, 90), 0, 0, ZA)
wsFP = translate(rotateY(w_wShellF, 90), 0, 0, ZA)
wsBP = translate(rotateY(w_wShellB, 90), 0, 0, ZA)
wrFP = translate(rotateY(w_wRimF, 90), 0, 0, ZA)
wrBP = translate(rotateY(w_wRimB, 90), 0, 0, ZA)

// ---------- 003 SIDE COVER - DRIVE SIDE (brake disc) ----------
D_DOD = 276
D_TFL = 8
D_DSP = 258
D_LSP = 6
D_DSB = 248
D_DGR = 254
D_WGR = 3.4
D_PCDF = 266
D_DFH = 5.5
D_NFH = 12
D_DHUB = 140
D_DPIL = 84
D_HPIL = 3
D_HUBL = 25
D_DHUBI = 100
D_AWO = 17
D_TWEB = 6
D_DREC = 72
D_AREC = 6.1
D_DLIP = 28
D_TLIP = 1
D_DSEAL = 45
D_LSEAL = 7
D_DBRG = 52
D_LBRG = 14.85
D_DCG = 55.8
D_WCG = 2.15
D_LBOSS = 27
D_PCDM = 120
D_DDR = 8.3
D_LDR = 20
D_CDR = 0.5
D_FW = 5
D_FH = 8
D_FR0 = 74
D_FR1 = 126
D_RT = 4
D_RR0 = 40
D_RR1 = 95
D_RH = 5
D_DRA = 1
D_PDP = 10
D_PCI = 44.7
D_PCO = 62.4
D_POF = 12.8
d_aWI = D_AWO + D_TWEB
d_aHI = D_HPIL + D_HUBL
d_aL1 = D_AREC + D_TLIP
d_aS1 = d_aL1 + D_LSEAL
d_aB1 = d_aS1 + D_LBRG
d_aG1 = d_aB1 + D_WCG
d_aEnd = D_AREC + D_LBOSS
d_aFL = D_AWO + D_TFL
d_aSP = d_aFL + D_LSP
d_gz0 = d_aFL + (D_LSP - D_WGR) / 2
d_gz1 = d_gz0 + D_WGR
d_bsk = sketch("xz")
d_bsk.polygon([[0, -1], [0, d_aEnd + 1], [D_DREC / 2 + 4, d_aEnd + 1], [D_DREC / 2 + 4, d_aSP], [D_DSP / 2, d_aSP], [D_DSP / 2, d_gz1], [D_DGR / 2, d_gz1], [D_DGR / 2, d_gz0], [D_DSP / 2, d_gz0], [D_DSP / 2, d_aFL], [D_DOD / 2, d_aFL], [D_DOD / 2, -1]])
d_blank = revolve(d_bsk)
d_fin = box(D_FR1 - D_FR0, D_FW, D_FH + 0.5)
d_fin = translate(d_fin, (D_FR0 + D_FR1) / 2, 0, -0.5)
d_fin = draft(d_fin, { angle: D_DRA, direction: "z", neutral: 0 })
d_fin = rotateX(d_fin, 180)
d_fin = translate(d_fin, 0, 0, D_AWO)
d_fin = rotateZ(d_fin, 15)
d_fins = circularPattern(d_fin, 12)
d_rib = box(D_RR1 - D_RR0, D_RT, D_RH + 0.5)
d_rib = translate(d_rib, (D_RR0 + D_RR1) / 2, 0, d_aWI - 0.5)
d_rib = draft(d_rib, { angle: D_DRA, direction: "z", neutral: d_aWI })
d_ribs = circularPattern(d_rib, 12)
d_tD = Math.tan(D_DRA * Math.PI / 180)
d_d0 = -2 * d_tD
d_d1 = D_PDP * d_tD
d_yi0 = (0.5 * (D_PCI + d_d0) - (D_POF + d_d0)) / 0.8660254
d_yo0 = (0.5 * (D_PCO - d_d0) - (D_POF + d_d0)) / 0.8660254
d_yi1 = (0.5 * (D_PCI + d_d1) - (D_POF + d_d1)) / 0.8660254
d_yo1 = (0.5 * (D_PCO - d_d1) - (D_POF + d_d1)) / 0.8660254
d_pk0 = sketch("xy", D_HPIL - 2)
d_pk0.polygon([[D_PCI + d_d0, 0 - d_yi0], [D_PCO - d_d0, 0 - d_yo0], [D_PCO - d_d0, d_yo0], [D_PCI + d_d0, d_yi0]])
d_pk1 = sketch("xy", D_HPIL + D_PDP)
d_pk1.polygon([[D_PCI + d_d1, 0 - d_yi1], [D_PCO - d_d1, 0 - d_yo1], [D_PCO - d_d1, d_yo1], [D_PCI + d_d1, d_yi1]])
d_pocket = loft(d_pk0, d_pk1)
d_pockets = circularPattern(d_pocket, 6)
d_outVoid = translate(cylinder(D_AWO + 2, D_DOD / 2 + 2), 0, 0, -2)
d_hub = translate(cylinder(D_AWO - D_HPIL + 1, D_DHUB / 2), 0, 0, D_HPIL)
d_pilot = cylinder(D_HPIL + 0.5, D_DPIL / 2)
d_outVoid = subtract(d_outVoid, d_hub)
d_outVoid = subtract(d_outVoid, d_pilot)
d_outVoid = subtract(d_outVoid, d_fins)
d_outVoid = union(d_outVoid, d_pockets)
d_recess = translate(cylinder(D_AREC + 2, D_DREC / 2), 0, 0, -2)
d_outVoid = union(d_outVoid, d_recess)
d_inVoid = translate(cylinder(40 - d_aWI, D_DSB / 2), 0, 0, d_aWI)
d_ring = subtract(cylinder(d_aHI - d_aWI + 1, D_DHUB / 2), translate(cylinder(d_aHI - d_aWI + 3, D_DHUBI / 2), 0, 0, -1))
d_ring = translate(d_ring, 0, 0, d_aWI - 1)
d_boss = translate(cylinder(d_aEnd - d_aWI + 1, D_DREC / 2), 0, 0, d_aWI - 1)
d_inVoid = subtract(d_inVoid, d_ring)
d_inVoid = subtract(d_inVoid, d_boss)
d_inVoid = subtract(d_inVoid, d_ribs)
d_cover = subtract(d_blank, d_outVoid)
d_cover = subtract(d_cover, d_inVoid)
d_csk2 = sketch("xz")
d_csk2.polygon([[0, D_AREC - 1], [0, d_aEnd + 3], [D_DBRG / 2, d_aEnd + 3], [D_DBRG / 2, d_aG1], [D_DCG / 2, d_aG1], [D_DCG / 2, d_aB1], [D_DBRG / 2, d_aB1], [D_DBRG / 2, d_aS1], [D_DSEAL / 2, d_aS1], [D_DSEAL / 2, d_aL1], [D_DLIP / 2, d_aL1], [D_DLIP / 2, D_AREC - 1]])
d_bore = revolve(d_csk2)
d_cover = subtract(d_cover, d_bore)
d_drl = translate(cylinder(D_LDR + 2, D_DDR / 2), 0, 0, D_HPIL - 2)
d_tip = translate(cylinder((D_DDR / 2) / Math.tan(59 * Math.PI / 180), D_DDR / 2, 0), 0, 0, D_HPIL + D_LDR)
d_csk = translate(cylinder(2 + D_CDR + 2, D_DDR / 2 + D_CDR + 2, D_DDR / 2 - 2), 0, 0, D_HPIL - 2)
d_m8 = union(union(d_drl, d_tip), d_csk)
d_m8 = translate(d_m8, D_PCDM / 2, 0, 0)
d_m8 = rotateZ(d_m8, 30)
d_m8s = circularPattern(d_m8, 6)
d_cover = subtract(d_cover, d_m8s)
d_fh = translate(cylinder(D_TFL + 4, D_DFH / 2), D_PCDF / 2, 0, D_AWO - 2)
d_fhs = circularPattern(d_fh, D_NFH)
d_cover = subtract(d_cover, d_fhs)
d_regB = translate(cylinder(d_aEnd - D_AREC + 2, 30), 0, 0, D_AREC - 1)
d_regM = translate(cylinder(d_aHI - 1, 6.2), D_PCDM / 2, 0, 1.5)
d_regM = rotateZ(d_regM, 30)
d_regMs = circularPattern(d_regM, 6)
d_regF = translate(cylinder(D_TFL + 2, D_DFH / 2 + 1), D_PCDF / 2, 0, D_AWO - 1)
d_regFs = circularPattern(d_regF, D_NFH)
d_regR1 = subtract(translate(cylinder(2, D_DOD / 2 + 3), 0, 0, D_AWO - 1), translate(cylinder(4, D_DOD / 2 - 2), 0, 0, D_AWO - 2))
d_regR2 = subtract(translate(cylinder(2, D_DSB / 2 + 2), 0, 0, d_aSP - 1), translate(cylinder(4, D_DSB / 2 - 2), 0, 0, d_aSP - 2))
d_regR3 = subtract(translate(cylinder(2, D_DHUB / 2 + 2), 0, 0, D_AWO - 1), translate(cylinder(4, D_DHUB / 2 - 2), 0, 0, D_AWO - 2))
d_regFR = union(union(union(d_regFs, d_regR1), d_regR2), d_regR3)
d_regP = translate(box(D_PCO - D_PCI + 4, 2 * d_yo0 + 4, 2), (D_PCI + D_PCO) / 2, 0, D_HPIL - 1)
d_regPs = circularPattern(d_regP, 6)
d_regN = subtract(translate(cylinder(D_FH + 1.6, D_FR1 + 2), 0, 0, D_AWO - D_FH - 1), translate(cylinder(D_FH + 4, D_FR0 - 2), 0, 0, D_AWO - D_FH - 2))
XD = 0 - H_L / 2 - d_aFL
dcoverP = translate(rotateY(d_cover, 90), XD, 0, ZA)
d_ins = subtract(cylinder(16, D_DDR / 2 - 0.05), translate(cylinder(20, 3.3235), 0, 0, -2))
d_ins = translate(d_ins, D_PCDM / 2, 0, D_HPIL + 0.6)
d_insA = rotateY(d_ins, 90)
d_osk = sketch("xz")
d_osk.circle(D_DGR / 2 + 1.25, (d_gz0 + d_gz1) / 2, 1.25)
d_oring = translate(rotateY(revolve(d_osk), 90), XD, 0, ZA)

// ---------- 004 SIDE COVER - CABLE SIDE ----------
C_DF = 276
C_DSP = 258
C_LSP = 6
C_DOG = 254
C_WOG = 3.4
C_DSB = 248
C_TF = 8
C_TW = 6
C_LH = 30
C_L28 = 28
C_DH = 82
C_DB = 62
C_DCG = 65.8
C_WCG = 2.15
C_AG0 = 2
C_LB = 15.85
C_DRL = 48
C_LRL = 2
C_DS = 47
C_LS = 7
C_DL = 33
C_DPCD = 266
C_DBH = 5.5
C_NB = 12
C_NR = 6
C_TR = 5
C_HRI = 8
C_HRO = 4
C_DR = 1
c_t = Math.tan(C_DR * Math.PI / 180)
c_aS = C_LH - C_L28
c_aF = c_aS + C_LSP
c_aO = c_aF + C_TF
c_aW = c_aO - C_TW
c_aG1 = C_AG0 + C_WCG
c_aSh = c_aG1 + C_LB
c_aR = c_aSh + C_LRL
c_aL = c_aR + C_LS
c_aOG0 = c_aS + (C_LSP - C_WOG) / 2
c_aOG1 = c_aOG0 + C_WOG
c_rH = C_DH / 2
c_rHi = c_rH - c_aW * c_t
c_rHo = c_rH - (C_LH - c_aO) * c_t
c_sk = sketch("xz")
c_sk.line(C_DB / 2, 0, C_DB / 2, C_AG0)
c_sk.line(C_DB / 2, C_AG0, C_DCG / 2, C_AG0)
c_sk.line(C_DCG / 2, C_AG0, C_DCG / 2, c_aG1)
c_sk.line(C_DCG / 2, c_aG1, C_DB / 2, c_aG1)
c_sk.line(C_DB / 2, c_aG1, C_DB / 2, c_aSh)
c_sk.line(C_DB / 2, c_aSh, C_DRL / 2, c_aSh)
c_sk.line(C_DRL / 2, c_aSh, C_DRL / 2, c_aR)
c_sk.line(C_DRL / 2, c_aR, C_DS / 2, c_aR)
c_sk.line(C_DS / 2, c_aR, C_DS / 2, c_aL)
c_sk.line(C_DS / 2, c_aL, C_DL / 2, c_aL)
c_sk.line(C_DL / 2, c_aL, C_DL / 2, C_LH)
c_sk.line(C_DL / 2, C_LH, c_rHo, C_LH)
c_sk.line(c_rHo, C_LH, c_rH, c_aO)
c_sk.line(c_rH, c_aO, C_DF / 2, c_aO)
c_sk.line(C_DF / 2, c_aO, C_DF / 2, c_aF)
c_sk.line(C_DF / 2, c_aF, C_DSP / 2, c_aF)
c_sk.line(C_DSP / 2, c_aF, C_DSP / 2, c_aOG1)
c_sk.line(C_DSP / 2, c_aOG1, C_DOG / 2, c_aOG1)
c_sk.line(C_DOG / 2, c_aOG1, C_DOG / 2, c_aOG0)
c_sk.line(C_DOG / 2, c_aOG0, C_DSP / 2, c_aOG0)
c_sk.line(C_DSP / 2, c_aOG0, C_DSP / 2, c_aS)
c_sk.line(C_DSP / 2, c_aS, C_DSB / 2, c_aS)
c_sk.line(C_DSB / 2, c_aS, C_DSB / 2, c_aW)
c_sk.line(C_DSB / 2, c_aW, c_rH, c_aW)
c_sk.line(c_rH, c_aW, c_rHi, 0)
c_sk.line(c_rHi, 0, C_DB / 2, 0)
c_cover = revolve(c_sk)
c_rs1 = sketch("xz", 0 - C_TR / 2)
c_rs1.polygon([[c_rH - 1, c_aW + 0.5], [C_DSB / 2 + 0.5, c_aW + 0.5], [C_DSB / 2 + 0.5, c_aW - C_HRO], [c_rH - 1, c_aW - C_HRI]])
c_rs2 = sketch("xz", C_TR / 2)
c_rs2.polygon([[c_rH - 1, c_aW + 0.5], [C_DSB / 2 + 0.5, c_aW + 0.5], [C_DSB / 2 + 0.5, c_aW - C_HRO], [c_rH - 1, c_aW - C_HRI]])
c_rib = loft(c_rs1, c_rs2)
c_rib = draft(c_rib, { angle: 0 - C_DR, direction: "z", neutral: c_aW })
c_rib = rotateZ(c_rib, 30)
c_ribs = circularPattern(c_rib, C_NR)
c_cover = union(c_cover, c_ribs)
c_bh = translate(cylinder(C_LH + 10, C_DBH / 2), C_DPCD / 2, 0, -5)
c_bholes = circularPattern(c_bh, C_NB)
c_cover = subtract(c_cover, c_bholes)
XC = H_L / 2 - c_aF
ccoverP = translate(rotateY(c_cover, 90), XC, 0, ZA)
c_osk = sketch("xz")
c_osk.circle(C_DOG / 2 + 1.25, (c_aOG0 + c_aOG1) / 2, 1.25)
c_oring = translate(rotateY(revolve(c_osk), 90), XC, 0, ZA)

// ---------- 010 HALL SENSOR PCB + 3 x SS41F ----------
P_RI = 96
P_RO = 120
P_ARC = 130
P_T = 1.6
P_HD = 3.2
P_HR = 108
P_HA = 40
P_PITCH = 60
P_RF = 126.2
P_INS = 4
p_sk = sketch("xz")
p_sk.rectangle(P_RI, 0, P_RO - P_RI, P_T)
p_board = revolve(p_sk, { angle: P_ARC, axis: "z" })
p_board = rotateZ(p_board, 90 - P_ARC / 2)
p_hole1 = translate(cylinder(P_T + 6, P_HD / 2), 0, P_HR, -3)
p_board = subtract(p_board, rotateZ(p_hole1, P_HA))
p_board = subtract(p_board, rotateZ(p_hole1, 0 - P_HA))
p_sbody = translate(box(4.0, 1.52, 3.0), 0, P_RF - 1.52 / 2, 0 - P_INS)
p_leadY = P_RF - 1.52 / 2
p_legTop = P_T + 0.05 + 0.38
p_legV = translate(box(0.43, 0.38, p_legTop - (3.0 - P_INS) + 0.5), 0, p_leadY, 3.0 - P_INS - 0.5)
p_legHlen = p_leadY + 0.38 / 2 - (P_RO - 2)
p_legH = translate(box(0.43, p_legHlen, 0.38), 0, P_RO - 2 + p_legHlen / 2, P_T + 0.05)
p_lead = union(p_legV, p_legH)
p_leads = union(union(translate(p_lead, -1.27, 0, 0), p_lead), translate(p_lead, 1.27, 0, 0))
p_sensor = union(p_sbody, p_leads)
XP = t_ZE + 0.2
pcbP = translate(rotateY(p_board, 90), XP, 0, ZA)
hs1P = translate(rotateY(rotateZ(p_sensor, P_PITCH), 90), XP, 0, ZA)
hs2P = translate(rotateY(p_sensor, 90), XP, 0, ZA)
hs3P = translate(rotateY(rotateZ(p_sensor, 0 - P_PITCH), 90), XP, 0, ZA)

// ---------- BOUGHT-OUT PARTS (balloons 9-13, 19, 24, 25, 27, 28) ----------
// bearing / seal / circlip blanks are built on the Z axis from z = 0, then turned onto X
b1Sk = sketch("xz")
b1Sk.rectangle(12.5, 0, 13.5, 15)
brg6205 = revolve(b1Sk)
brg6205 = subtract(brg6205, translate(subtract(cylinder(17, 22.5), cylinder(17, 16)), 0, 0, -1))
brg6205 = union(brg6205, translate(subtract(cylinder(13, 23), cylinder(13, 15.5)), 0, 0, 1))
b2Sk = sketch("xz")
b2Sk.rectangle(15, 0, 16, 16)
brg6206 = revolve(b2Sk)
brg6206 = subtract(brg6206, translate(subtract(cylinder(18, 27), cylinder(18, 19)), 0, 0, -1))
brg6206 = union(brg6206, translate(subtract(cylinder(14, 27.5), cylinder(14, 18.5)), 0, 0, 1))
XB1 = a_z3 - a_zc - 15
XB2 = a_z4 - a_zc
brg1P = translate(rotateY(brg6205, 90), XB1, 0, ZA)
brg2P = translate(rotateY(brg6206, 90), XB2, 0, ZA)
s1Sk = sketch("xz")
s1Sk.rectangle(12.5, 0, 10, 6.9)
seal1 = revolve(s1Sk)
seal1 = subtract(seal1, translate(subtract(cylinder(3, 20), cylinder(3, 15)), 0, 0, -1))
s2Sk = sketch("xz")
s2Sk.rectangle(15, 0, 8.5, 7)
seal2 = revolve(s2Sk)
seal2 = subtract(seal2, translate(subtract(cylinder(3, 21), cylinder(3, 17.5)), 0, 0, 5))
seal1P = translate(rotateY(seal1, 90), XD + d_aL1, 0, ZA)
seal2P = translate(rotateY(seal2, 90), XC + c_aR, 0, ZA)
cl1 = subtract(cylinder(1.5, 18), translate(cylinder(3, A_DCG / 2), 0, 0, -1))
cl2 = subtract(cylinder(2, D_DCG / 2), translate(cylinder(4, 23), 0, 0, -1))
cl3 = subtract(cylinder(2, C_DCG / 2), translate(cylinder(4, 28), 0, 0, -1))
cl1P = translate(rotateY(cl1, 90), a_zg - a_zc + 0.05, 0, ZA)
cl2P = translate(rotateY(cl2, 90), XD + d_aB1 + 0.05, 0, ZA)
cl3P = translate(rotateY(cl3, 90), XC + C_AG0, 0, ZA)
// hex nuts: M18 AF27, M24 AF36 (threads plain, as drawn)
n18a = sketch("xy", 0)
n18a.polygon([[15.588, 0], [7.794, 13.5], [-7.794, 13.5], [-15.588, 0], [-7.794, -13.5], [7.794, -13.5]])
n18b = sketch("xy", 15)
n18b.polygon([[15.588, 0], [7.794, 13.5], [-7.794, 13.5], [-15.588, 0], [-7.794, -13.5], [7.794, -13.5]])
nut18 = subtract(loft(n18a, n18b), translate(cylinder(17, 9), 0, 0, -1))
n18c = sketch("xy", 0)
n18c.polygon([[15.588, 0], [7.794, 13.5], [-7.794, 13.5], [-15.588, 0], [-7.794, -13.5], [7.794, -13.5]])
n18d = sketch("xy", 9)
n18d.polygon([[15.588, 0], [7.794, 13.5], [-7.794, 13.5], [-15.588, 0], [-7.794, -13.5], [7.794, -13.5]])
nut18t = subtract(loft(n18c, n18d), translate(cylinder(11, 9), 0, 0, -1))
n24a = sketch("xy", 0)
n24a.polygon([[20.785, 0], [10.392, 18], [-10.392, 18], [-20.785, 0], [-10.392, -18], [10.392, -18]])
n24b = sketch("xy", 19)
n24b.polygon([[20.785, 0], [10.392, 18], [-10.392, 18], [-20.785, 0], [-10.392, -18], [10.392, -18]])
nut24 = subtract(loft(n24a, n24b), translate(cylinder(21, 12), 0, 0, -1))
n24c = sketch("xy", 0)
n24c.polygon([[20.785, 0], [10.392, 18], [-10.392, 18], [-20.785, 0], [-10.392, -18], [10.392, -18]])
n24d = sketch("xy", 11)
n24d.polygon([[20.785, 0], [10.392, 18], [-10.392, 18], [-20.785, 0], [-10.392, -18], [10.392, -18]])
nut24t = subtract(loft(n24c, n24d), translate(cylinder(13, 12), 0, 0, -1))
nutO18P = translate(rotateY(nut18, 90), XDL - 25, 0, ZA)
nutI18P = translate(rotateY(nut18t, 90), XDL, 0, ZA)
nutI24P = translate(rotateY(nut24t, 90), XDR - 11, 0, ZA)
nutO24P = translate(rotateY(nut24, 90), XDR + 15, 0, ZA)
// lock plates and torque arm: D-holes on the axle flats (14 drive, 19 cable)
dh18 = subtract(translate(cylinder(4, 9), 0, 0, -1), translate(box(40, 20, 6), 0, A_F1 / 2 + 10, -2))
dh18 = subtract(dh18, translate(box(40, 20, 6), 0, 0 - A_F1 / 2 - 10, -2))
lp1 = subtract(cylinder(2, 20), dh18)
dh24 = subtract(translate(cylinder(9, 12), 0, 0, -2), translate(box(40, 20, 13), 0, A_F2 / 2 + 10, -4))
dh24 = subtract(dh24, translate(box(40, 20, 13), 0, 0 - A_F2 / 2 - 10, -4))
lp2 = subtract(cylinder(2, 25), dh24)
lp1P = translate(rotateY(lp1, 90), XDL - 10, 0, ZA)
lp2P = translate(rotateY(lp2, 90), XDR + 13, 0, ZA)
ta = union(cylinder(5, 40), translate(box(30, 110, 5), 0, 55, 0))
ta = union(ta, translate(cylinder(5, 18), 0, 110, 0))
ta = subtract(ta, dh24)
ta = subtract(ta, translate(cylinder(9, 5.25), 0, 110, -2))
taP = translate(rotateY(ta, 90), XDR + 8, 0, ZA)
// brake disc on the drive cover's hub face (z 3), 4 thick over the Ø84 pilot
bd = subtract(cylinder(4, 110), translate(cylinder(6, D_DPIL / 2), 0, 0, -1))
bdh = translate(cylinder(6, 4.25), D_PCDM / 2, 0, -1)
bdh = rotateZ(bdh, 30)
bd = subtract(bd, circularPattern(bdh, 6))
bdv = translate(cylinder(6, 9), 85, 0, -1)
bd = subtract(bd, circularPattern(bdv, 6))
bdP = translate(rotateY(translate(bd, 0, 0, D_HPIL - 4), 90), XD, 0, ZA)
bb = union(translate(cylinder(4.4, 7), 0, 0, -4.4), translate(cylinder(14.5, 3.3), 0, 0, -0.5))
bb = translate(bb, D_PCDM / 2, 0, D_HPIL - 4)
bbA = rotateY(bb, 90)
// cover screws M5 x 16 12.9: 12 per side at PCD 266 into the shell's tapped ends
cs = union(translate(cylinder(5, 4.25), 0, 0, -5), translate(cylinder(16.5, 2.45), 0, 0, -0.5))
csD = rotateY(translate(cs, H_PCD / 2, 0, 0), 90)
csC = rotateY(translate(mirror(cs, "xy"), H_PCD / 2, 0, 0), 90)
XSD = XD + D_AWO
XSC = XC + c_aO

assembly(body("Axle NEMI-HM254-006", axleP, "#8a9099"), body("Stator carrier (spider) NEMI-HM254-005", spiderP, "#b9bec5"), body("Lamination stack NEMI-HM254-LAM-001", stackP, "#5a6470"), body("Rotor shell NEMI-HM254-002", shellP, "#2a2a2a"), body("Rim centre disc NEMI-HM254-008", discP, "#8a96a3"), body("Rim 14 x 2.15 MT", rimP, "#b8bec6"), body("Tyre 90/90-14 (ref.)", tyreP, "#1e1e1e"), body("Fillet weld a3 6x30 disc to shell", wsFP, "#c08a3e"), body("Fillet weld a3 6x30 disc to shell", wsBP, "#c08a3e"), body("Fillet weld a3 6x30 disc to rim", wrFP, "#c08a3e"), body("Fillet weld a3 6x30 disc to rim", wrBP, "#c08a3e"), body("Side cover - drive side NEMI-HM254-003", dcoverP, "#a9b1ba"), body("Side cover - cable side NEMI-HM254-004", ccoverP, "#b9bec4"), body("O-ring 251 x 2.5 NBR", d_oring, "#1c1c1c"), body("O-ring 251 x 2.5 NBR", c_oring, "#1c1c1c"), body("Hall sensor PCB NEMI-HM254-010", pcbP, "#1b5e3a"), body("Hall sensor SS41F", hs1P, "#1a1a1a"), body("Hall sensor SS41F", hs2P, "#1a1a1a"), body("Hall sensor SS41F", hs3P, "#1a1a1a"), body("NTC thermistor 10k B3950", ntcP, "#222222"), body("Ball bearing 6205-2RS (floating)", brg1P, "#c9ced4"), body("Ball bearing 6206-2RS (fixed)", brg2P, "#c9ced4"), body("Shaft seal 25x45x7", seal1P, "#202020"), body("Shaft seal 30x47x7", seal2P, "#202020"), body("Circlip DIN 471 30", cl1P, "#3a3a3a"), body("Circlip DIN 472 52", cl2P, "#3a3a3a"), body("Circlip DIN 472 62", cl3P, "#3a3a3a"), body("Axle nut M18x1.5", nutO18P, "#9aa0a8"), body("Axle nut M18x1.5 thin (inner)", nutI18P, "#9aa0a8"), body("Axle nut M24x1.5 thin (inner)", nutI24P, "#9aa0a8"), body("Axle nut M24x1.5", nutO24P, "#9aa0a8"), body("Lock plate M18", lp1P, "#7d848c"), body("Lock plate M24", lp2P, "#7d848c"), body("Torque arm", taP, "#6d747c"), body("Brake disc", bdP, "#8c8f93"), body("Brake disc bolt M8", translate(rotateX(bbA, 30), XD, 0, ZA), "#4a4f55"), body("Brake disc bolt M8", translate(rotateX(bbA, 90), XD, 0, ZA), "#4a4f55"), body("Brake disc bolt M8", translate(rotateX(bbA, 150), XD, 0, ZA), "#4a4f55"), body("Brake disc bolt M8", translate(rotateX(bbA, 210), XD, 0, ZA), "#4a4f55"), body("Brake disc bolt M8", translate(rotateX(bbA, 270), XD, 0, ZA), "#4a4f55"), body("Brake disc bolt M8", translate(rotateX(bbA, 330), XD, 0, ZA), "#4a4f55"), body("Wire-thread insert M8x1.25 2D", translate(rotateX(d_insA, 30), XD, 0, ZA), "#d4d8de"), body("Wire-thread insert M8x1.25 2D", translate(rotateX(d_insA, 90), XD, 0, ZA), "#d4d8de"), body("Wire-thread insert M8x1.25 2D", translate(rotateX(d_insA, 150), XD, 0, ZA), "#d4d8de"), body("Wire-thread insert M8x1.25 2D", translate(rotateX(d_insA, 210), XD, 0, ZA), "#d4d8de"), body("Wire-thread insert M8x1.25 2D", translate(rotateX(d_insA, 270), XD, 0, ZA), "#d4d8de"), body("Wire-thread insert M8x1.25 2D", translate(rotateX(d_insA, 330), XD, 0, ZA), "#d4d8de"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 0), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 30), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 60), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 90), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 120), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 150), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 180), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 210), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 240), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 270), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 300), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csD, 330), XSD, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 0), XSC, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 30), XSC, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 60), XSC, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 90), XSC, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 120), XSC, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 150), XSC, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 180), XSC, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 210), XSC, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 240), XSC, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 270), XSC, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 300), XSC, 0, ZA), "#30343a"), body("Cover screw M5x16 12.9", translate(rotateX(csC, 330), XSC, 0, ZA), "#30343a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 0), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 9), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 18), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 27), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 36), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 45), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 54), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 63), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 72), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 81), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 90), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 99), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 108), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 117), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 126), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 135), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 144), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 153), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 162), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 171), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 180), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 189), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 198), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 207), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 216), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 225), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 234), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 243), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 252), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 261), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 270), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 279), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 288), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 297), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 306), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 315), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 324), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 333), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 342), 90), 0, 0, ZA), "#3a4a5a"), body("Magnet NEMI-HM254-007", translate(rotateY(rotateZ(r_mag, 351), 90), 0, 0, ZA), "#3a4a5a"), body("Coil", translate(rotateY(rotateZ(t_coil, 0), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 10), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 20), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 30), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 40), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 50), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 60), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 70), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 80), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 90), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 100), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 110), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 120), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 130), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 140), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 150), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 160), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 170), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 180), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 190), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 200), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 210), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 220), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 230), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 240), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 250), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 260), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 270), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 280), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 290), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 300), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 310), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 320), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 330), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 340), 90), 0, 0, ZA), "#b87333"), body("Coil", translate(rotateY(rotateZ(t_coil, 350), 90), 0, 0, ZA), "#b87333"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 0), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 10), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 20), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 30), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 40), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 50), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 60), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 70), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 80), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 90), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 100), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 110), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 120), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 130), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 140), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 150), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 160), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 170), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 180), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 190), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 200), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 210), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 220), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 230), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 240), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 250), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 260), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 270), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 280), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 290), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 300), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 310), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 320), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 330), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 340), 90), 0, 0, ZA), "#e8d9a8"), body("Slot liner Nomex 410", translate(rotateY(rotateZ(t_liner, 350), 90), 0, 0, ZA), "#e8d9a8") )
