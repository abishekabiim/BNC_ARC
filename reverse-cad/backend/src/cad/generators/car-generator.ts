/**
 * Handcrafted car DSL — ONE extruded side-profile body (NOT stacked boxes) +
 * 4 wheels, with wheel arches cut from the body.
 *
 * The LLM tends to stack a cabin box on a chassis box (the "LEGO" look). This
 * draws the real side silhouette (low nose → hood → raked windshield → roof →
 * rear slope → trunk) as ONE closed xz profile, extrudes it across the car
 * width, fillets it smooth, subtracts wheel arches, and adds 4 wheels.
 *
 * Dimensions (mm): length ~3900, width 1820, roof ~1120, wheel ⌀720.
 * Profile is all straight segments so the wire is guaranteed closed.
 */
export function generateCarDsl(): string {
  return `\
sk = sketch("xz")
sk.line(0, 180, 0, 430)
sk.line(0, 430, 900, 560)
sk.line(900, 560, 1550, 560)
sk.line(1550, 560, 2100, 1080)
sk.line(2100, 1080, 2950, 1120)
sk.line(2950, 1120, 3450, 720)
sk.line(3450, 720, 3900, 620)
sk.line(3900, 620, 3900, 180)
sk.line(3900, 180, 0, 180)
bodyRaw = extrude(sk, 1820)
bodyRaw = translate(bodyRaw, 0, -910, 0)
bodyRaw = fillet(bodyRaw, 40)
archF = cylinder(2200, 470)
archF = rotateX(archF, 90)
archF = translate(archF, 820, 1100, 360)
bodyRaw = subtract(bodyRaw, archF)
archR = cylinder(2200, 470)
archR = rotateX(archR, 90)
archR = translate(archR, 3080, 1100, 360)
bodyRaw = subtract(bodyRaw, archR)
body = color(bodyRaw, "#b23b3b")
glass = box(820, 1660, 360)
glass = translate(glass, 2280, 0, 900)
glass = color(glass, "#1a1f26")
wheelRaw = cylinder(320, 360)
wheelRaw = rotateX(wheelRaw, 90)
wheelFR = translate(wheelRaw, 820, -600, 360)
wheelFL = translate(wheelRaw, 820, 920, 360)
wheelRR = translate(wheelRaw, 3080, -600, 360)
wheelRL = translate(wheelRaw, 3080, 920, 360)
wheels = union(union(wheelFR, wheelFL), union(wheelRR, wheelRL))
wheels = color(wheels, "#15151a")
a1 = union(body, glass)
union(a1, wheels)`;
}

/** Returns true when the prompt is asking for a car / sedan (not a specific named vehicle). */
export function isCar(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(car|sedan|sports car|automobile|hatchback|coupe)\b/.test(t);
}
