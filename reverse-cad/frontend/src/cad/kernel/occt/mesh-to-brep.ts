/**
 * Pure-JS mesh processing for STL → B-Rep conversion. No WASM dependencies —
 * everything here is unit-testable. The OCCT face construction lives in ops.ts.
 *
 * Pipeline: parseStl → weldMesh → segmentPlanarRegions → extractRegionLoops.
 * Planar regions with clean boundary loops become single B-Rep faces (with
 * holes); everything else falls back to per-triangle faces.
 */

/* ─── STL parsing ──────────────────────────────────────────────────────────── */

/**
 * Robust STL parser handling real-world files:
 * - binary files whose 80-byte header starts with "solid"
 * - ASCII files of any size (no 1MB limit)
 * - binary files with trailing bytes or a wrong header count
 * - CRLF / BOM / scientific notation / multiple solid blocks
 *
 * Detection: a file is binary iff byteLength === 84 + count*50 (the consensus
 * heuristic used by trimesh / numpy-stl). Otherwise ASCII is tried when the
 * content starts with "solid" and contains "facet"; binary with a derived
 * count is the last resort.
 */
export function parseStl(data: Uint8Array): number[][] {
  if (data.byteLength >= 84) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const count = view.getUint32(80, true);
    const expected = 84 + count * 50;
    // Exact size match → definitely binary, even if header says "solid".
    if (count > 0 && expected === data.byteLength) {
      return parseStlBinary(data, count);
    }
  }

  // ASCII detection: skip BOM/whitespace, expect "solid", require "facet" nearby.
  let start = 0;
  if (data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) start = 3; // UTF-8 BOM
  const headBytes = data.slice(start, start + 4096);
  let head = "";
  for (let i = 0; i < headBytes.length; i++) {
    const b = headBytes[i]!;
    head += b < 128 ? String.fromCharCode(b) : " ";
  }
  if (/^\s*solid/i.test(head) && /facet/i.test(head)) {
    const tris = parseStlAscii(new TextDecoder().decode(data));
    if (tris.length > 0) return tris;
  }

  // Last resort: binary with count derived from the file size.
  if (data.byteLength >= 84 + 50) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const headerCount = view.getUint32(80, true);
    const maxByorSize = Math.floor((data.byteLength - 84) / 50);
    const count = headerCount > 0 && headerCount <= maxByorSize ? headerCount : maxByorSize;
    if (count > 0) return parseStlBinary(data, count);
  }

  return [];
}

function parseStlBinary(data: Uint8Array, count: number): number[][] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const tris: number[][] = [];
  for (let i = 0; i < count; i++) {
    const off = 84 + i * 50 + 12; // skip normal
    if (off + 36 > data.byteLength) break;
    const t = [
      view.getFloat32(off, true),      view.getFloat32(off + 4, true),  view.getFloat32(off + 8, true),
      view.getFloat32(off + 12, true), view.getFloat32(off + 16, true), view.getFloat32(off + 20, true),
      view.getFloat32(off + 24, true), view.getFloat32(off + 28, true), view.getFloat32(off + 32, true),
    ];
    if (isDegenerate(t)) continue;
    tris.push(t);
  }
  return tris;
}

/** Fast indexOf-based ASCII scanner — no regex over multi-MB strings. */
function parseStlAscii(text: string): number[][] {
  const tris: number[][] = [];
  const buf: number[] = [];
  const n = text.length;
  let i = 0;
  while ((i = text.indexOf("vertex", i)) !== -1) {
    i += 6;
    for (let k = 0; k < 3; k++) {
      while (i < n) {
        const c = text.charCodeAt(i);
        if (c !== 32 && c !== 9 && c !== 13 && c !== 10) break;
        i++;
      }
      let j = i;
      while (j < n) {
        const c = text.charCodeAt(j);
        if (c === 32 || c === 9 || c === 13 || c === 10) break;
        j++;
      }
      buf.push(parseFloat(text.slice(i, j)));
      i = j;
    }
    if (buf.length === 9) {
      if (buf.every(Number.isFinite) && !isDegenerate(buf)) tris.push([...buf]);
      buf.length = 0;
    }
  }
  return tris;
}

function isDegenerate(t: number[]): boolean {
  return (
    (t[0] === t[3] && t[1] === t[4] && t[2] === t[5]) ||
    (t[3] === t[6] && t[4] === t[7] && t[5] === t[8]) ||
    (t[0] === t[6] && t[1] === t[7] && t[2] === t[8])
  );
}

/* ─── Indexed mesh with welded vertices ────────────────────────────────────── */

export interface WeldedMesh {
  /** xyz triplets */
  positions: number[];
  /** vertex-index triplets, one per triangle */
  triangles: number[];
  /** unit normal per triangle (xyz triplets); degenerate triangles removed */
  normals: number[];
}

/** Welds vertices within a tolerance derived from the bbox diagonal. */
export function weldMesh(tris: number[][]): WeldedMesh {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const t of tris) {
    for (let k = 0; k < 9; k += 3) {
      const x = t[k]!, y = t[k + 1]!, z = t[k + 2]!;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  }
  const diag = Math.sqrt((maxX - minX) ** 2 + (maxY - minY) ** 2 + (maxZ - minZ) ** 2) || 1;
  const tol = Math.max(diag * 1e-6, 1e-9);

  const positions: number[] = [];
  const triangles: number[] = [];
  const normals: number[] = [];
  const vmap = new Map<string, number>();

  const vid = (x: number, y: number, z: number): number => {
    const key = `${Math.round(x / tol)},${Math.round(y / tol)},${Math.round(z / tol)}`;
    let id = vmap.get(key);
    if (id === undefined) {
      id = positions.length / 3;
      positions.push(x, y, z);
      vmap.set(key, id);
    }
    return id;
  };

  for (const t of tris) {
    const a = vid(t[0]!, t[1]!, t[2]!);
    const b = vid(t[3]!, t[4]!, t[5]!);
    const c = vid(t[6]!, t[7]!, t[8]!);
    if (a === b || b === c || a === c) continue; // collapsed by welding

    const ax = positions[a * 3]!, ay = positions[a * 3 + 1]!, az = positions[a * 3 + 2]!;
    const bx = positions[b * 3]!, by = positions[b * 3 + 1]!, bz = positions[b * 3 + 2]!;
    const cx = positions[c * 3]!, cy = positions[c * 3 + 1]!, cz = positions[c * 3 + 2]!;
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len < 1e-12) continue;
    nx /= len; ny /= len; nz /= len;

    triangles.push(a, b, c);
    normals.push(nx, ny, nz);
  }

  return { positions, triangles, normals };
}

/* ─── Planar region segmentation (region growing over edge adjacency) ─────── */

/**
 * Splits the mesh into connected regions of coplanar triangles via BFS over
 * shared edges. Two adjacent triangles join the same region when their normals
 * agree within dotThresh AND the triangle lies on the seed plane within
 * distThresh. Returns an array of triangle-index arrays.
 *
 * Connectivity-based growing (vs. global plane bucketing) keeps parallel-but-
 * separate features apart — e.g. raised text on a plate stays separate from
 * the plate's top face.
 */
export function segmentPlanarRegions(
  mesh: WeldedMesh,
  dotThresh = 0.9999,
  distThreshFactor = 1e-4,
): number[][] {
  const triCount = mesh.triangles.length / 3;
  const { positions, triangles, normals } = mesh;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!, y = positions[i + 1]!, z = positions[i + 2]!;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const diag = Math.sqrt((maxX - minX) ** 2 + (maxY - minY) ** 2 + (maxZ - minZ) ** 2) || 1;
  const distThresh = diag * distThreshFactor;

  // edge (vmin,vmax) → adjacent triangle indices
  const edgeTris = new Map<number, number[]>();
  const NV = positions.length / 3 + 1;
  const ekey = (a: number, b: number) => (a < b ? a * NV + b : b * NV + a);

  for (let t = 0; t < triCount; t++) {
    const a = triangles[t * 3]!, b = triangles[t * 3 + 1]!, c = triangles[t * 3 + 2]!;
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      const k = ekey(u, v);
      const list = edgeTris.get(k);
      if (list) list.push(t); else edgeTris.set(k, [t]);
    }
  }

  const regionOf = new Int32Array(triCount).fill(-1);
  const regions: number[][] = [];

  for (let seed = 0; seed < triCount; seed++) {
    if (regionOf[seed] !== -1) continue;
    const region: number[] = [];
    const snx = normals[seed * 3]!, sny = normals[seed * 3 + 1]!, snz = normals[seed * 3 + 2]!;
    const sa = triangles[seed * 3]!;
    const sd = snx * positions[sa * 3]! + sny * positions[sa * 3 + 1]! + snz * positions[sa * 3 + 2]!;

    const stack = [seed];
    regionOf[seed] = regions.length;
    while (stack.length) {
      const t = stack.pop()!;
      region.push(t);
      const a = triangles[t * 3]!, b = triangles[t * 3 + 1]!, c = triangles[t * 3 + 2]!;
      for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
        for (const nb of edgeTris.get(ekey(u, v))!) {
          if (regionOf[nb] !== -1) continue;
          const dot = snx * normals[nb * 3]! + sny * normals[nb * 3 + 1]! + snz * normals[nb * 3 + 2]!;
          if (dot < dotThresh) continue;
          // All three vertices must lie on the seed plane.
          let onPlane = true;
          for (const vi of [triangles[nb * 3]!, triangles[nb * 3 + 1]!, triangles[nb * 3 + 2]!]) {
            const d = snx * positions[vi * 3]! + sny * positions[vi * 3 + 1]! + snz * positions[vi * 3 + 2]!;
            if (Math.abs(d - sd) > distThresh) { onPlane = false; break; }
          }
          if (!onPlane) continue;
          regionOf[nb] = regions.length;
          stack.push(nb);
        }
      }
    }
    regions.push(region);
  }

  return regions;
}

/* ─── Boundary loop extraction ─────────────────────────────────────────────── */

export interface RegionLoops {
  /** outer boundary, ordered vertex positions [x,y,z][] — winding CCW wrt normal */
  outer: number[][];
  /** hole boundaries, winding CW wrt normal (opposite of outer) */
  holes: number[][][];
}

/**
 * Extracts ordered boundary loops of a planar region. Boundary edges are those
 * used by exactly one region triangle; because triangle winding is consistent,
 * directed boundary edges chain head→tail into loops with correct orientation
 * (outer CCW / holes CW when viewed along the region normal).
 *
 * Returns null on non-manifold boundaries (vertex with >1 outgoing boundary
 * edge) — caller should fall back to per-triangle faces.
 */
export function extractRegionLoops(
  mesh: WeldedMesh,
  region: number[],
): RegionLoops | null {
  const { positions, triangles } = mesh;
  const NV = positions.length / 3 + 1;
  const ekey = (a: number, b: number) => (a < b ? a * NV + b : b * NV + a);

  // Count undirected edge usage within the region; remember the directed form.
  const cnt = new Map<number, number>();
  const dir = new Map<number, [number, number]>();
  for (const t of region) {
    const a = triangles[t * 3]!, b = triangles[t * 3 + 1]!, c = triangles[t * 3 + 2]!;
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      const k = ekey(u, v);
      cnt.set(k, (cnt.get(k) ?? 0) + 1);
      dir.set(k, [u, v]);
    }
  }

  // next[startVertex] = endVertex over directed boundary edges
  const next = new Map<number, number>();
  for (const [k, c] of cnt) {
    if (c !== 1) continue;
    const [u, v] = dir.get(k)!;
    if (next.has(u)) return null; // non-manifold pinch
    next.set(u, v);
  }
  if (next.size < 3) return null;

  // Chain into loops
  const loops: number[][] = [];
  const used = new Set<number>();
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const loop: number[] = [];
    let cur = start;
    let ok = false;
    for (let guard = 0; guard <= next.size; guard++) {
      loop.push(cur);
      used.add(cur);
      const nx = next.get(cur);
      if (nx === undefined) return null; // broken chain
      if (nx === start) { ok = true; break; }
      if (used.has(nx)) return null;     // crossed into another loop — invalid
      cur = nx;
    }
    if (!ok || loop.length < 3) return null;
    loops.push(loop);
  }

  // Convert to positions, simplify collinear runs, compute area to rank loops.
  const polys = loops.map((loop) => {
    const pts = loop.map((vi) => [positions[vi * 3]!, positions[vi * 3 + 1]!, positions[vi * 3 + 2]!]);
    return simplifyCollinear(pts);
  });
  if (polys.some((p) => p.length < 3)) return null;

  let outerIdx = 0;
  let maxArea = -1;
  const areas = polys.map((p) => loopArea(p));
  for (let i = 0; i < polys.length; i++) {
    if (areas[i]! > maxArea) { maxArea = areas[i]!; outerIdx = i; }
  }

  return {
    outer: polys[outerIdx]!,
    holes: polys.filter((_, i) => i !== outerIdx),
  };
}

/** Unsigned polygon area via Newell's method (planar 3D polygon). */
function loopArea(pts: number[][]): number {
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    sx += (a[1]! - b[1]!) * (a[2]! + b[2]!);
    sy += (a[2]! - b[2]!) * (a[0]! + b[0]!);
    sz += (a[0]! - b[0]!) * (a[1]! + b[1]!);
  }
  return 0.5 * Math.sqrt(sx * sx + sy * sy + sz * sz);
}

/** Removes vertices whose adjacent segments are collinear — a rectangle made
 *  of 100 boundary segments becomes 4 edges. */
function simplifyCollinear(pts: number[][], eps = 1e-7): number[][] {
  if (pts.length <= 3) return pts;
  const out: number[][] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[(i - 1 + n) % n]!;
    const q = pts[i]!;
    const r = pts[(i + 1) % n]!;
    const ux = q[0]! - p[0]!, uy = q[1]! - p[1]!, uz = q[2]! - p[2]!;
    const vx = r[0]! - q[0]!, vy = r[1]! - q[1]!, vz = r[2]! - q[2]!;
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz);
    const vl = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (ul < 1e-12 || vl < 1e-12) continue; // duplicate point
    const sin = Math.sqrt(cx * cx + cy * cy + cz * cz) / (ul * vl);
    if (sin > eps) out.push(q);
  }
  return out.length >= 3 ? out : pts;
}

/* ─── Curved region grouping ────────────────────────────────────────────────── */

/**
 * Groups an arbitrary set of triangle indices into edge-connected clusters.
 * Used after planar segmentation to group curved (single-triangle) regions
 * into larger connected patches before attempting analytic surface fitting.
 */
export function segmentCurvedRegions(
  mesh: WeldedMesh,
  curvedTris: number[],
): number[][] {
  if (curvedTris.length === 0) return [];
  const { triangles } = mesh;
  const NV = mesh.positions.length / 3 + 1;
  const ekey = (a: number, b: number) => (a < b ? a * NV + b : b * NV + a);

  const inSet = new Set<number>(curvedTris);
  const edgeTris = new Map<number, number[]>();
  for (const t of curvedTris) {
    const a = triangles[t * 3]!, b = triangles[t * 3 + 1]!, c = triangles[t * 3 + 2]!;
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      const k = ekey(u, v);
      const list = edgeTris.get(k);
      if (list) list.push(t); else edgeTris.set(k, [t]);
    }
  }

  const visited = new Set<number>();
  const clusters: number[][] = [];
  for (const seed of curvedTris) {
    if (visited.has(seed)) continue;
    const cluster: number[] = [];
    const stack = [seed];
    visited.add(seed);
    while (stack.length) {
      const t = stack.pop()!;
      cluster.push(t);
      const a = triangles[t * 3]!, b = triangles[t * 3 + 1]!, c = triangles[t * 3 + 2]!;
      for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
        for (const nb of edgeTris.get(ekey(u, v)) ?? []) {
          if (!visited.has(nb) && inSet.has(nb)) {
            visited.add(nb);
            stack.push(nb);
          }
        }
      }
    }
    clusters.push(cluster);
  }
  return clusters;
}

/* ─── Analytic surface fitting ─────────────────────────────────────────────── */

export interface CylinderFit {
  /** Unit vector along the cylinder axis. */
  axis: [number, number, number];
  /** A point on the axis (projected centroid of the cluster vertices). */
  origin: [number, number, number];
  radius: number;
  /** Angular range of the cluster in radians (0→2π means full circle). */
  thetaMin: number;
  thetaMax: number;
  /** Extent of the cluster along the axis. */
  zMin: number;
  zMax: number;
  /** Normalised RMS radial residual (residual/radius). < 0.03 is a good fit. */
  residual: number;
  /** Orthonormal frame perpendicular to axis, used to parameterise U/V. */
  frame: { u: [number, number, number]; v: [number, number, number] };
}

export interface SphereFit {
  center: [number, number, number];
  radius: number;
  /** Normalised RMS distance residual. < 0.03 is a good fit. */
  residual: number;
}

/**
 * Builds two unit vectors u, v that are mutually orthogonal and orthogonal to
 * (ax, ay, az). Exported so ops.ts can build gp_Ax3 coordinate systems.
 */
export function makeOrthonormalFrame(
  ax: number, ay: number, az: number,
): { u: [number, number, number]; v: [number, number, number] } {
  // Pick the axis component with smallest absolute value to maximise cross-product length.
  let ux: number, uy: number, uz: number;
  if (Math.abs(ax) <= Math.abs(ay) && Math.abs(ax) <= Math.abs(az)) {
    ux = 0; uy = -az; uz = ay;
  } else if (Math.abs(ay) <= Math.abs(az)) {
    ux = az; uy = 0; uz = -ax;
  } else {
    ux = -ay; uy = ax; uz = 0;
  }
  const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
  ux /= ul; uy /= ul; uz /= ul;
  // v = axis × u
  const vx = ay * uz - az * uy;
  const vy = az * ux - ax * uz;
  const vz = ax * uy - ay * ux;
  return { u: [ux, uy, uz], v: [vx, vy, vz] };
}

// ── Internal math helpers ────────────────────────────────────────────────────

/** Power iteration for the LARGEST eigenvector of a 3×3 symmetric matrix. */
function powerIterate3(
  a00: number, a01: number, a02: number,
  a11: number, a12: number, a22: number,
): [number, number, number] {
  let x = 1, y = 0.13, z = 0.23;
  let l = Math.sqrt(x * x + y * y + z * z);
  x /= l; y /= l; z /= l;
  for (let i = 0; i < 40; i++) {
    const nx = a00 * x + a01 * y + a02 * z;
    const ny = a01 * x + a11 * y + a12 * z;
    const nz = a02 * x + a12 * y + a22 * z;
    l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    x = nx / l; y = ny / l; z = nz / l;
  }
  return [x, y, z];
}

function rayleigh3(
  a00: number, a01: number, a02: number,
  a11: number, a12: number, a22: number,
  x: number, y: number, z: number,
): number {
  return (
    x * (a00 * x + a01 * y + a02 * z) +
    y * (a01 * x + a11 * y + a12 * z) +
    z * (a02 * x + a12 * y + a22 * z)
  );
}

/**
 * Smallest eigenvector of a 3×3 symmetric matrix.
 * Strategy: shift by λ_max so the smallest becomes the largest, then power-iterate.
 */
function smallestEigenvec3(
  a00: number, a01: number, a02: number,
  a11: number, a12: number, a22: number,
): [number, number, number] {
  const [ex, ey, ez] = powerIterate3(a00, a01, a02, a11, a12, a22);
  const lmax = rayleigh3(a00, a01, a02, a11, a12, a22, ex, ey, ez);
  return powerIterate3(
    lmax - a00, -a01, -a02,
    lmax - a11, -a12,
    lmax - a22,
  );
}

/** Gaussian elimination on a 4×4 augmented matrix (4 rows × 5 cols). */
function solve4x4(rows: number[][]): [number, number, number, number] | null {
  const m = rows.map((r) => r.slice());
  for (let col = 0; col < 4; col++) {
    let maxRow = col;
    for (let row = col + 1; row < 4; row++) {
      if (Math.abs(m[row]![col]!) > Math.abs(m[maxRow]![col]!)) maxRow = row;
    }
    [m[col], m[maxRow]] = [m[maxRow]!, m[col]!];
    const pivot = m[col]![col]!;
    if (Math.abs(pivot) < 1e-12) return null;
    for (let row = col + 1; row < 4; row++) {
      const f = m[row]![col]! / pivot;
      for (let c = col; c <= 4; c++) m[row]![c]! -= f * m[col]![c]!;
    }
  }
  const x = [0, 0, 0, 0];
  for (let row = 3; row >= 0; row--) {
    let s = m[row]![4]!;
    for (let c = row + 1; c < 4; c++) s -= m[row]![c]! * x[c]!;
    x[row] = s / m[row]![row]!;
  }
  return x as [number, number, number, number];
}

// ── Public fitters ───────────────────────────────────────────────────────────

/**
 * Least-squares cylinder fit using PCA on per-triangle normals.
 *
 * For a right circular cylinder, all surface normals are perpendicular to the
 * axis. The axis is therefore the smallest eigenvector of Σ(nᵢnᵢᵀ).
 * Returns null when the cluster is too small, normals are inconsistent with a
 * cylinder, or the normalised radial residual exceeds 3 %.
 */
export function fitCylinder(mesh: WeldedMesh, region: number[]): CylinderFit | null {
  if (region.length < 8) return null;
  const { positions, triangles, normals } = mesh;

  let s00 = 0, s01 = 0, s02 = 0, s11 = 0, s12 = 0, s22 = 0;
  for (const t of region) {
    const nx = normals[t * 3]!, ny = normals[t * 3 + 1]!, nz = normals[t * 3 + 2]!;
    s00 += nx * nx; s01 += nx * ny; s02 += nx * nz;
    s11 += ny * ny; s12 += ny * nz; s22 += nz * nz;
  }
  const k = region.length;
  s00 /= k; s01 /= k; s02 /= k; s11 /= k; s12 /= k; s22 /= k;

  const [ax, ay, az] = smallestEigenvec3(s00, s01, s02, s11, s12, s22);

  // Every normal must be (approximately) perpendicular to the axis.
  for (const t of region) {
    if (Math.abs(ax * normals[t * 3]! + ay * normals[t * 3 + 1]! + az * normals[t * 3 + 2]!) > 0.12) {
      return null;
    }
  }

  // Collect unique vertices.
  const vSet = new Set<number>();
  for (const t of region) {
    vSet.add(triangles[t * 3]!);
    vSet.add(triangles[t * 3 + 1]!);
    vSet.add(triangles[t * 3 + 2]!);
  }
  const verts = [...vSet];

  // Axis origin = centroid projected onto the plane perpendicular to the axis.
  let cx = 0, cy = 0, cz = 0;
  for (const vi of verts) { cx += positions[vi * 3]!; cy += positions[vi * 3 + 1]!; cz += positions[vi * 3 + 2]!; }
  cx /= verts.length; cy /= verts.length; cz /= verts.length;
  const ct = cx * ax + cy * ay + cz * az;
  const ox = cx - ct * ax, oy = cy - ct * ay, oz = cz - ct * az;

  const frame = makeOrthonormalFrame(ax, ay, az);
  const [ux, uy, uz] = frame.u;
  const [vvx, vvy, vvz] = frame.v;

  const radii: number[] = [];
  const angles: number[] = [];
  let zMin = Infinity, zMax = -Infinity;

  for (const vi of verts) {
    const px = positions[vi * 3]! - ox;
    const py = positions[vi * 3 + 1]! - oy;
    const pz = positions[vi * 3 + 2]! - oz;
    const z  = px * ax + py * ay + pz * az;
    const ru = px * ux + py * uy + pz * uz;
    const rv = px * vvx + py * vvy + pz * vvz;
    radii.push(Math.sqrt(ru * ru + rv * rv));
    angles.push(Math.atan2(rv, ru));
    if (z < zMin) zMin = z;
    if (z > zMax) zMax = z;
  }

  const radius = radii.reduce((a, b) => a + b, 0) / radii.length;
  if (radius < 1e-6) return null;

  let rss = 0;
  for (const r of radii) { const d = r - radius; rss += d * d; }
  const residual = Math.sqrt(rss / radii.length) / radius;
  if (residual > 0.03) return null;

  // Find the largest angular gap to determine whether the cylinder is a full
  // circle (thetaMin=0, thetaMax=2π) or a partial arc.
  angles.sort((a, b) => a - b);
  let maxGap = angles[0]! + 2 * Math.PI - angles[angles.length - 1]!;
  let gapAfterIdx = angles.length - 1;
  for (let i = 1; i < angles.length; i++) {
    const g = angles[i]! - angles[i - 1]!;
    if (g > maxGap) { maxGap = g; gapAfterIdx = i - 1; }
  }

  let thetaMin: number, thetaMax: number;
  if (maxGap < 0.15) {
    thetaMin = 0; thetaMax = 2 * Math.PI;
  } else {
    thetaMin = angles[(gapAfterIdx + 1) % angles.length]!;
    thetaMax = thetaMin + (2 * Math.PI - maxGap);
  }

  return { axis: [ax, ay, az], origin: [ox, oy, oz], radius, thetaMin, thetaMax, zMin, zMax, residual, frame };
}

/**
 * Least-squares sphere fit via linearised normal equations.
 *
 * Expands |P - C|² = R² into a linear system in [Cx, Cy, Cz, D=R²-|C|²].
 * Returns null when the cluster is too small or the normalised radial residual
 * exceeds 3 %.
 */
export function fitSphere(mesh: WeldedMesh, region: number[]): SphereFit | null {
  if (region.length < 8) return null;
  const { positions, triangles } = mesh;

  const vSet = new Set<number>();
  for (const t of region) {
    vSet.add(triangles[t * 3]!);
    vSet.add(triangles[t * 3 + 1]!);
    vSet.add(triangles[t * 3 + 2]!);
  }
  const verts = [...vSet];
  if (verts.length < 6) return null;

  let A00 = 0, A01 = 0, A02 = 0, A03 = 0;
  let A11 = 0, A12 = 0, A13 = 0;
  let A22 = 0, A23 = 0, A33 = 0;
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0;

  for (const vi of verts) {
    const px = positions[vi * 3]!, py = positions[vi * 3 + 1]!, pz = positions[vi * 3 + 2]!;
    const x = 2 * px, y = 2 * py, z = 2 * pz;
    const rhs = px * px + py * py + pz * pz;
    A00 += x * x; A01 += x * y; A02 += x * z; A03 += x;
    A11 += y * y; A12 += y * z; A13 += y;
    A22 += z * z; A23 += z; A33 += 1;
    b0 += x * rhs; b1 += y * rhs; b2 += z * rhs; b3 += rhs;
  }

  const sol = solve4x4([
    [A00, A01, A02, A03, b0],
    [A01, A11, A12, A13, b1],
    [A02, A12, A22, A23, b2],
    [A03, A13, A23, A33, b3],
  ]);
  if (!sol) return null;

  const [scx, scy, scz, d] = sol;
  const r2 = scx * scx + scy * scy + scz * scz - d;
  if (r2 <= 0) return null;
  const radius = Math.sqrt(r2);

  let rss = 0;
  for (const vi of verts) {
    const dx = positions[vi * 3]! - scx;
    const dy = positions[vi * 3 + 1]! - scy;
    const dz = positions[vi * 3 + 2]! - scz;
    const r = Math.sqrt(dx * dx + dy * dy + dz * dz) - radius;
    rss += r * r;
  }
  const residual = Math.sqrt(rss / verts.length) / radius;
  if (residual > 0.03) return null;

  return { center: [scx, scy, scz], radius, residual };
}
