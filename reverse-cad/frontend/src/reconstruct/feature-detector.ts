/**
 * Groups classified faces into high-level features:
 *   BoxFeature     — the overall bounding solid
 *   CylinderFeature — convex (boss) cylindrical protrusion
 *   HoleFeature    — concave (void) cylindrical bore
 *
 * Strategy:
 *   1. The base shape is always reconstructed from the overall bounding box.
 *   2. Every Z-aligned cylindrical face is a hole (REVERSED) or boss (FORWARD).
 *   3. Non-Z-aligned cylinders and non-prismatic surfaces generate warnings.
 *   4. Fillets (cylinders with height ≈ radius) are ignored with a warning.
 */
import type { BoundBox, ClassifiedFace, Feature, HoleFeature, CylinderFeature, BoxFeature } from "./types";

// mm tolerance for deduplication
const EPS = 0.5;

function approxEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < EPS;
}

/** Round to nearest 0.5mm — softens floating-point noise from OCCT. */
function snap(v: number): number {
  return Math.round(v * 2) / 2;
}

export function detectFeatures(
  faces: ClassifiedFace[],
  bbox: BoundBox,
): { features: Feature[]; warnings: string[] } {
  const features: Feature[] = [];
  const warnings: string[] = [];

  // ── 1. Base box ─────────────────────────────────────────────────────────────
  const baseBox: BoxFeature = {
    kind:   "box",
    width:  snap(bbox.width),
    depth:  snap(bbox.depth),
    height: snap(bbox.height),
    cx:     snap(bbox.cx),
    cy:     snap(bbox.cy),
    z0:     snap(bbox.zMin),
  };
  features.push(baseBox);

  // ── 2. Cylindrical faces ────────────────────────────────────────────────────
  const cylFaces = faces.filter(f => f.surfaceClass === "cylinder");
  const skippedForFillet: number[] = [];

  for (const face of cylFaces) {
    const r = face.cylRadius!;
    const h = face.cylHeight!;

    // Skip fillet-like cylinders: very small radius and h ≈ r (arc edge, not a feature)
    if (r < 3 && approxEqual(r, h)) {
      skippedForFillet.push(face.faceIndex);
      continue;
    }

    if (!face.cylIsZAligned) {
      // Non-vertical cylinders (handles, angled bores) — report warning
      warnings.push(
        `Face ${face.faceIndex}: non-Z-aligned cylinder (axis=${JSON.stringify(face.cylAxis)}) — skipped`,
      );
      continue;
    }

    const cx = snap(face.cylOrigin!.x);
    const cy = snap(face.cylOrigin!.y);
    const z0 = snap(face.cylOrigin!.z);
    const radius = snap(r);
    const height = snap(h);

    if (face.cylIsHole) {
      // Hole: subtract a cylinder that goes all the way through the bounding box
      const throughHole = approxEqual(z0, baseBox.z0) || z0 < baseBox.z0 + EPS;
      const depth = throughHole
        ? snap(bbox.height)
        : snap(baseBox.z0 + baseBox.height - z0);

      // Deduplicate: skip if we already have a hole at the same location
      const alreadyExists = features.some(
        f =>
          f.kind === "hole" &&
          approxEqual((f as HoleFeature).cx, cx) &&
          approxEqual((f as HoleFeature).cy, cy) &&
          approxEqual((f as HoleFeature).radius, radius),
      );
      if (!alreadyExists) {
        features.push({
          kind: "hole",
          radius,
          depth,
          cx,
          cy,
          z0: throughHole ? snap(baseBox.z0) : z0,
          throughHole,
        });
      }
    } else {
      // Boss/shaft cylinder: union'd onto base
      const alreadyExists = features.some(
        f =>
          f.kind === "cylinder" &&
          approxEqual((f as CylinderFeature).cx, cx) &&
          approxEqual((f as CylinderFeature).cy, cy) &&
          approxEqual((f as CylinderFeature).radius, radius),
      );
      if (!alreadyExists) {
        features.push({ kind: "cylinder", radius, height, cx, cy, z0 });
      }
    }
  }

  if (skippedForFillet.length > 0) {
    warnings.push(
      `${skippedForFillet.length} small-radius cylinder face(s) skipped (likely fillets): indices [${skippedForFillet.join(", ")}]`,
    );
  }

  // ── 3. Other surface types ───────────────────────────────────────────────────
  const otherCount = faces.filter(
    f => f.surfaceClass !== "plane" && f.surfaceClass !== "cylinder",
  ).length;
  if (otherCount > 0) {
    warnings.push(`${otherCount} non-prismatic face(s) (cone/sphere/spline) present — not reconstructed`);
  }

  return { features, warnings };
}
