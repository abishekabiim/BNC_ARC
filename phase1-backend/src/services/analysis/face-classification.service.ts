import type { FaceRecord, SurfaceType } from "../../domain/types/geometry.js";
import type { FaceAccessor } from "../occt/kernel.types.js";

/**
 * Face classification = turn a raw OCCT face into a typed FaceRecord.
 *
 * Phase 1: classification is geometric (surface type + parameters), delegated to
 * the kernel's FaceAccessor which reads BRepAdaptor_Surface. This service adds
 * the kernel-agnostic concerns: normalisation, histogram building, and a hook
 * point for future semantic classification (hole-wall vs outer-wall etc.).
 */
export class FaceClassificationService {
  classify(face: FaceAccessor): FaceRecord {
    const record = face.classify();
    return this.normalise(record);
  }

  /** Build a zeroed histogram, then count classified faces into it. */
  emptyHistogram(): Record<SurfaceType, number> {
    return {
      plane: 0,
      cylinder: 0,
      cone: 0,
      sphere: 0,
      torus: 0,
      bezier: 0,
      bspline: 0,
      revolution: 0,
      extrusion: 0,
      offset: 0,
      other: 0,
    };
  }

  /** Defensive rounding so the JSON is clean and diff-stable. */
  private normalise(r: FaceRecord): FaceRecord {
    return {
      ...r,
      area: round(r.area, 6),
      bbox: {
        min: round3(r.bbox.min),
        max: round3(r.bbox.max),
        size: round3(r.bbox.size),
      },
      params: roundParams(r.params),
    };
  }
}

function round(n: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}
function round3(v: readonly [number, number, number]): [number, number, number] {
  return [round(v[0], 6), round(v[1], 6), round(v[2], 6)];
}
function roundParams(p: FaceRecord["params"]): FaceRecord["params"] {
  switch (p.kind) {
    case "plane":
      return { ...p, origin: round3(p.origin), normal: round3(p.normal) };
    case "cylinder":
      return { ...p, origin: round3(p.origin), axis: round3(p.axis), radius: round(p.radius, 6) };
    case "cone":
      return {
        ...p,
        apex: round3(p.apex),
        axis: round3(p.axis),
        refRadius: round(p.refRadius, 6),
        semiAngleRad: round(p.semiAngleRad, 8),
      };
    case "sphere":
      return { ...p, center: round3(p.center), radius: round(p.radius, 6) };
    case "torus":
      return {
        ...p,
        center: round3(p.center),
        axis: round3(p.axis),
        majorRadius: round(p.majorRadius, 6),
        minorRadius: round(p.minorRadius, 6),
      };
    default:
      return p;
  }
}

export const faceClassificationService = new FaceClassificationService();
