/**
 * Floating body detection via triangle-adjacency union-find.
 *
 * Two triangles are "connected" if they share an edge (two vertex indices in common).
 * Triangles reachable from each other form one connected body.
 * Returns one mesh group per distinct body, colored with distinct hues.
 */

import * as THREE from "three";

// ── Union-Find ────────────────────────────────────────────────────────────────

function makeUF(n: number): { parent: Int32Array; rank: Uint8Array } {
  const parent = new Int32Array(n);
  const rank   = new Uint8Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  return { parent, rank };
}

function find(uf: { parent: Int32Array }, i: number): number {
  while (uf.parent[i] !== i) {
    uf.parent[i] = uf.parent[uf.parent[i]]!; // path-halving
    i = uf.parent[i]!;
  }
  return i;
}

function unite(uf: { parent: Int32Array; rank: Uint8Array }, a: number, b: number): void {
  const ra = find(uf, a);
  const rb = find(uf, b);
  if (ra === rb) return;
  if (uf.rank[ra]! < uf.rank[rb]!) { uf.parent[ra] = rb; }
  else if (uf.rank[ra]! > uf.rank[rb]!) { uf.parent[rb] = ra; }
  else { uf.parent[rb] = ra; uf.rank[ra]!++; }
}

// ── Body detection ────────────────────────────────────────────────────────────

export interface FloatingBodyInfo {
  /** One mesh per connected body, with a distinct color material. */
  meshes: THREE.Mesh[];
  /** Total number of distinct connected bodies. */
  bodyCount: number;
}

const BODY_COLORS = [
  "#4ade80", // green  (body 0 — the "main" body, not highlighted)
  "#f87171", // red
  "#facc15", // yellow
  "#60a5fa", // blue
  "#e879f9", // violet
  "#fb923c", // orange
  "#34d399", // teal
  "#a78bfa", // purple
];

export function detectFloatingBodies(source: THREE.Mesh): FloatingBodyInfo {
  const geo = source.geometry as THREE.BufferGeometry;
  const posAttr = geo.getAttribute("position") as THREE.BufferAttribute;

  // Get index array (indexed or non-indexed)
  let idxArr: ArrayLike<number>;
  if (geo.index) {
    idxArr = geo.index.array;
  } else {
    // non-indexed: synthesize sequential indices
    const n = posAttr.count;
    const seq = new Uint32Array(n);
    for (let i = 0; i < n; i++) seq[i] = i;
    idxArr = seq;
  }

  const triCount = Math.floor(idxArr.length / 3);
  if (triCount === 0) return { meshes: [], bodyCount: 0 };

  // Build edge → [triangle indices] map
  const posCount = posAttr.count;
  // Encode edge as single 64-bit-ish number using two 32-bit halves packed into a float64 Map key
  // Since JS Map keys are value-compared for primitives, encode as string only for large meshes
  // For performance use numeric encoding where possible
  const USE_STRING_KEYS = posCount > 65535;

  const edgeKey = USE_STRING_KEYS
    ? (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`) as unknown as number
    : (a: number, b: number) => a < b ? a * 65536 + b : b * 65536 + a;

  const edgeToTrisMap = new Map<number | string, number[]>();

  for (let t = 0; t < triCount; t++) {
    const i0 = idxArr[t * 3]!;
    const i1 = idxArr[t * 3 + 1]!;
    const i2 = idxArr[t * 3 + 2]!;
    const edges = [
      edgeKey(i0, i1),
      edgeKey(i1, i2),
      edgeKey(i2, i0),
    ];
    for (const e of edges) {
      let list = edgeToTrisMap.get(e);
      if (!list) { list = []; edgeToTrisMap.set(e, list); }
      list.push(t);
    }
  }

  // Union triangles that share an edge
  const uf = makeUF(triCount);
  for (const tris of edgeToTrisMap.values()) {
    for (let i = 1; i < tris.length; i++) {
      unite(uf, tris[0]!, tris[i]!);
    }
  }

  // Group triangles by root
  const groups = new Map<number, number[]>();
  for (let t = 0; t < triCount; t++) {
    const root = find(uf, t);
    let g = groups.get(root);
    if (!g) { g = []; groups.set(root, g); }
    g.push(t);
  }

  // Sort groups largest-first
  const sortedGroups = [...groups.values()].sort((a, b) => b.length - a.length);
  const bodyCount = sortedGroups.length;

  // For each group, build a sub-geometry
  const meshes: THREE.Mesh[] = sortedGroups.map((tris, bodyIdx) => {
    const triIdxCount = tris.length * 3;
    const newIdx = new Uint32Array(triIdxCount);
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i]!;
      newIdx[i * 3]     = idxArr[t * 3]!;
      newIdx[i * 3 + 1] = idxArr[t * 3 + 1]!;
      newIdx[i * 3 + 2] = idxArr[t * 3 + 2]!;
    }

    const subGeo = new THREE.BufferGeometry();
    subGeo.setAttribute("position", posAttr); // share positions
    subGeo.setIndex(new THREE.BufferAttribute(newIdx, 1));
    subGeo.computeVertexNormals();

    const color = BODY_COLORS[bodyIdx % BODY_COLORS.length]!;
    const mat = new THREE.MeshBasicMaterial({
      color,
      wireframe: true,
      opacity: 0.7,
      transparent: true,
    });

    const m = new THREE.Mesh(subGeo, mat);
    m.position.copy(source.position);
    m.rotation.copy(source.rotation);
    m.scale.copy(source.scale);
    return m;
  });

  return { meshes, bodyCount };
}
