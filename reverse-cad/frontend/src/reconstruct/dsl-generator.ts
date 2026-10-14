/**
 * Converts a Feature[] into editable DSL source code.
 *
 * Output uses the bare-assignment format that the BNC ARC executor accepts:
 *   base = box(200, 100, 50)
 *   base = translate(base, 0, 0, 0)
 *   hole1 = cylinder(50, 10)
 *   hole1 = translate(hole1, 30, 20, 0)
 *   r1 = subtract(base, hole1)
 *   boss1 = cylinder(15, 8)
 *   boss1 = translate(boss1, 60, 40, 50)
 *   union(r1, boss1)
 *
 * Coordinate conventions (match ops.ts):
 *   box(w, d, h)         → centred at X=0, Y=0; base at Z=0
 *   cylinder(h, r)       → axis at X=0, Y=0; base at Z=0
 *   translate(s, x, y, z) → move by (x, y, z)
 */
import type { Feature, BoxFeature, CylinderFeature, HoleFeature } from "./types";

function fmt(n: number): string {
  // Drop trailing zeros, keep up to 2 decimal places
  return parseFloat(n.toFixed(2)).toString();
}

function needsTranslate(feature: BoxFeature | CylinderFeature | HoleFeature): boolean {
  // box is centred X/Y → translate needed unless cx=0, cy=0, z0=0
  if (feature.kind === "box") {
    return feature.cx !== 0 || feature.cy !== 0 || feature.z0 !== 0;
  }
  // cylinder/hole: axis at origin → translate needed unless cx=0, cy=0, z0=0
  return feature.cx !== 0 || feature.cy !== 0 || feature.z0 !== 0;
}

export function generateDsl(features: Feature[]): string {
  const lines: string[] = [
    "// Reconstructed from STEP — edit dimensions and regenerate",
  ];

  const box = features.find((f): f is BoxFeature => f.kind === "box");
  if (!box) {
    return "// ERROR: no base box found in feature list";
  }

  const holes     = features.filter((f): f is HoleFeature     => f.kind === "hole");
  const cylinders = features.filter((f): f is CylinderFeature => f.kind === "cylinder");

  // ── Base box ──────────────────────────────────────────────────────────────
  lines.push("");
  lines.push(`// Base solid  ${fmt(box.width)} × ${fmt(box.depth)} × ${fmt(box.height)} mm`);
  lines.push(`base = box(${fmt(box.width)}, ${fmt(box.depth)}, ${fmt(box.height)})`);
  if (needsTranslate(box)) {
    // box() centres at X/Y=0; to shift cx/cy: translate by cx, cy
    lines.push(`base = translate(base, ${fmt(box.cx)}, ${fmt(box.cy)}, ${fmt(box.z0)})`);
  }

  // ── Holes (subtractions) ──────────────────────────────────────────────────
  let currentResult = "base";

  holes.forEach((hole, i) => {
    const varName   = `hole${i + 1}`;
    const resultVar = `r${i + 1}`;

    lines.push("");
    lines.push(
      `// Hole ${i + 1}  ⌀${fmt(hole.radius * 2)} mm  depth ${fmt(hole.depth)} mm` +
        (hole.throughHole ? "  (through)" : "  (blind)"),
    );
    lines.push(`${varName} = cylinder(${fmt(hole.depth)}, ${fmt(hole.radius)})`);
    if (needsTranslate(hole)) {
      lines.push(`${varName} = translate(${varName}, ${fmt(hole.cx)}, ${fmt(hole.cy)}, ${fmt(hole.z0)})`);
    }
    lines.push(`${resultVar} = subtract(${currentResult}, ${varName})`);
    currentResult = resultVar;
  });

  // ── Boss cylinders (additions) ────────────────────────────────────────────
  cylinders.forEach((cyl, i) => {
    const varName   = `boss${i + 1}`;
    const resultVar = `u${i + 1}`;

    lines.push("");
    lines.push(`// Boss ${i + 1}  ⌀${fmt(cyl.radius * 2)} mm  h ${fmt(cyl.height)} mm`);
    lines.push(`${varName} = cylinder(${fmt(cyl.height)}, ${fmt(cyl.radius)})`);
    if (needsTranslate(cyl)) {
      lines.push(`${varName} = translate(${varName}, ${fmt(cyl.cx)}, ${fmt(cyl.cy)}, ${fmt(cyl.z0)})`);
    }
    lines.push(`${resultVar} = union(${currentResult}, ${varName})`);
    currentResult = resultVar;
  });

  // ── Final expression ──────────────────────────────────────────────────────
  lines.push("");
  lines.push(currentResult);

  return lines.join("\n");
}
