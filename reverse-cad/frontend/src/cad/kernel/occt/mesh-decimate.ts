/**
 * Fast, clean mesh decimation via meshoptimizer (WASM quadric simplifier).
 *
 * The downloaded STEP must open AND shade in real CAD viewers — that needs a
 * B-Rep with PLANE faces, and OCCT-based readers are super-linear on face count,
 * so a dense mesh must be reduced to a small budget. Grid clustering was fast but
 * tore holes (sliver removal) → ugly "scaffolding". meshoptimizer collapses edges
 * with a quadric error metric: watertight, well-shaped triangles, exact target
 * count, in milliseconds (a 420k→10k reduction took ~0.2s vs ~250s for three's
 * SimplifyModifier). The result looks like a clean low-poly model, not gappy bars.
 *
 * Full quality is preserved separately (the in-app "View in workspace" renders
 * the raw mesh; the source STL holds every triangle).
 */

import type { WeldedMesh } from "./mesh-to-brep";
// meshoptimizer ships ESM with no "exports" map — import the simplifier module directly.
// eslint-disable-next-line import/no-unresolved
import { MeshoptSimplifier } from "meshoptimizer/meshopt_simplifier.module.js";

export interface DecimateResult {
  mesh: WeldedMesh;
  /** Whether decimation was applied (false when the mesh already fit). */
  decimated: boolean;
}

let readyPromise: Promise<unknown> | null = null;

/**
 * Loads the meshoptimizer WASM. MUST be awaited before {@link decimateMesh},
 * which then runs synchronously. Memoised — safe to call repeatedly.
 */
export function ensureSimplifierReady(): Promise<unknown> {
  if (!readyPromise) readyPromise = MeshoptSimplifier.ready;
  return readyPromise;
}

/** Compact an index list against a position array, dropping unused vertices. */
function compact(
  positions: number[],
  indices: Uint32Array | number[],
): { positions: number[]; triangles: number[] } {
  const map = new Map<number, number>();
  const pos: number[] = [];
  const tri: number[] = [];
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i]!;
    let n = map.get(v);
    if (n === undefined) {
      n = pos.length / 3;
      map.set(v, n);
      pos.push(positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!);
    }
    tri[i] = n;
  }
  return { positions: pos, triangles: tri };
}

/** Drop collapsed and zero-area (degenerate) triangles — they'd emit invalid faces. */
function dropDegenerate(positions: number[], triangles: number[]): number[] {
  const out: number[] = [];
  for (let t = 0; t < triangles.length / 3; t++) {
    const a = triangles[t * 3]!, b = triangles[t * 3 + 1]!, c = triangles[t * 3 + 2]!;
    if (a === b || b === c || a === c) continue;
    const ux = positions[b * 3]! - positions[a * 3]!, uy = positions[b * 3 + 1]! - positions[a * 3 + 1]!, uz = positions[b * 3 + 2]! - positions[a * 3 + 2]!;
    const vx = positions[c * 3]! - positions[a * 3]!, vy = positions[c * 3 + 1]! - positions[a * 3 + 1]!, vz = positions[c * 3 + 2]! - positions[a * 3 + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.sqrt(nx * nx + ny * ny + nz * nz) < 1e-9) continue;
    out.push(a, b, c);
  }
  return out;
}

/**
 * Reduce a welded mesh to ~`targetTris` clean triangles. Returns the mesh
 * untouched when it already fits. {@link ensureSimplifierReady} must have
 * resolved first (the simplify call itself is synchronous).
 */
export function decimateMesh(mesh: WeldedMesh, targetTris: number): DecimateResult {
  const F = mesh.triangles.length / 3;
  if (F <= targetTris) return { mesh, decimated: false };

  const positions = new Float32Array(mesh.positions);
  const indices = new Uint32Array(mesh.triangles);

  // target_error 1.0 lets it reach the target count; LockBorder keeps open edges.
  const simplified = MeshoptSimplifier.simplify(
    indices, positions, 3, targetTris * 3, 1.0, ["LockBorder"],
  )[0] as Uint32Array;

  const { positions: cp, triangles: ct } = compact(mesh.positions, simplified);
  const clean = dropDegenerate(cp, ct);
  if (clean.length === 0) return { mesh, decimated: false }; // safety: keep original
  return { mesh: { positions: cp, triangles: clean, normals: [] }, decimated: true };
}
