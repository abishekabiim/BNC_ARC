/**
 * Geometry domain types — kernel-agnostic. These describe WHAT we extract,
 * never HOW OCCT represents it. The occt/ layer maps OCCT objects into these.
 * All linear values are in millimetres (STEP unit context normalised on import).
 */

export type Vec3 = [number, number, number];

export interface AABB {
  min: Vec3;
  max: Vec3;
  /** convenience: max - min */
  size: Vec3;
}

/** OCCT GeomAbs_SurfaceType, normalised to our vocabulary. */
export type SurfaceType =
  | "plane"
  | "cylinder"
  | "cone"
  | "sphere"
  | "torus"
  | "bezier"
  | "bspline"
  | "revolution"
  | "extrusion"
  | "offset"
  | "other";

/** Discriminated union of surface-specific parameters. */
export type SurfaceParams =
  | { kind: "plane"; origin: Vec3; normal: Vec3 }
  | { kind: "cylinder"; origin: Vec3; axis: Vec3; radius: number }
  | { kind: "cone"; apex: Vec3; axis: Vec3; refRadius: number; semiAngleRad: number }
  | { kind: "sphere"; center: Vec3; radius: number }
  | { kind: "torus"; center: Vec3; axis: Vec3; majorRadius: number; minorRadius: number }
  | { kind: "other"; surfaceType: SurfaceType };

export type Orientation = "forward" | "reversed";

export interface FaceRecord {
  /** Stable index within this analysis (construction-order). */
  id: number;
  surfaceType: SurfaceType;
  orientation: Orientation;
  /** Surface area in mm². */
  area: number;
  bbox: AABB;
  /** Number of bounding edges (outer + inner wires). */
  edgeCount: number;
  /** Number of wires (1 = simple; >1 = face has holes). */
  wireCount: number;
  params: SurfaceParams;
  /** True if the underlying surface is periodic/closed in U or V (e.g. full cylinder). */
  closed: { u: boolean; v: boolean };
}
