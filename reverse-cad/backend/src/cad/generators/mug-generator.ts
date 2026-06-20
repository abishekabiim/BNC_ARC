/**
 * Handcrafted coffee mug DSL — hollow cylindrical body + ring handle.
 * Dimensions: outer ⌀96 mm, height 95 mm, 7 mm wall, handle ring ⌀56 mm.
 */
export function generateMugDsl(): string {
  return `\
outer = cylinder(95, 48)
inner = cylinder(88, 41)
inner = translate(inner, 0, 0, 7)
body = subtract(outer, inner)
body = fillet(body, 4)
body = color(body, "#dfe2e6")
ringO = cylinder(14, 28)
ringI = cylinder(20, 18)
ring = subtract(ringO, ringI)
ring = rotateX(ring, 90)
handle = translate(ring, 52, 0, 52)
handle = color(handle, "#dfe2e6")
union(body, handle)`;
}

/** Returns true when the prompt is asking for a mug / cup. */
export function isMug(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(coffee mug|mug|tea cup|teacup|coffee cup)\b/.test(t);
}
