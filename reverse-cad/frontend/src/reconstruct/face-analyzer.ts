/**
 * B-Rep face analysis using OCCT topology and geometry APIs.
 *
 * For each face in a TopoDS_Shape we extract:
 *  - Surface type (plane, cylinder, cone, sphere, other)
 *  - Orientation (forward/reversed → outward/inward normal)
 *  - Geometric parameters (normal, radius, axis, height, etc.)
 *
 * Uses BRepAdaptor_Surface for all geometric queries — no triangulation needed.
 */
import type { OpenCascadeInstance, TopoDS_Shape } from "opencascade.js";
import type { BoundBox, ClassifiedFace, Vec3 } from "./types";

type OcAny = OpenCascadeInstance & Record<string, unknown>;

// ── Helpers ───────────────────────────────────────────────────────────────────

function round(v: number, dp = 4): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}

function normalise(v: Vec3): Vec3 {
  const len = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  if (len < 1e-12) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}


// ── Bounding box ──────────────────────────────────────────────────────────────

export function computeBoundingBox(oc: OpenCascadeInstance, shape: TopoDS_Shape): BoundBox {
  const bbox = new oc.Bnd_Box_1();
  oc.BRepBndLib.Add(shape, bbox, /* useTriangulation */ false);

  const pMin = bbox.CornerMin();
  const pMax = bbox.CornerMax();

  const xMin = round(pMin.X()), yMin = round(pMin.Y()), zMin = round(pMin.Z());
  const xMax = round(pMax.X()), yMax = round(pMax.Y()), zMax = round(pMax.Z());

  pMin.delete(); pMax.delete(); bbox.delete();

  return {
    xMin, xMax, yMin, yMax, zMin, zMax,
    width:  round(xMax - xMin),
    depth:  round(yMax - yMin),
    height: round(zMax - zMin),
    cx: round((xMin + xMax) / 2),
    cy: round((yMin + yMax) / 2),
  };
}

// ── Face classification ───────────────────────────────────────────────────────

export function analyzeFaces(
  oc: OpenCascadeInstance,
  shape: TopoDS_Shape,
): ClassifiedFace[] {
  const ocAny = oc as OcAny;
  const result: ClassifiedFace[] = [];

  // Enum constants
  const ST = ocAny.GeomAbs_SurfaceType as Record<string, unknown>;
  const PLANE    = ST.GeomAbs_Plane;
  const CYLINDER = ST.GeomAbs_Cylinder;
  const CONE     = ST.GeomAbs_Cone;
  const SPHERE   = ST.GeomAbs_Sphere;
  const TORUS    = ST.GeomAbs_Torus;

  const ORI = ocAny.TopAbs_Orientation as Record<string, unknown>;
  const REVERSED = ORI.TopAbs_REVERSED;

  const FACE_ENUM  = (oc.TopAbs_ShapeEnum as unknown as Record<string, unknown>).TopAbs_FACE;
  const SHAPE_ENUM = (oc.TopAbs_ShapeEnum as unknown as Record<string, unknown>).TopAbs_SHAPE;

  const explorer = new oc.TopExp_Explorer_2(
    shape,
    FACE_ENUM as never,
    SHAPE_ENUM as never,
  );

  let faceIndex = 0;

  for (; explorer.More(); explorer.Next()) {
    const topoFace = oc.TopoDS.Face_1(explorer.Current());
    const adaptor  = new oc.BRepAdaptor_Surface_2(topoFace, true);

    const surfTypeRaw = adaptor.GetType();
    const isReversed  = topoFace.Orientation_1() === (REVERSED as never);

    let face: ClassifiedFace = { faceIndex, surfaceClass: "other", isReversed };

    if (surfTypeRaw === PLANE) {
      face = classifyPlane(adaptor, isReversed, faceIndex);
    } else if (surfTypeRaw === CYLINDER) {
      face = classifyCylinder(adaptor, isReversed, faceIndex);
    } else if (surfTypeRaw === CONE) {
      face = { ...face, surfaceClass: "cone" };
    } else if (surfTypeRaw === SPHERE) {
      face = { ...face, surfaceClass: "sphere" };
    } else if (surfTypeRaw === TORUS) {
      face = { ...face, surfaceClass: "torus" };
    } else {
      face = { ...face, surfaceClass: "other" };
    }

    result.push(face);

    adaptor.delete();
    topoFace.delete();
    faceIndex++;
  }

  explorer.delete();
  return result;
}

// ── Per-surface classifiers ───────────────────────────────────────────────────

function classifyPlane(
  adaptor: { Plane(): { Axis(): { Direction(): { X(): number; Y(): number; Z(): number }; Location(): { X(): number; Y(): number; Z(): number } }; delete(): void }; delete(): void },
  isReversed: boolean,
  faceIndex: number,
): ClassifiedFace {
  const plane  = (adaptor as unknown as { Plane(): { Axis(): { Direction(): { X(): number; Y(): number; Z(): number }; Location(): { X(): number; Y(): number; Z(): number } }; delete(): void } }).Plane();
  const ax     = plane.Axis();
  const dir    = ax.Direction();
  const loc    = ax.Location();

  const rawN: Vec3 = { x: dir.X(), y: dir.Y(), z: dir.Z() };
  // If reversed, the outward normal is flipped
  const sign  = isReversed ? -1 : 1;
  const normal = normalise({ x: sign * rawN.x, y: sign * rawN.y, z: sign * rawN.z });
  const planeDist = round(normal.x * loc.X() + normal.y * loc.Y() + normal.z * loc.Z());

  plane.delete();

  return {
    faceIndex,
    surfaceClass: "plane",
    isReversed,
    normal: { x: round(normal.x), y: round(normal.y), z: round(normal.z) },
    planeDist,
  };
}

function classifyCylinder(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adaptor: any,
  isReversed: boolean,
  faceIndex: number,
): ClassifiedFace {
  const cyl = adaptor.Cylinder() as {
    Axis(): { Direction(): { X(): number; Y(): number; Z(): number } };
    Location(): { X(): number; Y(): number; Z(): number };
    Radius(): number;
    delete(): void;
  };

  const axDir = cyl.Axis().Direction();
  const axLoc = cyl.Location();
  const radius = round(cyl.Radius());
  cyl.delete();

  // V parameter runs along the cylinder axis.
  // FirstVParameter → vMin (starting height), LastVParameter → vMax (ending height)
  const vMin: number = adaptor.FirstVParameter();
  const vMax: number = adaptor.LastVParameter();
  const height = round(Math.abs(vMax - vMin));

  // Raw axis direction (may point ±Z)
  let axis: Vec3 = normalise({ x: axDir.X(), y: axDir.Y(), z: axDir.Z() });

  // Ensure z component is positive for consistent orientation
  if (axis.z < 0) {
    axis = { x: -axis.x, y: -axis.y, z: -axis.z };
  }

  // Base center = axisOrigin + axis * min(vMin, vMax)
  const vStart = Math.min(vMin, vMax);
  const origin: Vec3 = {
    x: round(axLoc.X() + axis.x * vStart),
    y: round(axLoc.Y() + axis.y * vStart),
    z: round(axLoc.Z() + axis.z * vStart),
  };

  const isZAligned = Math.abs(axis.z) > 0.95;

  // REVERSED orientation → the face normal points inward = hole interior wall
  const cylIsHole = isReversed;

  return {
    faceIndex,
    surfaceClass: "cylinder",
    isReversed,
    cylAxis:        { x: round(axis.x),   y: round(axis.y),   z: round(axis.z) },
    cylOrigin:      origin,
    cylRadius:      radius,
    cylHeight:      height,
    cylIsHole,
    cylIsZAligned:  isZAligned,
  };
}
