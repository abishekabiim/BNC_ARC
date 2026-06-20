/**
 * Handcrafted laptop DSL.
 *
 * Why this exists: the LLM models a laptop as a base + flat black rectangle for
 * the keyboard — no individual keys. This deterministic generator always emits
 * a correctly-proportioned 15" laptop WITH a real keyboard key grid.
 *
 * Grounded in real laptop dimensions (15.6" class):
 *  - Base ~356 × 245 mm, ~22 mm thick.
 *  - Keys ~15 × 15 mm at ~18 mm pitch (full-size laptop key pitch is 18–19 mm).
 *  - Key grid built with nested linearPattern (14 columns × 4 rows).
 *  - Trackpad in front of the keyboard, two hinge cylinders at the back.
 *  - Lid panel (grey bezel + black screen) standing open ~100°, leaning back.
 *  - HOLLOW base case populated with representative internals (researched real
 *    layout): battery front, motherboard rear, two cooling fans + heat pipe at
 *    the rear edge, RAM sticks and SSD beside the board, speakers at the front
 *    corners. The hollow shell + X-ray toggle lets the user see inside.
 *
 * Every part is color()-ed so it is individually selectable; the keys and each
 * internal component are their own parts so the user can isolate them.
 *
 * Coordinates: millimetres, Z up. +Y is the front (user) side, -Y is the hinge.
 */
export function generateLaptopDsl(): string {
  return `\
caseOuter = box(356, 245, 22)
caseInner = box(338, 227, 14)
caseInner = translate(caseInner, 0, 0, 4)
base = subtract(caseOuter, caseInner)
base = fillet(base, 5)
base = color(base, "#8a909a")
key = box(15, 15, 4)
key = fillet(key, 1)
key = translate(key, -117, -48, 22)
keyRow = linearPattern(key, 14, 18, 0, 0)
keys = linearPattern(keyRow, 4, 0, 18, 0)
keys = color(keys, "#161616")
trackpad = box(110, 70, 2)
trackpad = fillet(trackpad, 2)
trackpad = translate(trackpad, 0, 75, 22)
trackpad = color(trackpad, "#5f6671")
hingeL = cylinder(24, 7)
hingeL = rotateY(hingeL, 90)
hingeL = translate(hingeL, -150, -118, 22)
hingeR = cylinder(24, 7)
hingeR = rotateY(hingeR, 90)
hingeR = translate(hingeR, 150, -118, 22)
hinge = union(hingeL, hingeR)
hinge = color(hinge, "#2a2e34")
lidBezel = box(356, 230, 10)
lidBezel = translate(lidBezel, 0, 115, 0)
lidBezel = rotateX(lidBezel, 100)
lidBezel = translate(lidBezel, 0, -118, 22)
lidBezel = color(lidBezel, "#7a8390")
lidScreen = box(326, 200, 14)
lidScreen = translate(lidScreen, 0, 115, 0)
lidScreen = rotateX(lidScreen, 100)
lidScreen = translate(lidScreen, 0, -118, 22)
lidScreen = color(lidScreen, "#0a0a0a")
motherboard = box(300, 55, 4)
motherboard = translate(motherboard, 0, -75, 4)
motherboard = color(motherboard, "#1b5e3a")
battery = box(250, 75, 9)
battery = translate(battery, 0, 58, 4)
battery = color(battery, "#23272e")
fanL = cylinder(9, 24)
fanL = translate(fanL, -115, -80, 4)
fanR = cylinder(9, 24)
fanR = translate(fanR, 115, -80, 4)
fans = union(fanL, fanR)
fans = color(fans, "#3a3a3a")
heatpipe = box(190, 8, 4)
heatpipe = translate(heatpipe, 0, -78, 9)
heatpipe = color(heatpipe, "#b06a3a")
ramA = box(58, 28, 4)
ramA = translate(ramA, 60, -60, 8)
ramB = box(58, 28, 4)
ramB = translate(ramB, 60, -90, 8)
ram = union(ramA, ramB)
ram = color(ram, "#14502f")
ssd = box(80, 24, 4)
ssd = translate(ssd, -80, -65, 8)
ssd = color(ssd, "#2a2e34")
spkL = box(48, 30, 9)
spkL = translate(spkL, -142, 80, 4)
spkR = box(48, 30, 9)
spkR = translate(spkR, 142, 80, 4)
speakers = union(spkL, spkR)
speakers = color(speakers, "#2a2a2a")
a1 = union(base, keys)
a2 = union(a1, trackpad)
a3 = union(a2, hinge)
a4 = union(a3, lidBezel)
a5 = union(a4, lidScreen)
a6 = union(a5, union(motherboard, battery))
a7 = union(a6, union(fans, heatpipe))
a8 = union(a7, union(ram, ssd))
union(a8, speakers)`;
}

/**
 * Returns true when the prompt is asking for a laptop / notebook computer.
 * Deliberately broad — the deterministic model (with keys) is a strict
 * improvement over the LLM's flat-keyboard attempt.
 */
export function isLaptop(text: string): boolean {
  const t = text.toLowerCase();
  if (/\b(laptop|macbook|ultrabook|chromebook|notebook computer|laptop computer)\b/.test(t)) return true;
  // "notebook" alone often means a paper notebook — require a computer context.
  return /\bnotebook\b/.test(t) && /\b(computer|pc|windows|intel|amd|screen|keyboard)\b/.test(t);
}
