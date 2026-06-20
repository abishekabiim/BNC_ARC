/**
 * Handcrafted table DSL — filleted top + 4 legs at the corners.
 *
 * Legs are placed explicitly (NOT circularPattern, which pinwheels a
 * non-square corner set). Z up. Dimensions: 1500 × 800 mm top at 740 mm.
 */
export function generateTableDsl(): string {
  return `\
tabletop = box(1500, 800, 40)
tabletop = translate(tabletop, 0, 0, 740)
tabletop = fillet(tabletop, 8)
tabletop = color(tabletop, "#6b5544")
legRaw = cylinder(755, 30)
legFL = translate(legRaw, 690, 340, 0)
legFR = translate(legRaw, 690, -340, 0)
legRL = translate(legRaw, -690, 340, 0)
legRR = translate(legRaw, -690, -340, 0)
legs = union(union(legFL, legFR), union(legRL, legRR))
legs = color(legs, "#3a2e22")
union(tabletop, legs)`;
}

/** Returns true when the prompt is asking for a table / desk. */
export function isTable(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(table|desk|dining table|coffee table|work ?bench|workbench)\b/.test(t);
}
