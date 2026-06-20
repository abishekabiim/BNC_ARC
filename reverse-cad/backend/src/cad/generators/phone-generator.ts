/**
 * Handcrafted smartphone DSL — with internal components.
 *
 * The LLM models a phone as a plain slab. This produces a rounded body, a front
 * screen, a rear triple-camera bump, and REPRESENTATIVE internals (battery,
 * mainboard, chips) inside so the X-ray toggle reveals a populated device.
 *
 * Dimensions: ~74 × 152 × 9 mm (a typical 6.1" phone). Z up, screen on +Z.
 * Every part is color()-ed and individually selectable.
 */
export function generatePhoneDsl(): string {
  return `\
body = box(74, 152, 9)
body = fillet(body, 10)
body = color(body, "#23272e")
phoneScreen = box(66, 140, 2)
phoneScreen = translate(phoneScreen, 0, 4, 8)
phoneScreen = color(phoneScreen, "#0a0a0a")
camPlate = box(28, 36, 3)
camPlate = fillet(camPlate, 5)
camPlate = translate(camPlate, -18, 52, -2)
camPlate = color(camPlate, "#15171b")
lensA = cylinder(3, 5)
lensA = translate(lensA, -24, 60, -3)
lensB = cylinder(3, 5)
lensB = translate(lensB, -24, 48, -3)
lensC = cylinder(3, 5)
lensC = translate(lensC, -12, 60, -3)
lenses = union(union(lensA, lensB), lensC)
lenses = color(lenses, "#0a0a0a")
battery = box(60, 84, 4)
battery = translate(battery, 0, -18, 2)
battery = color(battery, "#2a2e34")
mainboard = box(60, 38, 3)
mainboard = translate(mainboard, 0, 52, 2)
mainboard = color(mainboard, "#1b5e3a")
chipA = box(16, 16, 3)
chipA = translate(chipA, 14, 52, 5)
chipB = box(12, 12, 2)
chipB = translate(chipB, -16, 56, 5)
chips = union(chipA, chipB)
chips = color(chips, "#0a0a0a")
a1 = union(body, phoneScreen)
a2 = union(a1, union(camPlate, lenses))
a3 = union(a2, union(battery, mainboard))
union(a3, chips)`;
}

/** Returns true when the prompt is asking for a smartphone / mobile phone. */
export function isPhone(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(smartphone|smart phone|mobile phone|cell ?phone|iphone|android phone)\b/.test(t)
    || /\bphone\b/.test(t);
}
