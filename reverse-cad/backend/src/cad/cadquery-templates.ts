/**
 * Hardcoded, verified CadQuery Python templates for specific model types.
 * These bypass LLM generation entirely to guarantee correct geometry.
 *
 * Key fixes vs LLM-generated code:
 *  - Wheels in XZ plane (axle along Y) so they appear as CIRCLES from side view
 *  - Seat is a proper ellipse saddle (not a flat disc)
 *  - Fork uses tube_xz (correct angle, not arbitrary rotation)
 *  - Handlebar along Y axis (left-right), not X
 */

export const MOTORCYCLE_TEMPLATE = `\
# ── Helpers ──────────────────────────────────────────────────────────────────
# _sf / _sc are pre-injected by the executor

def tube_xz(x1, z1, x2, z2, r=15, t=2, y=0):
    dx, dz = x2 - x1, z2 - z1
    L = math.sqrt(dx*dx + dz*dz)
    outer = cq.Workplane("XY").circle(r).extrude(L).translate((0, 0, -L / 2))
    inner = cq.Workplane("XY").circle(max(1, r - t)).extrude(L + 2).translate((0, 0, -L / 2 - 1))
    cyl = outer.cut(inner)
    ang = math.degrees(math.atan2(dx, dz))
    return cyl.rotate((0, 0, 0), (0, 1, 0), ang).translate(((x1 + x2) / 2, y, (z1 + z2) / 2))

def make_wheel(cx, wr, tw, hub_r=25, n_spokes=6):
    # Wheels in XZ plane — axle along Y — side-view shows a CIRCLE
    cross_r = min(tw * 0.48, wr * 0.28)
    t_out   = wr + cross_r
    t_in    = max(wr - cross_r, hub_r * 3.0)
    raw  = (cq.Workplane("XZ").circle(t_out).extrude(tw)
              .cut(cq.Workplane("XZ").circle(t_in).extrude(tw + 4).translate((0, -2, 0)))
              .translate((0, -tw / 2, 0)))
    tyre = _sf(raw, cross_r * 0.55)
    rim_R = t_in - 3
    rim_i = max(hub_r * 1.9, 15)
    rim_w = tw * 0.22
    rim   = (cq.Workplane("XZ").circle(rim_R).extrude(rim_w)
               .cut(cq.Workplane("XZ").circle(rim_i).extrude(rim_w + 4).translate((0, -2, 0)))
               .translate((0, -rim_w / 2, 0)))
    hub   = (cq.Workplane("XZ").circle(hub_r).extrude(tw * 0.85)
               .translate((0, -tw * 0.425, 0)))
    slen  = max(rim_R - hub_r - 4, 20)
    sp    = (cq.Workplane("XZ").rect(5, slen).extrude(3)
               .translate((0, -1.5, hub_r + slen / 2)))
    spokes = sp
    for i in range(1, n_spokes):
        spokes = spokes.union(sp.rotate((0, 0, 0), (0, 1, 0), i * 360 / n_spokes))
    return tyre.union(rim).union(hub).union(spokes).translate((cx, 0, wr))

# ── Parameters ────────────────────────────────────────────────────────────────
WHEELBASE = 1380   # Param: Wheelbase (mm)
WHEEL_R   = 295    # Param: Wheel Radius (mm)
TYRE_W_F  = 120    # Param: Front Tyre Width (mm)
TYRE_W_R  = 180    # Param: Rear Tyre Width (mm)
TUBE_R    = 28     # Param: Frame Tube Radius (mm)
TUBE_T    = 3.5    # Param: Frame Wall Thickness (mm)

# Key positions: X=forward, Z=up, origin = ground midpoint between axles
REAR   = (-WHEELBASE / 2,        WHEEL_R)
FRONT  = ( WHEELBASE / 2,        WHEEL_R)
SA_PIV = (-WHEELBASE * 0.04,     WHEEL_R + 85)
BB     = ( WHEELBASE * 0.04,     WHEEL_R + 70)
HEAD_B = ( WHEELBASE * 0.42,     WHEEL_R + 510)
HEAD_T = ( WHEELBASE * 0.43,     WHEEL_R + 640)
SEAT_P = ( WHEELBASE * 0.08,     WHEEL_R + 555)

# ── Frame ─────────────────────────────────────────────────────────────────────
backbone  = tube_xz(*SA_PIV, *HEAD_T, r=TUBE_R * 1.4,  t=TUBE_T)
upper_r   = tube_xz(*SEAT_P, *HEAD_T, r=TUBE_R,         t=TUBE_T)
lower_r   = tube_xz(*BB,     *HEAD_B, r=TUBE_R,         t=TUBE_T)
head_tube = tube_xz(*HEAD_B, *HEAD_T, r=TUBE_R * 1.8,   t=TUBE_T)
swing_l   = tube_xz(*SA_PIV, *REAR,   r=TUBE_R * 0.82,  t=TUBE_T, y=TUBE_R * 2)
swing_r   = swing_l.mirror("XZ")
frame     = (backbone.union(upper_r).union(lower_r).union(head_tube)
             .union(swing_l).union(swing_r))

# ── Engine: V-twin (cylinder block + two angled heads) ───────────────────────
eng_block = cq.Workplane("XY").circle(110).extrude(280).translate((BB[0], 0, BB[1] - 140))
cyl_f     = (cq.Workplane("XY").circle(58).extrude(175)
               .rotate((0, 0, 0), (0, 1, 0), -18)
               .translate((BB[0] + 55, 0, BB[1] + 60)))
cyl_r     = (cq.Workplane("XY").circle(58).extrude(175)
               .rotate((0, 0, 0), (0, 1, 0),  18)
               .translate((BB[0] - 20, 0, BB[1] + 50)))
engine    = eng_block.union(cyl_f).union(cyl_r)

# ── Fuel tank ─────────────────────────────────────────────────────────────────
fuel_tank = (_sc(cq.Workplane("XY").rect(370, 210).extrude(155).edges(">Z"), 15)
              .translate((BB[0] + 30, 0, BB[1] + 145)))

# ── Seat: proper ellipse saddle (NOT a flat disc) ─────────────────────────────
seat = (_sf(cq.Workplane("XY").ellipse(230, 140).extrude(55).edges(">Z"), 10)
         .translate((SEAT_P[0] - 50, 0, SEAT_P[1] + 20)))

# ── Front forks: tube_xz from axle to head tube bottom ───────────────────────
FORK_Y = 52
fk_l  = tube_xz(FRONT[0], WHEEL_R, HEAD_B[0], HEAD_B[1], r=24, t=3, y=-FORK_Y)
fk_r  = tube_xz(FRONT[0], WHEEL_R, HEAD_B[0], HEAD_B[1], r=24, t=3, y=+FORK_Y)
fork  = fk_l.union(fk_r)

# ── Exhaust pipe ──────────────────────────────────────────────────────────────
exhaust = tube_xz(BB[0], BB[1] - 100, REAR[0] + 220, REAR[1] + 10, r=28, t=3, y=102)

# ── Wheels ────────────────────────────────────────────────────────────────────
rear_wheel  = make_wheel(REAR[0],  WHEEL_R, TYRE_W_R, hub_r=32)
front_wheel = make_wheel(FRONT[0], WHEEL_R, TYRE_W_F, hub_r=28)

# ── Handlebar: cylinder along Y axis (left → right) ──────────────────────────
hbar = (cq.Workplane("XZ").circle(16).extrude(700)
         .translate((HEAD_T[0] + 30, -350, HEAD_T[1] + 110)))

PARTS = {
    "frame":       frame,
    "engine":      engine,
    "fuel_tank":   fuel_tank,
    "seat":        seat,
    "fork":        fork,
    "rear_wheel":  rear_wheel,
    "front_wheel": front_wheel,
    "handlebar":   hbar,
    "exhaust":     exhaust,
}
result = frame
for _p in list(PARTS.values())[1:]:
    result = result.union(_p)
`;

// ── Porsche 911 Widebody (992 generation) ────────────────────────────────────
// Uses pre-injected _make_wheel — no ring-safety crashes possible.
// Key shape improvements vs. first version:
//   - Trapezoid body (wider rear — 911 top-view silhouette)
//   - XZ polyline hood with 10° downward slope toward bumper
//   - XZ polyline cabin with sloping roofline (steep rear window)
//   - Lofted rear deck slopes gently to bumper
//   - Larger fillets (50-80 mm) to round boxy edges
export const SPORTS_CAR_TEMPLATE = `\
# _sf, _sc, _tube_xz, _make_wheel are pre-injected by the executor

WB      = 2450   # Param: Wheelbase (mm)
WHEEL_R = 335    # Param: Wheel Radius (mm)
TW_F    = 245    # Param: Front Tyre Width (mm)
TW_R    = 305    # Param: Rear Tyre Width (mm)
TRACK_F = 1540   # Param: Front Track (mm)
TRACK_R = 1800   # Param: Rear Track Widebody (mm)
BODY_W  = 1380   # Param: Body Width (mm)

FRONT_AX = WB / 2
REAR_AX  = -WB / 2
C_FRONT  = FRONT_AX + 880    # front bumper X  = +2105
C_REAR   = REAR_AX  - 1170   # rear bumper X   = -2395

SILL_Z  = 175              # rocker/sill height
SHLDR_Z = WHEEL_R + 180   # shoulder waistline ~515 mm
ROOF_Z  = WHEEL_R + 770   # roofline peak ~1105 mm
BODY_H  = SHLDR_Z - SILL_Z   # lower body height ~340 mm
CABIN_H = ROOF_Z  - SHLDR_Z  # cabin height      ~590 mm

# Key X landmarks
A_PX = FRONT_AX - WB * 0.08   # A-pillar / base of windshield ~1030
C_PX = REAR_AX  + WB * 0.20   # C-pillar / top of rear window  ~-735

# Body widths: rear wider than front = Porsche 911 top-view silhouette
BW_REAR  = BODY_W + 60    # = 1440 mm
BW_FRONT = BODY_W - 160   # = 1220 mm

# === 4 Wheels (cy = +-TRACK/2 for left/right) ===
fl = _make_wheel(FRONT_AX, WHEEL_R, TW_F, hub_r=35, n_spokes=5, cy=-TRACK_F/2)
fr = _make_wheel(FRONT_AX, WHEEL_R, TW_F, hub_r=35, n_spokes=5, cy=+TRACK_F/2)
rl = _make_wheel(REAR_AX,  WHEEL_R, TW_R, hub_r=40, n_spokes=5, cy=-TRACK_R/2)
rr = _make_wheel(REAR_AX,  WHEEL_R, TW_R, hub_r=40, n_spokes=5, cy=+TRACK_R/2)

# === Lower body: TRAPEZOID from top view (rear wider = 911 silhouette) ===
bpts = [(C_FRONT, -BW_FRONT/2), (C_FRONT,  BW_FRONT/2),
        (C_REAR,   BW_REAR/2),  (C_REAR,  -BW_REAR/2)]
body_lower = (cq.Workplane("XY")
    .polyline(bpts + [bpts[0]]).close()
    .extrude(BODY_H)
    .translate((0, 0, SILL_Z)))
body_lower = _sf(body_lower, 45)   # round all body corners

# === Hood: XZ profile sloping DOWN toward front bumper (low nose) ===
HOOD_TOP_F = SILL_Z + BODY_H * 0.55   # hood height at bumper ~362 mm
hpts = [(A_PX, SHLDR_Z),     (C_FRONT, HOOD_TOP_F),
        (C_FRONT, SILL_Z-5), (A_PX,    SILL_Z-5)]
hood_w = BW_FRONT - 50   # = 1170 mm
hood = (_sf(
    cq.Workplane("XZ").polyline(hpts + [hpts[0]]).close().extrude(hood_w)
    .translate((0, -hood_w/2, 0)), 20))

# === Cabin: XZ profile with STEEPLY SLOPING roofline (911 rear window) ===
C_TOP = SHLDR_Z + CABIN_H * 0.22   # C-pillar roof top ~645 mm (steeply raked)
cpts = [(A_PX, ROOF_Z), (C_PX, C_TOP),
        (C_PX, SHLDR_Z), (A_PX, SHLDR_Z)]
cabin_w = BW_FRONT - 50   # = 1170 mm (matches hood width)
cabin = (_sf(
    cq.Workplane("XZ").polyline(cpts + [cpts[0]]).close().extrude(cabin_w)
    .translate((0, -cabin_w/2, 0)), 55))

# === Rear engine lid: slopes UP from bumper to cabin (rear-engine 911 tail) ===
REAR_TOP_F = SHLDR_Z - 60   # lid height at bumper ~455 mm (slightly lower)
dpts = [(REAR_AX, SHLDR_Z),    (C_REAR, REAR_TOP_F),
        (C_REAR,  SILL_Z - 5), (REAR_AX, SILL_Z - 5)]
rear_w = BW_REAR - 60   # = 1380 mm
rear_lid = (_sf(
    cq.Workplane("XZ").polyline(dpts + [dpts[0]]).close().extrude(rear_w)
    .translate((0, -rear_w/2, 0)), 18))

# === Rear fender flares (widebody haunches — the signature 911 feature) ===
FW_R = (TRACK_R - BODY_W) / 2 + TW_R // 2 + 15   # ~367 mm extra per side
rl_flare = (_sf(
    cq.Workplane("XY").rect(WB * 0.52, FW_R).extrude(WHEEL_R + 145),
    55).translate((REAR_AX + WB * 0.26, -(BODY_W / 2 + FW_R / 2 - 25), 0)))
rr_flare = rl_flare.mirror("XZ")

# === Front fender flares (narrower) ===
FW_F = (TRACK_F - BODY_W) / 2 + TW_F // 2 + 10   # ~202 mm per side
fl_flare = (_sf(
    cq.Workplane("XY").rect(WB * 0.35, FW_F).extrude(WHEEL_R + 100),
    40).translate((FRONT_AX - WB * 0.175, -(BODY_W / 2 + FW_F / 2 - 15), 0)))
fr_flare = fl_flare.mirror("XZ")

# === GT wing (blade + endplates) ===
WING_W = TRACK_R + 200
wing_blade = (cq.Workplane("XZ").rect(380, 35).extrude(WING_W)
               .translate((C_REAR + 100, -WING_W / 2, ROOF_Z + 45)))
EP_H = ROOF_Z + 45 - SHLDR_Z + 65
wing_el = (cq.Workplane("XY").rect(35, 22).extrude(EP_H)
            .translate((C_REAR + 100, -WING_W / 2 + 11, SHLDR_Z - 65)))
wing_er = wing_el.mirror("XZ")
wing = wing_blade.union(wing_el).union(wing_er)

# === Round headlights (Porsche 911 signature) ===
def headlight(cy):
    return (cq.Workplane("YZ").circle(50).extrude(28)
             .translate((C_FRONT - 35, cy, SILL_Z + BODY_H * 0.55)))
hl_l = headlight(-(BW_FRONT / 2 - 95))
hl_r = headlight( (BW_FRONT / 2 - 95))

PARTS = {
    "body":          body_lower.union(rear_lid).union(hood),
    "cabin":         cabin,
    "rear_flare_l":  rl_flare,
    "rear_flare_r":  rr_flare,
    "front_flare_l": fl_flare,
    "front_flare_r": fr_flare,
    "wing":          wing,
    "headlight_l":   hl_l,
    "headlight_r":   hl_r,
    "front_wheel_l": fl,
    "front_wheel_r": fr,
    "rear_wheel_l":  rl,
    "rear_wheel_r":  rr,
}
result = PARTS["body"]
for _p in list(PARTS.values())[1:]:
    result = result.union(_p)
`;

/** Match prompt → template. Returns null if no template matches. */
export function detectCadTemplate(
  prompt: string,
): { code: string; description: string } | null {
  const p = prompt.toLowerCase();

  // ── Motorcycle ──────────────────────────────────────────────────────────────
  const isMoto =
    /\b(motorcycle|motorbike|moto\s*bike|naked\s*bike|sport\s*bike)\b/.test(p);
  const isMotoExcluded =
    /\b(bicycle|push\s*bike|e[\s-]?bike|ebike|pedal|scooter|bmx)\b/.test(p);

  if (isMoto && !isMotoExcluded) {
    return {
      code: MOTORCYCLE_TEMPLATE,
      description:
        "Naked sport motorcycle (650cc) — WHEELBASE=1380 mm, WHEEL_R=295 mm, " +
        "V-twin engine, tube-frame chassis, 6-spoke wheels. " +
        "Edit parameters in the Code tab to customize.",
    };
  }

  // ── Sports car / supercar ───────────────────────────────────────────────────
  const isCarBrand =
    /\b(porsche|ferrari|lamborghini|bugatti|mclaren|koenigsegg|pagani|rimac|aston\s*martin|dodge\s*viper|corvette|camaro|mustang|supra|nsx|rx[\s-]?7)\b/.test(
      p,
    );
  const isCarType =
    /\b(sports?\s*car|supercar|hypercar|muscle\s*car|race\s*car|racing\s*car|coupe|coup[eé]|roadster|gt\s*car|911)\b/.test(
      p,
    );
  const isGenericCar =
    /\b(car|automobile|sedan|hatchback)\b/.test(p) &&
    !/\b(cable\s*car|tram|golf\s*cart|bumper\s*car|railway|train|toy\s*car)\b/.test(
      p,
    );
  const isCarExcluded =
    /\b(truck|lorry|bus|van|suv|pickup|motorcycle|motorbike|bicycle|bike)\b/.test(
      p,
    );

  if ((isCarBrand || isCarType || isGenericCar) && !isCarExcluded) {
    return {
      code: SPORTS_CAR_TEMPLATE,
      description:
        "Porsche 911 widebody (992 gen) — WB=2450 mm, WHEEL_R=335 mm, " +
        "rear-engine layout, widebody fender flares, GT wing, round headlights. " +
        "Edit parameters in the Code tab to customize.",
    };
  }

  return null;
}
