/**
 * Handcrafted chair DSL — filleted seat + backrest + 4 legs.
 *
 * The LLM tends to make a bare-box chair. This gives a softened cushion seat,
 * a backrest rising from the seat rear, and four cylindrical legs that overlap
 * the seat for a clean union. Z up, +Y is the front (seat) / -Y the back.
 *
 * Dimensions: seat 440 × 440 mm at 440 mm height; backrest to ~920 mm.
 */
export function generateChairDsl(): string {
  return `\
seat = box(440, 440, 45)
seat = translate(seat, 0, 0, 440)
seat = fillet(seat, 12)
seat = color(seat, "#3a4150")
backrest = box(420, 42, 470)
backrest = translate(backrest, 0, -200, 455)
backrest = fillet(backrest, 14)
backrest = color(backrest, "#3a4150")
legRaw = cylinder(452, 20)
legFL = translate(legRaw, 185, 185, 0)
legFR = translate(legRaw, 185, -185, 0)
legRL = translate(legRaw, -185, 185, 0)
legRR = translate(legRaw, -185, -185, 0)
legs = union(union(legFL, legFR), union(legRL, legRR))
legs = color(legs, "#1a1d22")
a1 = union(seat, backrest)
union(a1, legs)`;
}

/** Returns true when the prompt is asking for a chair. */
export function isChair(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(chair|armchair|office chair|dining chair|stool)\b/.test(t);
}
