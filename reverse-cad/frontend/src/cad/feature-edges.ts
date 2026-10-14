/**
 * The edges of a part, read from the triangles it is drawn with — what a CAD program draws in
 * "shaded with edges".
 *
 * A mesh made by the kernel is tessellated face by face: every face of the solid brings its own
 * vertices, and no vertex is shared between two faces. So an edge of a triangle that belongs to
 * ONE triangle only (by vertex index) lies on the outline of a face. Where two different faces
 * meet there, it is an edge of the part — a sharp one or a tangent one (the end of a fillet), a
 * CAD program draws both. Where a face meets ITSELF there, it is the seam of a closed surface
 * (a cylinder, a sphere, a revolved body): an edge of the topology, not of the part, and it is
 * left out. The segments lie exactly on the triangles' own edges, so they never dip under the
 * faceted surface the way a separately sampled curve does.
 *
 * A mesh that was not made that way has no faces to read: a triangle soup (an STL: no vertex is
 * shared at all) or one closed skin (every vertex shared). There an edge is drawn where the two
 * triangles at it meet at more than `creaseDeg`.
 */

export interface FeatureEdgeOptions {
  /** Without faces to read: the angle between two triangles, in degrees, from which their common edge is drawn. */
  creaseDeg?: number;
  /** A mesh with faces above this many triangles is not read (null is returned). */
  maxTriangles?: number;
  /** The same for a mesh without faces, where every vertex has to be matched by position. */
  maxSoupTriangles?: number;
}

const DEFAULTS = { creaseDeg: 30, maxTriangles: 3_000_000, maxSoupTriangles: 1_000_000 };

/** Positions are matched on a grid of this many steps along the longest side of the mesh's box. */
const GRID = 131072;
const OFFSET = 0.37139;

/**
 * @returns the segments as x0,y0,z0, x1,y1,z1, … (empty when the mesh has no edges — a sphere),
 *          or null when the mesh is too large to be read.
 */
export function featureEdges(
  position: ArrayLike<number>,
  index: ArrayLike<number> | null,
  options: FeatureEdgeOptions = {},
): Float32Array | null {
  const opts = { ...DEFAULTS, ...options };
  const vertexCount = Math.floor(position.length / 3);
  const triCount = Math.floor((index ? index.length : vertexCount) / 3);
  if (triCount === 0 || vertexCount === 0) return new Float32Array(0);
  if (triCount > opts.maxTriangles) return null;

  const corner = index ? (k: number) => index[k]! : (k: number) => k;

  if (index) {
    // Every side of every triangle, as the pair of its vertex indices; a pair met once is on the outline of a face.
    const keys = sideKeys(triCount, corner, vertexCount);
    const sorted = keys.slice().sort();
    let outline = 0;
    for (let i = 0; i < sorted.length; i++) {
      if ((i === 0 || sorted[i - 1] !== sorted[i]) && (i === sorted.length - 1 || sorted[i + 1] !== sorted[i])) outline++;
    }
    if (outline > 0 && outline < sorted.length) return betweenFaces(position, corner, triCount, vertexCount, keys, sorted);
  }
  if (triCount > opts.maxSoupTriangles) return null;
  return atCreases(position, corner, triCount, vertexCount, opts.creaseDeg);
}

/** The three sides of every triangle, each as one number: lower index * count + higher index. */
function sideKeys(triCount: number, corner: (k: number) => number, count: number): Float64Array {
  const keys = new Float64Array(triCount * 3);
  for (let t = 0; t < triCount; t++) {
    const a = corner(t * 3), b = corner(t * 3 + 1), c = corner(t * 3 + 2);
    keys[t * 3] = a < b ? a * count + b : b * count + a;
    keys[t * 3 + 1] = b < c ? b * count + c : c * count + b;
    keys[t * 3 + 2] = c < a ? c * count + a : a * count + c;
  }
  return keys;
}

/** Where `key` first stands in the sorted list (it is in it). */
function firstAt(sorted: Float64Array, key: number): number {
  let lo = 0, hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < key) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/**
 * Gives every different position a number: positions in one cell of the grid are the same.
 * The cells are set off from the box by a fraction that no drawing has: the middle of a symmetric
 * part and its round coordinates then lie inside a cell, not on the wall between two - where the
 * two sides of a seam, a rounding error apart, would be told apart.
 */
function positionIds(position: ArrayLike<number>, vertexCount: number): (v: number) => number {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let v = 0; v < vertexCount; v++) {
    const x = position[v * 3]!, y = position[v * 3 + 1]!, z = position[v * 3 + 2]!;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const step = Math.max(x1 - x0, y1 - y0, z1 - z0, 1e-9) / (GRID - 2);
  const ids = new Map<number, number>();
  const known = new Int32Array(vertexCount).fill(-1);
  return (v: number): number => {
    if (known[v]! >= 0) return known[v]!;
    const qx = Math.floor((position[v * 3]! - x0) / step + OFFSET);
    const qy = Math.floor((position[v * 3 + 1]! - y0) / step + OFFSET);
    const qz = Math.floor((position[v * 3 + 2]! - z0) / step + OFFSET);
    const key = (qx * GRID + qy) * GRID + qz;
    let id = ids.get(key);
    if (id === undefined) { id = ids.size; ids.set(key, id); }
    known[v] = id;
    return id;
  };
}

/** A mesh with faces: the outline of each face, without what a face shares with itself. */
function betweenFaces(
  position: ArrayLike<number>, corner: (k: number) => number, triCount: number, vertexCount: number,
  keys: Float64Array, sorted: Float64Array,
): Float32Array {
  // The face a vertex belongs to: vertices joined by a triangle are of one face.
  const parent = new Int32Array(vertexCount);
  for (let v = 0; v < vertexCount; v++) parent[v] = v;
  const faceOf = (v: number): number => {
    while (parent[v] !== v) { parent[v] = parent[parent[v]!]!; v = parent[v]!; }
    return v;
  };
  for (let t = 0; t < triCount; t++) {
    const a = faceOf(corner(t * 3)), b = faceOf(corner(t * 3 + 1)), c = faceOf(corner(t * 3 + 2));
    if (b !== a) parent[b] = a;
    if (c !== a) parent[faceOf(c)] = a;
  }

  // The sides on a face's outline, gathered by where they are: [from, to, face, how many, another face met].
  const idOf = positionIds(position, vertexCount);
  const places = new Map<number, [number, number, number, number, boolean]>();
  for (let t = 0; t < triCount; t++) {
    for (let s = 0; s < 3; s++) {
      const key = keys[t * 3 + s]!;
      const at = firstAt(sorted, key);
      if (at + 1 < sorted.length && sorted[at + 1] === key) continue;   // inside a face
      const a = corner(t * 3 + s), b = corner(t * 3 + (s + 1) % 3);
      const pa = idOf(a), pb = idOf(b);
      if (pa === pb) continue;                                            // no length: the pole of a sphere, the tip of a cone
      const place = pa < pb ? pa * vertexCount + pb : pb * vertexCount + pa;
      const face = faceOf(a);
      const seen = places.get(place);
      if (seen) { seen[3]++; if (seen[2] !== face) seen[4] = true; }
      else places.set(place, [a, b, face, 1, false]);
    }
  }

  const out: number[] = [];
  for (const [a, b, , times, otherFace] of places.values()) {
    // (met once: the rim of an open face; met again by the same face only: a seam)
    if (times > 1 && !otherFace) continue;
    out.push(position[a * 3]!, position[a * 3 + 1]!, position[a * 3 + 2]!, position[b * 3]!, position[b * 3 + 1]!, position[b * 3 + 2]!);
  }
  return new Float32Array(out);
}

/** A mesh without faces: an edge where its two triangles meet at an angle, and every open rim. */
function atCreases(
  position: ArrayLike<number>, corner: (k: number) => number, triCount: number, vertexCount: number, creaseDeg: number,
): Float32Array {
  const idOf = positionIds(position, vertexCount);
  const ids = new Int32Array(triCount * 3);
  for (let k = 0; k < ids.length; k++) ids[k] = idOf(corner(k));
  const keys = sideKeys(triCount, (k) => ids[k]!, vertexCount);
  const sorted = keys.slice().sort();

  const normals = new Float32Array(triCount * 3);
  for (let t = 0; t < triCount; t++) {
    const a = corner(t * 3) * 3, b = corner(t * 3 + 1) * 3, c = corner(t * 3 + 2) * 3;
    const ux = position[b]! - position[a]!, uy = position[b + 1]! - position[a + 1]!, uz = position[b + 2]! - position[a + 2]!;
    const vx = position[c]! - position[a]!, vy = position[c + 1]! - position[a + 1]!, vz = position[c + 2]! - position[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 0) { normals[t * 3] = nx / len; normals[t * 3 + 1] = ny / len; normals[t * 3 + 2] = nz / len; }
  }

  const limit = Math.cos((creaseDeg * Math.PI) / 180);
  const first = new Int32Array(sorted.length).fill(-1);   // the triangle that came to a side first
  const drawn = new Uint8Array(sorted.length);
  const out: number[] = [];
  const draw = (t: number, s: number) => {
    const a = corner(t * 3 + s) * 3, b = corner(t * 3 + (s + 1) % 3) * 3;
    out.push(position[a]!, position[a + 1]!, position[a + 2]!, position[b]!, position[b + 1]!, position[b + 2]!);
  };
  for (let t = 0; t < triCount; t++) {
    for (let s = 0; s < 3; s++) {
      if (ids[t * 3 + s] === ids[t * 3 + (s + 1) % 3]) continue;         // a side without length
      const key = keys[t * 3 + s]!;
      const at = firstAt(sorted, key);
      const alone = at + 1 >= sorted.length || sorted[at + 1] !== key;
      if (alone) { draw(t, s); continue; }                                // an open rim
      const other = first[at]!;
      if (other < 0) { first[at] = t; continue; }
      if (drawn[at]) continue;
      const flat = normals[t * 3]! * normals[other * 3]! + normals[t * 3 + 1]! * normals[other * 3 + 1]! + normals[t * 3 + 2]! * normals[other * 3 + 2]!;
      const sliver = (normals[t * 3]! === 0 && normals[t * 3 + 1]! === 0 && normals[t * 3 + 2]! === 0)
        || (normals[other * 3]! === 0 && normals[other * 3 + 1]! === 0 && normals[other * 3 + 2]! === 0);
      if (!sliver && flat < limit) { draw(t, s); drawn[at] = 1; }
    }
  }
  return new Float32Array(out);
}
