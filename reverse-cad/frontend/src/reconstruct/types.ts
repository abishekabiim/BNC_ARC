/**
 * Types for Phase 2: STEP → Parametric Reconstruction.
 *
 * The pipeline:
 *   STEP bytes
 *   → OCCT topology explorer        (face enumeration)
 *   → ClassifiedFace[]              (per-face geometry)
 *   → Feature[]                     (grouped features)
 *   → DSL string                    (editable source)
 */

// ── Raw face analysis ────────────────────────────────────────────────────────

export type SurfaceClass =
  | "plane"
  | "cylinder"
  | "cone"
  | "sphere"
  | "torus"
  | "other";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Per-face result from face-analyzer. */
export interface ClassifiedFace {
  faceIndex: number;
  surfaceClass: SurfaceClass;
  isReversed: boolean; // TopAbs_REVERSED → normal points inward

  // Planar faces
  normal?: Vec3;       // outward face normal (already accounts for isReversed)
  planeDist?: number;  // signed distance along normal from world origin

  // Cylindrical / conical faces
  cylAxis?: Vec3;        // unit vector along cylinder axis (Z component positive)
  cylOrigin?: Vec3;      // point on the axis at the base (vMin end)
  cylRadius?: number;
  cylHeight?: number;    // vMax − vMin along axis
  cylIsHole?: boolean;   // true = reversed (hole), false = forward (boss/shaft)
  cylIsZAligned?: boolean; // |axis.z| > 0.95
}

// ── Shape bounding box ───────────────────────────────────────────────────────

export interface BoundBox {
  xMin: number; xMax: number;
  yMin: number; yMax: number;
  zMin: number; zMax: number;
  /** xMax − xMin */  width:  number;
  /** yMax − yMin */  depth:  number;
  /** zMax − zMin */  height: number;
  /** (xMin + xMax) / 2 */ cx: number;
  /** (yMin + yMax) / 2 */ cy: number;
}

// ── Features ─────────────────────────────────────────────────────────────────

export interface BoxFeature {
  kind: "box";
  width: number;
  depth: number;
  height: number;
  /** Box center X */  cx: number;
  /** Box center Y */  cy: number;
  /** Base (bottom) Z */ z0: number;
}

export interface CylinderFeature {
  kind: "cylinder"; // positive — union'd into base
  radius: number;
  height: number;
  cx: number; // axis X
  cy: number; // axis Y
  z0: number; // base Z
}

export interface HoleFeature {
  kind: "hole"; // negative — subtract from base
  radius: number;
  depth: number;
  cx: number;
  cy: number;
  z0: number;        // top (entry) Z
  throughHole: boolean;
}

export type Feature = BoxFeature | CylinderFeature | HoleFeature;

// ── Reconstruction result ────────────────────────────────────────────────────

export interface ReconstructResult {
  features: Feature[];
  dsl: string;
  faceCount: number;
  planeFaceCount: number;
  cylFaceCount: number;
  otherFaceCount: number;
  boundingBox: BoundBox;
  warnings: string[];
}
