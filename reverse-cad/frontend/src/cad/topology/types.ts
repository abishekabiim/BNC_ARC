export type Vec3 = { x: number; y: number; z: number };

export type SurfaceType =
  | "plane" | "cylinder" | "cone" | "sphere"
  | "torus" | "bspline" | "other";

export type CurveType =
  | "line" | "circle" | "ellipse" | "hyperbola" | "parabola"
  | "bspline" | "bezier" | "other";

export type Convexity = "convex" | "concave" | "smooth" | "seam";

// ── Geometry primitives ───────────────────────────────────────────────────────

export interface BBox {
  xMin: number; yMin: number; zMin: number;
  xMax: number; yMax: number; zMax: number;
}

export interface UVBounds {
  uMin: number; uMax: number;
  vMin: number; vMax: number;
}

// ── Surface params ────────────────────────────────────────────────────────────

export interface PlaneSurfaceParams {
  type:   "plane";
  normal: Vec3;
  d:      number;
}
export interface CylinderSurfaceParams {
  type:       "cylinder";
  axis:       Vec3;
  radius:     number;
  axisOrigin: Vec3;
}
export interface ConeSurfaceParams {
  type:       "cone";
  axis:       Vec3;
  semiAngle:  number;
  apex:       Vec3;
  baseRadius: number;
  topRadius:  number;
}
export interface SphereSurfaceParams {
  type:   "sphere";
  center: Vec3;
  radius: number;
}
export type SurfaceParams =
  | PlaneSurfaceParams | CylinderSurfaceParams
  | ConeSurfaceParams  | SphereSurfaceParams | null;

// ── Topology records ──────────────────────────────────────────────────────────

export interface FaceRecord {
  ordinal:       number;
  stableId:      string | null;
  bodyIndex:     number;
  bodyName:      string | null;
  triangleStart: number;
  triangleEnd:   number;
  surfaceType:   SurfaceType;
  surfaceParams: SurfaceParams;
  area:          number;
  centroid:      Vec3;
  normal:        Vec3;
  bbox:          BBox;
  uvBounds:      UVBounds;
  isDegenerate:  boolean;
  isReversed:    boolean;
}

export interface EdgeRecord {
  ordinal:       number;
  stableId:      string | null;
  faceOrdinals:  number[];
  curveType:     CurveType;
  length:        number;
  radius:        number | null;
  convexity:     Convexity;
  dihedralAngle: number;
  polyline:      Vec3[];
  isClosed:      boolean;
  isSeam:        boolean;
  isDegenerate:  boolean;
  bbox:          BBox;
}

export interface VertexRecord {
  ordinal:      number;
  stableId:     string | null;
  position:     Vec3;
  edgeOrdinals: number[];
}

export interface BodyRecord {
  index:       number;
  name:        string | null;
  volume:      number;
  surfaceArea: number;
  bbox:        BBox;
  faceCount:   number;
  edgeCount:   number;
  vertexCount: number;
}

export interface TopologyMap {
  meshId:            number;
  faces:             FaceRecord[];
  edges:             EdgeRecord[];
  vertices:          VertexRecord[];
  bodies:            BodyRecord[];
  faceIndexBuffer:   Uint32Array;
  edgeSegmentBuffer: Uint32Array;
  /**
   * The edges where two faces still meet at an angle — measured on the solid (the `convexity`
   * of an EdgeRecord cannot say this for a fillet, a torus or a loft). `count` of `total`
   * edges; `at`: the middles of the first few; `threadForm`: sharp edges of a thread's form, left
   * as they are and not in `count`. Absent when it was not worked out.
   */
  sharp?: { count: number; total: number; at: Vec3[]; room?: number | null; threadForm?: number };
  /**
   * The solid's bounding box worked out on its surfaces, not its triangles - exact where it ends
   * in a curve, which the triangles (and every other box here) fall short of by up to the mesh's
   * chord error. It costs seconds on a part full of blends, so it is only there when it was asked
   * for (OcctOps.exactBoxNext): a direct fix of an overall size asks.
   */
  exactBox?: BBox;
}

/**
 * Persistent reference to a topological entity. Stored in feature IR nodes
 * so that fillets/chamfers/sketch-on-face survive parametric regeneration.
 * Produced by topoNameFromFace() / topoNameFromEdge() in topo-naming.ts
 * after assignStableIds() has populated stableId on all records.
 */
export interface TopoName {
  /** Hashed stableId — primary key for exact resolution via resolveRef(). */
  id:   string;
  /** Raw signature string — reserved for future fuzzy-bucket fallback. */
  sig:  string;
  /** Geometric hint used as fallback when exact stableId match fails. */
  hint: {
    centroid: Vec3;
    normal:   Vec3;
    area:     number;
    radius?:  number;
  };
}

export interface EntityRef {
  kind:     "face" | "edge" | "vertex";
  ordinal:  number;
  stableId: string | null;
  meshId:   number;
  /** Populated after assignStableIds() runs; used to persist selections into
   *  feature IR nodes for filletEdges / chamferEdges / sketchOnFace. */
  name?:    TopoName;
}

/**
 * The only legal decoder of faceIndexBuffer entries.
 * faceIndexBuffer[triangleIndex] = (bodyIndex << 16) | faceOrdinal
 */
export function unpackFaceRef(packed: number): { bodyIndex: number; faceOrdinal: number } {
  return { bodyIndex: packed >>> 16, faceOrdinal: packed & 0xffff };
}
