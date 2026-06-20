/**
 * Handcrafted bottle DSL — revolved smooth profile + cap.
 *
 * The LLM tends to stack cylinders. This revolves ONE closed xz half-section
 * (base → straight body wall → shoulder taper → narrower neck) so the silhouette
 * is smooth, then adds a screw cap. Profile is all straight segments so the wire
 * is guaranteed closed (every segment end meets the next; last returns to start).
 *
 * Dimensions: body ⌀72 mm, total height ~235 mm, neck ⌀28 mm.
 */
export function generateBottleDsl(): string {
  return `\
sk = sketch("xz")
sk.line(0, 0, 36, 0)
sk.line(36, 0, 36, 140)
sk.line(36, 140, 18, 180)
sk.line(18, 180, 14, 210)
sk.line(14, 210, 14, 235)
sk.line(14, 235, 0, 235)
sk.line(0, 235, 0, 0)
bottleBody = revolve(sk)
bottleBody = color(bottleBody, "#3a6ea5")
cap = cylinder(24, 16)
cap = translate(cap, 0, 0, 226)
cap = color(cap, "#1a1a1a")
union(bottleBody, cap)`;
}

/** Returns true when the prompt is asking for a bottle / flask. */
export function isBottle(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(bottle|water bottle|flask|jar)\b/.test(t);
}
