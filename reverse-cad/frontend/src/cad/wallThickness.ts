/**
 * Wall-thickness heatmap.
 *
 * Computes a per-vertex wall thickness on a Three.js mesh by casting a ray from
 * each surface vertex inward (along −normal) and measuring the distance to the
 * opposite wall (classic "ray-stabbing" thickness). Uses the three-mesh-bvh
 * boundsTree already built for picking, so it's fast even on dense meshes.
 *
 * The result drives a vertex-colour heatmap that highlights wall-thickness
 * INCONSISTENCY: green where the wall matches the part's nominal (median),
 * blue where it is thinner, red where it is thicker.
 */

import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { buildBVH } from "./topology/bvh-picker";

/** A moulding plastic and the wall thickness it is usually moulded at (mm). */
export interface WallMaterial { name: string; minWall: number; maxWall: number }

/** The plastics the heat map's nominal wall is held against. */
export const MATERIALS: Record<string, WallMaterial> = {
  ABS:  { name: "ABS",  minWall: 1.2, maxWall: 4.0 },
  PP:   { name: "PP",   minWall: 0.8, maxWall: 3.5 },
  PC:   { name: "PC",   minWall: 1.0, maxWall: 3.8 },
  PA66: { name: "PA66", minWall: 0.8, maxWall: 3.0 },
  POM:  { name: "POM",  minWall: 0.8, maxWall: 3.0 },
  HDPE: { name: "HDPE", minWall: 0.8, maxWall: 3.5 },
};

export interface WallConsistency {
  /** uniform ≤ 25 % spread · minor ≤ 50 % · inconsistent above. */
  status: "uniform" | "minor" | "inconsistent";
  /** (p90 − p10) / nominal — overall non-uniformity. */
  spread: number;
  /** % of sampled vertices whose wall deviates > 25 % from nominal. */
  deviatePct: number;
}

export interface WallStats {
  min: number;      // p10 wall (mm)
  nominal: number;  // p50 wall (mm)
  max: number;      // p90 wall (mm)
  sampleCount: number;
  consistency: WallConsistency;
}

export interface MaterialVerdict {
  window: string;        // e.g. "1.2–4.0 mm"
  withinWindow: boolean; // nominal inside the material wall window
  belowMin: boolean;     // p10 below the material minimum wall
}

// Heatmap end-points (linear-RGB-ish; multiplied by lighting).
const C_GREEN: [number, number, number] = [0.27, 0.72, 0.31]; // uniform / on-nominal
const C_BLUE:  [number, number, number] = [0.30, 0.58, 0.95]; // thinner than nominal
const C_RED:   [number, number, number] = [0.94, 0.32, 0.25]; // thicker than nominal
const C_GREY:  [number, number, number] = [0.35, 0.38, 0.42]; // no opposite wall (open/miss)

function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Colour a thickness ratio (t / nominal): 1 → green, <1 → blue, >1 → red. */
function ratioColour(ratio: number): [number, number, number] {
  const dev = THREE.MathUtils.clamp(ratio - 1, -0.5, 0.5) / 0.5; // −1 … +1
  return dev < 0 ? lerp3(C_GREEN, C_BLUE, -dev) : lerp3(C_GREEN, C_RED, dev);
}

/** Per-vertex wall thickness (mm). Infinity where the ray finds no far wall. */
export function computeWallThickness(geometry: THREE.BufferGeometry): Float32Array {
  buildBVH(geometry);
  const pos = geometry.attributes["position"] as THREE.BufferAttribute;
  let nrm = geometry.attributes["normal"] as THREE.BufferAttribute | undefined;
  if (!nrm) {
    geometry.computeVertexNormals();
    nrm = geometry.attributes["normal"] as THREE.BufferAttribute;
  }

  geometry.computeBoundingBox();
  const diag = geometry.boundingBox!.getSize(new THREE.Vector3()).length();
  const off = Math.max(1e-4, diag * 1e-4); // nudge the origin just inside the surface

  const bt = geometry.boundsTree as MeshBVH;
  const count = pos.count;
  const out = new Float32Array(count);
  const origin = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const ray = new THREE.Ray();

  for (let i = 0; i < count; i++) {
    origin.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    dir.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).normalize().multiplyScalar(-1);
    origin.addScaledVector(dir, off);
    ray.origin.copy(origin);
    ray.direction.copy(dir);
    const hit = bt.raycastFirst(ray, THREE.DoubleSide) as THREE.Intersection | null;
    out[i] = hit ? hit.distance + off : Infinity;
  }
  return out;
}

/** Robust percentile from a pre-sorted ascending array. */
function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx]!;
}

/**
 * Per-vertex heatmap colours + summary stats. Colours are keyed to the part's
 * OWN nominal wall (median), so the map reads inconsistency regardless of the
 * chosen material; the material check happens separately in `materialVerdict`.
 */
export function computeWallThicknessColors(
  geometry: THREE.BufferGeometry,
): { colors: Float32Array; stats: WallStats } {
  const thickness = computeWallThickness(geometry);

  const finite: number[] = [];
  for (let i = 0; i < thickness.length; i++) {
    const t = thickness[i]!;
    if (isFinite(t) && t > 0) finite.push(t);
  }
  finite.sort((a, b) => a - b);

  const p10 = pct(finite, 0.10);
  const nominal = pct(finite, 0.50) || 1;
  const p90 = pct(finite, 0.90);

  const colors = new Float32Array(thickness.length * 3);
  let deviated = 0;
  for (let i = 0; i < thickness.length; i++) {
    const t = thickness[i]!;
    let c: [number, number, number];
    if (!isFinite(t) || t <= 0) {
      c = C_GREY;
    } else {
      const ratio = t / nominal;
      if (Math.abs(ratio - 1) > 0.25) deviated++;
      c = ratioColour(ratio);
    }
    colors[i * 3] = c[0];
    colors[i * 3 + 1] = c[1];
    colors[i * 3 + 2] = c[2];
  }

  const spread = nominal > 0 ? (p90 - p10) / nominal : 0;
  const status: WallConsistency["status"] =
    spread <= 0.25 ? "uniform" : spread <= 0.5 ? "minor" : "inconsistent";

  return {
    colors,
    stats: {
      min: p10,
      nominal,
      max: p90,
      sampleCount: finite.length,
      consistency: {
        status,
        spread,
        deviatePct: thickness.length ? (deviated / thickness.length) * 100 : 0,
      },
    },
  };
}

/** Compare the measured nominal wall against a selected injection material. */
export function materialVerdict(stats: WallStats, materialKey: string): MaterialVerdict {
  const m = MATERIALS[materialKey];
  if (!m) return { window: "—", withinWindow: true, belowMin: false };
  return {
    window: `${m.minWall}–${m.maxWall} mm`,
    withinWindow: stats.nominal >= m.minWall && stats.nominal <= m.maxWall,
    belowMin: stats.min < m.minWall,
  };
}
