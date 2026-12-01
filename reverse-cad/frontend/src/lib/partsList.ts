import * as THREE from "three";
import type { BomRow } from "../cad/export/drawingTypePages";

/**
 * The parts list of an assembly on screen: one row per part name, how many of it there are, and the size
 * of one (its own box, wherever it sits). Identical parts carry the same name — that is how they are
 * counted (the engines are told so: lib/modelType.ts).
 */
export function partsList(group: THREE.Object3D | null | undefined): BomRow[] {
  if (!group) return [];
  const rows = new Map<string, BomRow>();
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || typeof o.userData.partIndex !== "number") return;
    const name = String(o.userData.partName ?? "").trim() || `Part ${(o.userData.partIndex as number) + 1}`;
    o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox;
    const size = b && !b.isEmpty()
      ? { w: (b.max.x - b.min.x) * Math.abs(o.scale.x), d: (b.max.y - b.min.y) * Math.abs(o.scale.y), h: (b.max.z - b.min.z) * Math.abs(o.scale.z) }
      : null;
    const row = rows.get(name);
    if (row) row.qty++;
    else rows.set(name, { name, qty: 1, size, colour: typeof o.userData.partHex === "string" ? o.userData.partHex : undefined });
  });
  return [...rows.values()];
}
