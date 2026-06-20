/**
 * Layer-2 deterministic topological naming.
 *
 * Assigns stable, content-addressed stableIds to every face, edge, and vertex
 * produced by OcctOps.toMesh(). IDs are pure functions of surface geometry,
 * orientation, and local adjacency — they survive dimension changes that do not
 * alter topology (e.g. width 50→60, fillet radius 2→4).
 *
 * Call assignStableIds(faces, edges, vertices) immediately after extractEdges()
 * and extractVertices() in OcctOps.toMesh(), before constructing the TopologyMap.
 *
 * Known limitations (Layer-2 only):
 *   – Disambiguation by centroid order breaks when identical features are
 *     reordered (e.g. 4 equal holes, sketch mirrored). Layer-1 OCCT history
 *     is required to fix this reliably.
 *   – Boolean ops that trim or merge faces will change those faces' signatures.
 *   – resolveRef is exact-match only (MVP). Fuzzy fallback is a TODO.
 */

import type {
  FaceRecord, EdgeRecord, VertexRecord, Vec3,
  PlaneSurfaceParams, CylinderSurfaceParams, ConeSurfaceParams,
  TopoName,
} from "./types";

// ── FNV-1a — matches the hash in regen/engine.ts ─────────────────────────────

const FNV_PRIME  = 0x01000193;
const FNV_OFFSET = 0x811c9dc5;

export function fnv1a(s: string): string {
  let h = FNV_OFFSET;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h  = Math.imul(h, FNV_PRIME) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

// ── Direction quantization ────────────────────────────────────────────────────

/**
 * Snap near-axis directions to a canonical label (±X/±Y/±Z); otherwise
 * round to 3 decimal places. The 0.9998 threshold is cos(~1.1°) — well within
 * floating-point noise from OCCT surface parameterisation.
 */
function qDir(v: Vec3): string {
  const len = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  if (len < 1e-10) return "0,0,0";
  const nx = v.x / len, ny = v.y / len, nz = v.z / len;
  if (Math.abs(nx) > 0.9998) return nx > 0 ? "+X" : "-X";
  if (Math.abs(ny) > 0.9998) return ny > 0 ? "+Y" : "-Y";
  if (Math.abs(nz) > 0.9998) return nz > 0 ? "+Z" : "-Z";
  return `${nx.toFixed(3)},${ny.toFixed(3)},${nz.toFixed(3)}`;
}

/** Round radians to nearest integer degree string. Cone semiAngle is stable
 *  (a 45° chamfer stays 45° regardless of size changes). */
function qAngleDeg(rad: number): string {
  return Math.round((rad * 180) / Math.PI).toString();
}

// ── Adjacency ─────────────────────────────────────────────────────────────────

/**
 * Build face ordinal → unique adjacent face ordinals from the edge
 * faceOrdinals adjacency already stored in EdgeRecord.
 * Returns a parallel array indexed by face ordinal.
 */
function buildFaceAdj(edges: EdgeRecord[], faceCount: number): number[][] {
  const adj: Set<number>[] = Array.from({ length: faceCount }, () => new Set<number>());
  for (const e of edges) {
    if (e.faceOrdinals.length === 2) {
      const [a, b] = e.faceOrdinals as [number, number];
      adj[a]!.add(b);
      adj[b]!.add(a);
    }
  }
  return adj.map((s) => [...s]);
}

// ── Raw signature functions ───────────────────────────────────────────────────

function faceSig(f: FaceRecord, faceAdj: number[][], faces: FaceRecord[]): string {
  // Sorted neighbour surface types: dimension-stable (only changes when a new
  // feature type appears adjacent, which is a topology change, not a dim change)
  const nbr = (faceAdj[f.ordinal] ?? [])
    .map((o) => faces[o]?.surfaceType ?? "?")
    .sort()
    .join(",");
  const rev = f.isReversed ? "R" : "F";
  const p   = f.surfaceParams;

  switch (f.surfaceType) {
    case "plane":
      // Normal direction is dimension-stable for axis-aligned planar faces.
      return `P|${qDir((p as PlaneSurfaceParams).normal)}|${rev}|${nbr}`;

    case "cylinder":
      // Axis direction survives resizing; radius excluded by design.
      return `C|${qDir((p as CylinderSurfaceParams).axis)}|${rev}|${nbr}`;

    case "cone": {
      // Semi-angle is usually fixed by the operation (e.g. 45° chamfer).
      const cp = p as ConeSurfaceParams;
      return `K|${qDir(cp.axis)}|${qAngleDeg(cp.semiAngle)}|${rev}|${nbr}`;
    }

    case "sphere":
      return `S|${rev}|${nbr}`;

    case "torus":
      return `T|${rev}|${nbr}`;

    default:
      // B-spline and "other" surfaces have no analytic invariants.
      // Adjacency + orientation is the best we can do.
      return `O|${rev}|${nbr}`;
  }
}

function edgeSig(e: EdgeRecord, faces: FaceRecord[]): string {
  // An edge IS the intersection of two faces. Its signature inherits the
  // stability of its bounding faces' stableIds (already assigned in pass 1).
  const fIds = e.faceOrdinals
    .map((o) => faces[o]?.stableId ?? `!${o}`)
    .sort()
    .join("+");
  return `E|${e.curveType}|${fIds}|${e.convexity}`;
}

function vertexSig(v: VertexRecord, edges: EdgeRecord[]): string {
  const eIds = v.edgeOrdinals
    .map((o) => edges[o]?.stableId ?? `!${o}`)
    .sort()
    .join("+");
  return `V|${eIds}`;
}

// ── Signature store ───────────────────────────────────────────────────────────

// WeakMap: no type pollution on records; entries are GC'd with the record objects.
const _sigStore = new WeakMap<object, string>();

/** Return the raw signature that was used to compute a record's stableId.
 *  Only valid after assignStableIds() has been called on the containing topology. */
export function getStoredSig(record: FaceRecord | EdgeRecord | VertexRecord): string {
  return _sigStore.get(record) ?? "";
}

// ── Disambiguation ────────────────────────────────────────────────────────────

type Sortable = {
  stableId: string | null;
  ordinal:  number;
  centroid?: Vec3;
  area?:     number;
  bbox?:     { xMin: number; yMin: number; zMin: number;
               xMax: number; yMax: number; zMax: number };
};

function centroidOf(r: Sortable): Vec3 {
  if (r.centroid) return r.centroid;
  if (r.bbox)     return {
    x: (r.bbox.xMin + r.bbox.xMax) / 2,
    y: (r.bbox.yMin + r.bbox.yMax) / 2,
    z: (r.bbox.zMin + r.bbox.zMax) / 2,
  };
  return { x: 0, y: 0, z: 0 };
}

/**
 * Groups records by their raw signature. Singletons get a plain hash ID.
 * Collisions are broken deterministically by centroid X→Y→Z then area,
 * then the disambiguation index is appended as `#N`.
 */
function disambiguate<R extends Sortable>(
  records: R[],
  getSig:  (r: R) => string,
  prefix:  string,
): void {
  const buckets = new Map<string, R[]>();
  for (const r of records) {
    const sig = getSig(r);
    _sigStore.set(r, sig);
    const b = buckets.get(sig) ?? [];
    b.push(r);
    buckets.set(sig, b);
  }
  for (const [sig, bucket] of buckets) {
    const base = prefix + fnv1a(sig);
    if (bucket.length === 1) {
      bucket[0]!.stableId = base;
    } else {
      // Deterministic spatial sort to produce stable #N suffixes.
      // WARNING: this order can change if identical features are reordered
      // in the sketch — that is the known Layer-2 collision limitation.
      bucket.sort((a, b) => {
        const ca = centroidOf(a), cb = centroidOf(b);
        if (Math.abs(ca.x - cb.x) > 0.01) return ca.x - cb.x;
        if (Math.abs(ca.y - cb.y) > 0.01) return ca.y - cb.y;
        if (Math.abs(ca.z - cb.z) > 0.01) return ca.z - cb.z;
        return (a.area ?? 0) - (b.area ?? 0);
      });
      bucket.forEach((r, i) => { r.stableId = `${base}#${i}`; });
    }
  }
}

// ── Public: assignStableIds ───────────────────────────────────────────────────

/**
 * Mutates stableId on every record in-place (three ordered passes):
 *   Pass 1 — faces (no upstream dependency)
 *   Pass 2 — edges (use face stableIds from pass 1)
 *   Pass 3 — vertices (use edge stableIds from pass 2)
 *
 * Also stores raw signatures in module-level WeakMap for use by
 * topoNameFromFace() / topoNameFromEdge().
 */
export function assignStableIds(
  faces:    FaceRecord[],
  edges:    EdgeRecord[],
  vertices: VertexRecord[],
): void {
  const faceAdj = buildFaceAdj(edges, faces.length);
  disambiguate(faces,    (f) => faceSig(f, faceAdj, faces), "F");
  disambiguate(edges,    (e) => edgeSig(e, faces),           "E");
  disambiguate(vertices, (v) => vertexSig(v, edges),         "V");
}

// ── Public: resolveRef ────────────────────────────────────────────────────────

export interface ResolvedRef {
  ordinal:    number;
  /** 1.0 = exact stableId match. 0.0 = stale (null return instead, but typed here
   *  for future fuzzy extension that returns a partial confidence score). */
  confidence: 1.0;
}

/**
 * Resolve a persisted TopoName against the current topology record array.
 *
 * MVP: exact stableId match only.
 * Returns null when stale — the caller should surface a "re-select" warning
 * rather than silently falling back to incorrect geometry.
 *
 * TODO (Layer-2 production): add sig-bucket + geometric-proximity fallback.
 * TODO (Layer-1): hybrid OCCT BRepTools_History propagation.
 */
export function resolveRef(
  name:    TopoName,
  records: ReadonlyArray<{ stableId: string | null; ordinal: number }>,
): ResolvedRef | null {
  if (!name.id) return null;
  for (const r of records) {
    if (r.stableId === name.id) return { ordinal: r.ordinal, confidence: 1.0 };
  }
  return null;
}

// ── Public: TopoName builders (called by picker.ts) ───────────────────────────

/**
 * Construct a TopoName descriptor from a FaceRecord.
 * Must be called after assignStableIds() so stableId and _sigStore are populated.
 */
export function topoNameFromFace(f: FaceRecord): TopoName {
  const p = f.surfaceParams;
  return {
    id:  f.stableId ?? "",
    sig: _sigStore.get(f) ?? "",
    hint: {
      centroid: f.centroid,
      normal:   f.normal,
      area:     f.area,
      radius:   p?.type === "cylinder"
                  ? (p as CylinderSurfaceParams).radius
                  : undefined,
    },
  };
}

/**
 * Construct a TopoName descriptor from an EdgeRecord.
 * Must be called after assignStableIds() so stableId and _sigStore are populated.
 */
export function topoNameFromEdge(e: EdgeRecord): TopoName {
  return {
    id:  e.stableId ?? "",
    sig: _sigStore.get(e) ?? "",
    hint: {
      centroid: {
        x: (e.bbox.xMin + e.bbox.xMax) / 2,
        y: (e.bbox.yMin + e.bbox.yMax) / 2,
        z: (e.bbox.zMin + e.bbox.zMax) / 2,
      },
      normal: { x: 0, y: 0, z: 0 },
      area:   e.length,
      radius: e.radius ?? undefined,
    },
  };
}
