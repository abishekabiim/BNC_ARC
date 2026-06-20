/**
 * Handcrafted quadcopter (camera/cinewhoop-style) drone DSL.
 *
 * Why this exists: the LLM consistently mismodels drones — most fatally it
 * draws propellers as huge solid discs (cylinder(2, 110) ⌀220mm pancakes) that
 * dwarf the body, and leaves the shell hollow. This deterministic generator
 * produces a correctly-proportioned quadcopter every time.
 *
 * Design is grounded in real FPV/cinewhoop frame conventions:
 *  - Frame size is named by prop diameter; here a ~3" (76mm) prop class.
 *  - X-frame: two crossed arm bars, motors at the four diagonal tips.
 *  - Wheelbase (motor-to-motor diagonal) ~270mm; body ~⅓ of total span.
 *  - Ducted guards = RINGS around each prop (not solid discs).
 *  - Props = thin 2-blade bars (not discs), well inside the guards.
 *  - Hollow body case + internal PCB and battery (visible via X-ray).
 *  - Front camera/gimbal, four short landing legs.
 *
 * Every structural part is color()-ed so it is individually selectable, and
 * the two internal parts (battery, PCB) sit inside the hollow shell so the
 * X-ray toggle reveals them.
 *
 * Coordinates: millimetres, Z up. Motors sit at (±95, ±95). circularPattern(_, 4)
 * rotates a part at (95, 95) to all four diagonal corners.
 */
export function generateDroneDsl(): string {
  return `\
armRaw = box(270, 18, 10)
armRaw = translate(armRaw, 0, 0, 16)
armA = rotateZ(armRaw, 45)
armB = rotateZ(armRaw, -45)
arms = union(armA, armB)
arms = color(arms, "#3a3f47")
caseOuter = box(118, 64, 34)
caseOuter = translate(caseOuter, 0, 0, 11)
caseInner = box(104, 50, 24)
caseInner = translate(caseInner, 0, 0, 16)
body = subtract(caseOuter, caseInner)
body = fillet(body, 4)
body = color(body, "#cdd1d7")
battery = box(72, 38, 15)
battery = translate(battery, 0, 0, 17)
battery = color(battery, "#1a1a1a")
pcb = box(96, 44, 3)
pcb = translate(pcb, 0, 0, 34)
pcb = color(pcb, "#1b5e3a")
motorOne = cylinder(16, 9)
motorOne = translate(motorOne, 95, 95, 21)
motors = circularPattern(motorOne, 4)
motors = color(motors, "#2a2a2a")
guardRaw = subtract(cylinder(22, 65), cylinder(24, 60))
guardOne = translate(guardRaw, 95, 95, 30)
guards = circularPattern(guardOne, 4)
guards = color(guards, "#c4c8ce")
bladeRaw = box(74, 9, 3)
bladeRaw = rotateZ(bladeRaw, 25)
propOne = translate(bladeRaw, 95, 95, 39)
propsBlades = circularPattern(propOne, 4)
hubRaw = cylinder(5, 7)
hubOne = translate(hubRaw, 95, 95, 37)
hubs = circularPattern(hubOne, 4)
props = union(propsBlades, hubs)
props = color(props, "#1a1a1a")
legRaw = cylinder(26, 5)
legOne = translate(legRaw, 70, 70, -13)
legs = circularPattern(legOne, 4)
legs = color(legs, "#222222")
camMount = box(22, 34, 22)
camMount = translate(camMount, 62, 0, 28)
camMount = fillet(camMount, 4)
camLens = cylinder(16, 11)
camLens = rotateY(camLens, 90)
camLens = translate(camLens, 80, 0, 28)
camera = union(camMount, camLens)
camera = color(camera, "#151515")
a1 = union(arms, body)
a2 = union(a1, union(battery, pcb))
a3 = union(a2, union(motors, guards))
a4 = union(a3, union(props, legs))
union(a4, camera)`;
}

/**
 * Returns true when the prompt is asking for a multirotor drone.
 * Matches the common synonyms users type; deliberately broad because the
 * deterministic model is a strict improvement over the LLM's drone attempts.
 */
export function isDrone(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(drone|drones|quadcopter|quad ?copter|quad-?copter|quadrotor|multirotor|cinewhoop|fpv|uav)\b/.test(t);
}
