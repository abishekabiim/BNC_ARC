/**
 * Handcrafted open-end wrench DSL — handle + round head with a cut jaw slot.
 * The jaw slot is taller than the head so the cut passes fully through.
 * Single steel part. Dimensions: handle 150 mm, head ⌀56 mm, jaw 34 mm wide.
 */
export function generateWrenchDsl(): string {
  return `\
handle = box(150, 24, 10)
handle = fillet(handle, 4)
head = cylinder(12, 28)
head = translate(head, 86, 0, 0)
body = union(handle, head)
jaw = box(34, 16, 16)
jaw = translate(jaw, 104, 0, 0)
body = subtract(body, jaw)
color(body, "#9aa0aa")`;
}

/** Returns true when the prompt is asking for a wrench / spanner. */
export function isWrench(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(wrench|spanner|open[- ]?end wrench)\b/.test(t);
}
