---
name: tricopter-drone
description: Reproduce a Y-layout tricopter drone (glass-fibre centre plates, three square aluminium arms, servo-tilted tail motor, 10x4.7 props, KK2-style flight controller, 3S 2200 mAh LiPo, landing legs) in the BNC ARC web app.
---

# Tricopter drone

Parts: 54 bodies, one `assembly()` (identical parts share a name, so the parts list counts them).

Push `cad/tricopter-drone.dsl` to `POST /api/preview`, then `POST /api/preview/target` with `target.json`.
It is an ASSEMBLY (Type ▸ Assembly). The first request (#164) came in with Type ▸ Part design left set;
a drone is plainly many parts, so it was built as an assembly and the reply said so.

## Frame and real-world numbers (research, 2026-11-26)

Frame: origin = centre of the centre plates, +X = nose, Z up, ground z = 0.

| Item | Value | Source |
|---|---|---|
| Layout | Y: front arms ±60° from the nose (120° apart), rear arm straight back | standard RCExplorer-style Y layout (assumed 120°) |
| Front arm, centre to motor axle | 420 mm | HobbyKing X900 tricopter frame |
| Rear arm, centre to motor axle | 450 mm | HobbyKing X900 tricopter frame |
| Arm tube | 12 x 12 mm square aluminium, 1 mm wall (assumed; V2.5 used 10 x 10 pine) | assumed |
| Centre plates | 2 x 1.6 mm glass-fibre, rounded triangle (corner circumradius 115, R15), arms clamped between them with 2 x M3 x 20 bolts + nyloc nuts per arm (u = 35 / 80) | 1.5 mm G10 per FliteTest V2.5 shopping list; shape assumed |
| Props | 10 x 4.7 two-blade, twist from pitch: 37° at r25 → 8.6° at the tip | FliteTest / RCExplorer V2.5 (GWS 10x4.7) |
| Motors | 750 KV outrunner class (DT750): Ø35 bell, Ø28 base, Ø4 shaft 18 above the bell | V2.5 (DT750); body sizes typical |
| Tail yaw | mini metal-gear servo (BMS-385 class) under the rear arm, shaft parallel to the arm; horn + pushrod + lever = parallelogram, so the tilt mount turns with the horn | V2.5 / Zbotic (9–16 g metal-gear servo) |
| Tail pivot | Ø4 carbon rod along the arm through the fixed yaw bracket, the tilt-mount sleeve and a rear hinge block | V2.5 (4 mm carbon rod) |
| Flight controller | KK2-style 50.5 x 50.5 board with LCD, on 4 x M3 x 6 nylon standoffs (45 mm holes) | V2.5 (KK board) |
| Battery | 3S 2200 mAh LiPo 105 x 34 x 24, under the bottom plate, Velcro strap through two plate slots | V2.5 (Turnigy 2200 3S) |
| ESCs | 18 A, 45 x 24 x 8 shrink-wrapped, on each arm at u 120–165 | V2.5 (Plush 18A) |
| Landing gear | 3 legs (saddle clamped round each arm at u = 150) with rubber feet; arm underside 95 above ground | assumed |

Overall (props in their rest pose): see `target.json`.

## Parameters
Front / rear arm length, front arm angle, arm height above ground, tail tilt (the yaw servo: the tilt mount,
rear motor, prop and nut turn about the pivot, the horn about the servo shaft, the pushrod translates), and the
minimum edge radius 0.5.

## Rules this model follows
- No sharp edges: every made part ends with `fillet(part, RMIN, "break")` (hardware at 0.3).
- Front props orange (CCW left, CW right = mirror), rear prop black CCW — the usual front-orientation cue.
- Props are named "Propeller rotor …" so the Animate button spins them.

## Revision history
- 2026-11-26 r1 — request #164 "create a tricopter drone", no folder hit. Researched (HobbyKing X900 arm lengths,
  FliteTest/RCExplorer Tricopter V2.5 build components), built as a 54-body assembly, kernel-checked (build-cli
  --measure --min-radius=0.5: 54 ok, 0 floating, 853.9 x 951.4 x 172.5), pushed once.
  Sharp-edge gate: every made part passes; the 3 propellers (bought-in mouldings) keep the creases of their
  6-point polygon blade sections — fillet "break" cannot round them (tried: minutes per prop and no change) and
  a closed-spline section lofts inside-out. Bore cut before the hub break so the hub itself is round.
  Tail lessons: keep a lever 1 mm inside the sleeve end (flush faces left unroundable edges); keep pushrod holes
  ≥ 1 mm from a face; don't pre-break a servo body before joining its ears.
