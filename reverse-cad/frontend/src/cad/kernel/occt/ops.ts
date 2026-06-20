import * as THREE from "three";
import type { OpenCascadeInstance, TopoDS_Shape } from "opencascade.js";
import { createZip } from "../../../lib/zip";
import type { MeshResult } from "../types";
import type { SketchDef, SketchSegment, SketchPlane } from "../../dsl";
import type {
  FaceRecord, EdgeRecord, VertexRecord, BodyRecord,
  TopologyMap, SurfaceType, SurfaceParams, Vec3, BBox, UVBounds, CurveType, Convexity,
  TopoName,
} from "../../topology/types";
import { assignStableIds, resolveRef } from "../../topology/topo-naming";
import {
  parseStl as parseMeshStl,
  weldMesh,
  segmentPlanarRegions,
  segmentCurvedRegions,
  extractRegionLoops,
  fitCylinder,
  fitSphere,
  makeOrthonormalFrame,
  type WeldedMesh,
  type CylinderFit,
  type SphereFit,
} from "./mesh-to-brep";

/**
 * Pure OpenCascade geometry operations over a loaded OCCT (WASM) instance.
 *
 * Environment-agnostic — no WASM loading here. All operations are synchronous
 * once the oc instance is provided.
 *
 * Handle type = TopoDS_Shape. Conventions: mm, Z up.
 * - box: centred X/Y, base at z=0
 * - cylinder/cone: axis +Z, base at z=0
 * - sphere: centred at origin
 */

const LIN_DEFLECTION = 0.1;
const ANG_DEFLECTION = 0.4;

let meshIdCounter = 0;

interface Deletable {
  delete(): void;
}


// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OcAny = OpenCascadeInstance & Record<string, any>;

/**
 * Compute the outward surface normal at a world-space point on a face using
 * only the analytical surface parameters stored in the FaceRecord.
 * Returns {0,0,0} for surface types with no analytical formula (bspline, etc.).
 */
function computeFaceNormalAtPoint(face: FaceRecord, pt: Vec3): Vec3 {
  const sp = face.surfaceParams;
  if (!sp) return { x: 0, y: 0, z: 0 };

  let nx: number, ny: number, nz: number;

  if (sp.type === "plane") {
    nx = sp.normal.x; ny = sp.normal.y; nz = sp.normal.z;
  } else if (sp.type === "cylinder") {
    const a = sp.axis, o = sp.axisOrigin;
    const t  = (pt.x - o.x) * a.x + (pt.y - o.y) * a.y + (pt.z - o.z) * a.z;
    const rx = pt.x - (o.x + t * a.x);
    const ry = pt.y - (o.y + t * a.y);
    const rz = pt.z - (o.z + t * a.z);
    const rl = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
    nx = rx / rl; ny = ry / rl; nz = rz / rl;
  } else if (sp.type === "cone") {
    const a = sp.axis, ap = sp.apex, alpha = sp.semiAngle;
    const dx = pt.x - ap.x, dy = pt.y - ap.y, dz = pt.z - ap.z;
    const t  = dx * a.x + dy * a.y + dz * a.z;
    const rx = dx - t * a.x, ry = dy - t * a.y, rz = dz - t * a.z;
    const rl = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
    const ca = Math.cos(alpha), sa = Math.sin(alpha);
    const ux = (rx / rl) * ca - a.x * sa;
    const uy = (ry / rl) * ca - a.y * sa;
    const uz = (rz / rl) * ca - a.z * sa;
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    nx = ux / ul; ny = uy / ul; nz = uz / ul;
  } else if (sp.type === "sphere") {
    const c = sp.center;
    const dx = pt.x - c.x, dy = pt.y - c.y, dz = pt.z - c.z;
    const rl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    nx = dx / rl; ny = dy / rl; nz = dz / rl;
  } else {
    return { x: 0, y: 0, z: 0 };
  }

  return face.isReversed
    ? { x: -nx, y: -ny, z: -nz }
    : { x:  nx, y:  ny, z:  nz };
}

export class OcctOps {
  private garbage: Deletable[] = [];
  private readonly meshPurpose: unknown;
  /** True after a fromStlToStep call that used the faceted-compound fallback. */
  lastConversionFaceted = false;

  constructor(readonly oc: OpenCascadeInstance) {
    const mp = (oc as unknown as { Poly_MeshPurpose?: Record<string, unknown> }).Poly_MeshPurpose;
    this.meshPurpose = mp?.Poly_MeshPurpose_NONE ?? mp?.Poly_MeshPurpose_Calculation ?? 0;
  }

  private track<T extends Deletable>(o: T): T {
    this.garbage.push(o);
    return o;
  }

  /* ------------------------------ primitives ------------------------------ */

  box(width: number, depth: number, height: number): TopoDS_Shape {
    const oc = this.oc;
    const maker = this.track(new oc.BRepPrimAPI_MakeBox_2(width, depth, height));
    const shape = this.track(maker.Shape());
    return this.applyTrsf(shape, this.translation(-width / 2, -depth / 2, 0));
  }

  cylinder(height: number, rBottom: number, rTop: number): TopoDS_Shape {
    const oc = this.oc;
    if (Math.abs(rBottom - rTop) < 1e-9) {
      const maker = this.track(new oc.BRepPrimAPI_MakeCylinder_1(rBottom, height));
      return this.track(maker.Shape());
    }
    const maker = this.track(new oc.BRepPrimAPI_MakeCone_1(rBottom, rTop, height));
    return this.track(maker.Shape());
  }

  sphere(radius: number): TopoDS_Shape {
    const maker = this.track(new this.oc.BRepPrimAPI_MakeSphere_1(radius));
    return this.track(maker.Shape());
  }

  /* ------------------------------- booleans ------------------------------- */

  union(a: TopoDS_Shape, b: TopoDS_Shape): TopoDS_Shape {
    const oc = this.oc;
    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Fuse_3(a, b, range));
      op.Build(this.track(new oc.Message_ProgressRange_1()));
      if (op.IsDone()) return this.track(op.Shape());
    } catch { /* fall through to fuzzy retry */ }

    // Retry with a small fuzzy tolerance — absorbs near-coincident faces that
    // make the exact boolean fail.
    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Fuse_3(a, b, range));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const opAny = op as unknown as Record<string, any>;
      if (typeof opAny.SetFuzzyValue === "function") {
        opAny.SetFuzzyValue(1e-4);
        op.Build(this.track(new oc.Message_ProgressRange_1()));
        if (op.IsDone()) return this.track(op.Shape());
      }
    } catch { /* fall through to identity fallback */ }

    console.warn(
      "Union failed — shapes may be non-manifold, degenerate, or invalid. Returning first operand unchanged.",
    );
    return a;
  }

  subtract(a: TopoDS_Shape, b: TopoDS_Shape): TopoDS_Shape {
    const oc = this.oc;
    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Cut_3(a, b, range));
      op.Build(this.track(new oc.Message_ProgressRange_1()));
      if (op.IsDone()) return this.track(op.Shape());
    } catch { /* fall through to fuzzy retry */ }

    // Retry with a small fuzzy tolerance — absorbs near-coincident faces that
    // make the exact cut fail (common when a rotated cylinder tool grazes a
    // target face tangentially, e.g. a bore through a curved wall).
    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Cut_3(a, b, range));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const opAny = op as unknown as Record<string, any>;
      if (typeof opAny.SetFuzzyValue === "function") {
        opAny.SetFuzzyValue(1e-4);
        op.Build(this.track(new oc.Message_ProgressRange_1()));
        if (op.IsDone()) return this.track(op.Shape());
      }
    } catch { /* fall through to identity fallback */ }

    console.warn(
      "Subtract failed — tool shape may not intersect target or topology is invalid. Returning uncut target unchanged.",
    );
    return a;
  }

  /* ------------------------------ transforms ------------------------------ */

  translate(shape: TopoDS_Shape, x: number, y: number, z: number): TopoDS_Shape {
    return this.applyTrsf(shape, this.translation(x, y, z));
  }

  rotate(shape: TopoDS_Shape, axis: "x" | "y" | "z", deg: number): TopoDS_Shape {
    const oc = this.oc;
    const rad = (deg * Math.PI) / 180;
    const origin = this.track(new oc.gp_Pnt_3(0, 0, 0));
    const dir = this.track(
      new oc.gp_Dir_4(axis === "x" ? 1 : 0, axis === "y" ? 1 : 0, axis === "z" ? 1 : 0),
    );
    const ax1 = this.track(new oc.gp_Ax1_2(origin, dir));
    const trsf = this.track(new oc.gp_Trsf_1());
    trsf.SetRotation_1(ax1, rad);
    return this.applyTrsf(shape, trsf);
  }

  /* ----------------------------- fillet / chamfer ------------------------- */

  private tryFillet(shape: TopoDS_Shape, radius: number): TopoDS_Shape | null {
    const oc = this.oc as OcAny;
    try {
      const maker = this.track(
        new oc.BRepFilletAPI_MakeFillet(shape, oc.ChFi3d_FilletShape.ChFi3d_Rational as never),
      );
      const explorer = this.track(
        new oc.TopExp_Explorer_2(
          shape,
          oc.TopAbs_ShapeEnum.TopAbs_EDGE as never,
          oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
        ),
      );
      for (; explorer.More(); explorer.Next()) {
        const edge = oc.TopoDS.Edge_1(explorer.Current());
        maker.Add_2(radius, edge);
        edge.delete();
      }
      maker.Build(this.track(new oc.Message_ProgressRange_1()));
      if (maker.IsDone()) return this.track(maker.Shape());
    } catch { /* fall through */ }
    return null;
  }

  fillet(shape: TopoDS_Shape, radius: number): TopoDS_Shape {
    for (const r of [radius, radius * 0.5, radius * 0.25]) {
      const result = this.tryFillet(shape, r);
      if (result) return result;
    }
    console.warn(`Fillet r=${radius} failed at all fallback radii — returning unfilleted solid.`);
    return shape;
  }

  private tryChamfer(shape: TopoDS_Shape, distance: number): TopoDS_Shape | null {
    const oc = this.oc as OcAny;
    try {
      const maker = this.track(new oc.BRepFilletAPI_MakeChamfer(shape));
      const explorer = this.track(
        new oc.TopExp_Explorer_2(
          shape,
          oc.TopAbs_ShapeEnum.TopAbs_EDGE as never,
          oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
        ),
      );
      for (; explorer.More(); explorer.Next()) {
        const edge = oc.TopoDS.Edge_1(explorer.Current());
        maker.Add_2(distance, edge);
        edge.delete();
      }
      maker.Build(this.track(new oc.Message_ProgressRange_1()));
      if (maker.IsDone()) return this.track(maker.Shape());
    } catch { /* fall through */ }
    return null;
  }

  chamfer(shape: TopoDS_Shape, distance: number): TopoDS_Shape {
    for (const d of [distance, distance * 0.5, distance * 0.25]) {
      const result = this.tryChamfer(shape, d);
      if (result) return result;
    }
    console.warn(`Chamfer d=${distance} failed at all fallback distances — returning unchamfered solid.`);
    return shape;
  }

  /* -------------------- selective fillet / chamfer by TopoName refs ------- */

  /**
   * Fillet only the edges named by `refs`. Resolves each TopoName against the
   * topology extracted from `shape`, then runs BRepFilletAPI_MakeFillet on
   * exactly those edges.
   *
   * Falls back to all-edges fillet when every ref is stale, so callers always
   * get a usable result (with a console warning).
   *
   * Performance note: calls this.toMesh(shape) internally to get a TopologyMap
   * with populated stableIds. The tessellation cost is accepted for the MVP.
   * TODO: factor out extractTopologyOnly() to avoid building a Three.js mesh.
   */
  filletEdges(shape: TopoDS_Shape, refs: TopoName[], radius: number): TopoDS_Shape {
    const targetOrdinals = this._resolveEdgeOrdinals(shape, refs, "fillet");
    if (targetOrdinals.size === 0) return this.fillet(shape, radius);
    return this._tryFilletByOrdinals(shape, targetOrdinals, radius);
  }

  /**
   * Chamfer only the edges named by `refs`. Same resolution logic as filletEdges.
   */
  chamferEdges(shape: TopoDS_Shape, refs: TopoName[], distance: number): TopoDS_Shape {
    const targetOrdinals = this._resolveEdgeOrdinals(shape, refs, "chamfer");
    if (targetOrdinals.size === 0) return this.chamfer(shape, distance);
    return this._tryChamferByOrdinals(shape, targetOrdinals, distance);
  }

  /**
   * Resolve a list of TopoNames to edge ordinals on the given shape.
   * Logs a warning for each stale ref and returns the set of matched ordinals.
   * If all refs are stale, returns an empty set (caller falls back to all-edges).
   */
  private _resolveEdgeOrdinals(
    shape:   TopoDS_Shape,
    refs:    TopoName[],
    opName:  string,
  ): Set<number> {
    const { topologyMap } = this.toMesh(shape);
    const targetOrdinals  = new Set<number>();
    for (const name of refs) {
      const resolved = resolveRef(name, topologyMap.edges);
      if (resolved) {
        targetOrdinals.add(resolved.ordinal);
      } else {
        console.warn(
          `[topo-naming] ${opName}: stale edge ref ${name.id} — ` +
          "edge was not found in regenerated topology. Re-select in the feature panel.",
        );
      }
    }
    if (targetOrdinals.size === 0) {
      console.warn(`[topo-naming] ${opName}: all edge refs stale — falling back to all-edges operation.`);
    }
    return targetOrdinals;
  }

  /**
   * Run BRepFilletAPI_MakeFillet on the edges whose deduplication ordinals are
   * in targetOrdinals. The edge exploration order mirrors extractEdges() exactly
   * (TopExp_Explorer_2 + HashCode deduplication) so ordinal N here maps to the
   * same TopoDS_Edge as ordinal N in the TopologyMap.
   */
  private _tryFilletByOrdinals(
    shape:           TopoDS_Shape,
    targetOrdinals:  Set<number>,
    radius:          number,
  ): TopoDS_Shape {
    const oc   = this.oc as OcAny;
    const HMAX = 0x3fffffff;

    for (const r of [radius, radius * 0.5, radius * 0.25]) {
      try {
        const maker = this.track(
          new oc.BRepFilletAPI_MakeFillet(shape, oc.ChFi3d_FilletShape.ChFi3d_Rational as never),
        );
        const seen     = new Set<number>();
        const explorer = this.track(
          new oc.TopExp_Explorer_2(
            shape,
            oc.TopAbs_ShapeEnum.TopAbs_EDGE as never,
            oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
          ),
        );
        let ordinal = 0;
        for (; explorer.More(); explorer.Next()) {
          const edge = oc.TopoDS.Edge_1(explorer.Current());
          let hash = -1;
          try { hash = (edge as unknown as OcAny).HashCode(HMAX) as number; } catch { /* hash stays -1 */ }
          if (hash !== -1 && seen.has(hash)) { edge.delete(); continue; }
          if (hash !== -1) seen.add(hash);

          if (targetOrdinals.has(ordinal)) maker.Add_2(r, edge);
          edge.delete();
          ordinal++;
        }
        maker.Build(this.track(new oc.Message_ProgressRange_1()));
        if (maker.IsDone()) return this.track(maker.Shape());
      } catch { /* try smaller radius */ }
    }
    console.warn(`[topo-naming] selective fillet r=${radius} failed at all fallback radii — returning unfilleted shape.`);
    return shape;
  }

  /**
   * Run BRepFilletAPI_MakeChamfer on the edges whose deduplication ordinals are
   * in targetOrdinals. Mirrors _tryFilletByOrdinals exactly.
   */
  private _tryChamferByOrdinals(
    shape:          TopoDS_Shape,
    targetOrdinals: Set<number>,
    distance:       number,
  ): TopoDS_Shape {
    const oc   = this.oc as OcAny;
    const HMAX = 0x3fffffff;

    for (const d of [distance, distance * 0.5, distance * 0.25]) {
      try {
        const maker    = this.track(new oc.BRepFilletAPI_MakeChamfer(shape));
        const seen     = new Set<number>();
        const explorer = this.track(
          new oc.TopExp_Explorer_2(
            shape,
            oc.TopAbs_ShapeEnum.TopAbs_EDGE as never,
            oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
          ),
        );
        let ordinal = 0;
        for (; explorer.More(); explorer.Next()) {
          const edge = oc.TopoDS.Edge_1(explorer.Current());
          let hash = -1;
          try { hash = (edge as unknown as OcAny).HashCode(HMAX) as number; } catch { /* hash stays -1 */ }
          if (hash !== -1 && seen.has(hash)) { edge.delete(); continue; }
          if (hash !== -1) seen.add(hash);

          if (targetOrdinals.has(ordinal)) maker.Add_2(d, edge);
          edge.delete();
          ordinal++;
        }
        maker.Build(this.track(new oc.Message_ProgressRange_1()));
        if (maker.IsDone()) return this.track(maker.Shape());
      } catch { /* try smaller distance */ }
    }
    console.warn(`[topo-naming] selective chamfer d=${distance} failed at all fallback distances — returning unchamfered shape.`);
    return shape;
  }

  /* ----------------------------- pattern / mirror ------------------------- */

  linearPattern(
    shape: TopoDS_Shape,
    count: number,
    dx: number,
    dy: number,
    dz: number,
  ): TopoDS_Shape {
    if (count <= 1) return shape;
    let result = shape;
    for (let i = 1; i < count; i++) {
      const copy = this.translate(shape, dx * i, dy * i, dz * i);
      result = this.union(result, copy);
    }
    return result;
  }

  circularPattern(shape: TopoDS_Shape, count: number, totalAngle: number): TopoDS_Shape {
    if (count <= 1) return shape;
    let result = shape;
    const step = totalAngle / count;
    for (let i = 1; i < count; i++) {
      const copy = this.rotate(shape, "z", step * i);
      result = this.union(result, copy);
    }
    return result;
  }

  mirror(shape: TopoDS_Shape, plane: "xy" | "xz" | "yz"): TopoDS_Shape {
    const oc = this.oc;
    const origin = this.track(new oc.gp_Pnt_3(0, 0, 0));
    // Mirror about a plane: SetMirror_3(gp_Ax2) mirrors about the XY plane of the Ax2 frame.
    // The Ax2 main direction (N) is the plane's NORMAL, so set N = axis perpendicular to the mirror plane.
    let nx = 0, ny = 0, nz = 0;
    let vx = 0, vy = 0, vz = 0; // X direction of Ax2
    if (plane === "xy") { nz = 1; vx = 1; }       // normal = Z → XY plane
    else if (plane === "xz") { ny = 1; vx = 1; }  // normal = Y → XZ plane
    else { nx = 1; vy = 1; }                       // normal = X → YZ plane

    const nDir = this.track(new oc.gp_Dir_4(nx, ny, nz));
    const vDir = this.track(new oc.gp_Dir_4(vx, vy, vz));
    const ax2  = this.track(new oc.gp_Ax2_2(origin, nDir, vDir));
    const trsf = this.track(new oc.gp_Trsf_1());
    trsf.SetMirror_3(ax2);
    return this.applyTrsf(shape, trsf);
  }

  /* ----------------------------- extrude / revolve ------------------------ */

  extrude(sketchDef: SketchDef, depth: number): TopoDS_Shape {
    const oc = this.oc as OcAny;
    const face = this.buildSketchFace(sketchDef);
    const extDir = this.sketchNormal(sketchDef.plane);
    const vec = this.track(new oc.gp_Vec_4(extDir[0] * depth, extDir[1] * depth, extDir[2] * depth));
    const prism = this.track(new oc.BRepPrimAPI_MakePrism_1(face, vec, false, true));
    prism.Build(this.track(new oc.Message_ProgressRange_1()));
    return this.track(prism.Shape());
  }

  revolve(sketchDef: SketchDef, angleDeg: number): TopoDS_Shape {
    const oc = this.oc as OcAny;
    const face = this.buildSketchFace(sketchDef);
    const origin = this.track(new oc.gp_Pnt_3(0, 0, 0));
    // Revolve around Z axis always (profiles in XY or XZ make sense for Z-revol)
    const zDir = this.track(new oc.gp_Dir_4(0, 0, 1));
    const ax1 = this.track(new oc.gp_Ax1_2(origin, zDir));
    const angleRad = (angleDeg * Math.PI) / 180;
    const revol = this.track(new oc.BRepPrimAPI_MakeRevol_1(face, ax1, angleRad, false));
    revol.Build(this.track(new oc.Message_ProgressRange_1()));
    return this.track(revol.Shape());
  }

  loft(sketchDefs: SketchDef[]): TopoDS_Shape {
    const oc = this.oc as OcAny;

    const tryThruSections = (ruled: boolean): TopoDS_Shape | null => {
      try {
        const thru = this.track(new oc.BRepOffsetAPI_ThruSections(true, ruled, 1e-6));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (thru as any).CheckCompatibility(true);
        for (const def of sketchDefs) {
          const wire = oc.TopoDS.Wire_1(this.buildSketchWire(def));
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (thru as any).AddWire(wire);
        }
        thru.Build(this.track(new oc.Message_ProgressRange_1()));
        if (thru.IsDone()) return this.track(thru.Shape());
      } catch { /* fall through */ }
      return null;
    };

    const result = tryThruSections(false) ?? tryThruSections(true);
    if (result) return result;
    throw new Error("loft() failed — wires may not be compatible.");
  }

  sweep(profileDef: SketchDef, pathDef: SketchDef): TopoDS_Shape {
    const oc = this.oc as OcAny;

    try {
      const spine = oc.TopoDS.Wire_1(this.buildSketchWire(pathDef));
      const profile = this.buildSketchFace(profileDef);
      const pipe = this.track(new oc.BRepOffsetAPI_MakePipe_1(spine as never, profile));
      pipe.Build(this.track(new oc.Message_ProgressRange_1()));
      if (pipe.IsDone()) return this.track(pipe.Shape());
    } catch { /* fall through */ }

    throw new Error("sweep() failed — path wire may be invalid.");
  }

  /* -------------------- sketch → planar OCCT face ------------------------- */

  /**
   * Returns the extrusion normal for a sketch plane.
   * XY → +Z, XZ → +Y, YZ → +X
   */
  private sketchNormal(plane: SketchPlane): [number, number, number] {
    if (plane === "xy") return [0, 0, 1];
    if (plane === "xz") return [0, 1, 0];
    return [1, 0, 0]; // yz
  }

  /**
   * Map 2D sketch coordinate (x, y) to 3D based on plane.
   * XY: (x, y, 0) — XZ: (x, 0, y) — YZ: (0, x, y)
   */
  private sketchPt(
    x: number,
    y: number,
    plane: SketchPlane,
  ): [number, number, number] {
    if (plane === "xy") return [x, y, 0];
    if (plane === "xz") return [x, 0, y];
    return [0, x, y];
  }

  /** Build a closed TopoDS_Wire from a SketchDef. Used by extrude, revolve, and loft. */
  private buildSketchWire(sketchDef: SketchDef): TopoDS_Shape {
    const oc = this.oc as OcAny;
    const { plane, segments } = sketchDef;

    if (segments.length === 0) throw new Error("sketch() has no segments.");

    const wireBuilder = this.track(new oc.BRepBuilderAPI_MakeWire_1());

    for (const seg of segments) {
      this.addSegmentToWire(wireBuilder, seg, plane);
    }

    if (!wireBuilder.IsDone()) throw new Error("Wire construction failed — segments may not be connected.");
    return this.track(wireBuilder.Wire());
  }

  /** Build a planar TopoDS_Face from a SketchDef. */
  private buildSketchFace(sketchDef: SketchDef): TopoDS_Shape {
    const oc = this.oc as OcAny;
    const { plane } = sketchDef;

    const wire = this.buildSketchWire(sketchDef);

    // Build a planar face from the plane + wire
    const [nx, ny, nz] = this.sketchNormal(plane);
    const origin = this.track(new oc.gp_Pnt_3(0, 0, 0));
    const normalDir = this.track(new oc.gp_Dir_4(nx, ny, nz));
    const pln = this.track(new oc.gp_Pln_3(origin, normalDir));

    const faceMaker = this.track(new oc.BRepBuilderAPI_MakeFace_3(pln));
    faceMaker.Add(wire);
    if (!faceMaker.IsDone()) throw new Error("Face construction failed.");
    return this.track(faceMaker.Face());
  }

  private addSegmentToWire(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    wireBuilder: any,
    seg: SketchSegment,
    plane: SketchPlane,
  ): void {
    const oc = this.oc as OcAny;

    switch (seg.kind) {
      case "line": {
        const [x1, y1, z1] = this.sketchPt(seg.x1, seg.y1, plane);
        const [x2, y2, z2] = this.sketchPt(seg.x2, seg.y2, plane);
        const p1 = this.track(new oc.gp_Pnt_3(x1, y1, z1));
        const p2 = this.track(new oc.gp_Pnt_3(x2, y2, z2));
        const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_3(p1, p2));
        wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        break;
      }

      case "rect": {
        const { x, y, w, h } = seg;
        // 4 corners in CCW order (viewed along positive normal)
        const corners: [number, number][] = [
          [x,     y    ],
          [x + w, y    ],
          [x + w, y + h],
          [x,     y + h],
        ];
        for (let i = 0; i < 4; i++) {
          const c1 = corners[i]!;
          const c2 = corners[(i + 1) % 4]!;
          const [ax, ay, az] = this.sketchPt(c1[0], c1[1], plane);
          const [bx, by, bz] = this.sketchPt(c2[0], c2[1], plane);
          const pa = this.track(new oc.gp_Pnt_3(ax, ay, az));
          const pb = this.track(new oc.gp_Pnt_3(bx, by, bz));
          const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_3(pa, pb));
          wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        }
        break;
      }

      case "circle": {
        const [cx, cy, cz] = this.sketchPt(seg.cx, seg.cy, plane);
        const [nx, ny, nz] = this.sketchNormal(plane);
        const centre = this.track(new oc.gp_Pnt_3(cx, cy, cz));
        const nDir   = this.track(new oc.gp_Dir_4(nx, ny, nz));
        const ax2    = this.track(new oc.gp_Ax2_3(centre, nDir));
        const circ   = this.track(new oc.gp_Circ_2(ax2, seg.r));
        const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_8(circ));
        wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        break;
      }

      case "arc": {
        const [cx, cy, cz] = this.sketchPt(seg.cx, seg.cy, plane);
        const [nx, ny, nz] = this.sketchNormal(plane);
        const centre = this.track(new oc.gp_Pnt_3(cx, cy, cz));
        const nDir   = this.track(new oc.gp_Dir_4(nx, ny, nz));
        const ax2    = this.track(new oc.gp_Ax2_3(centre, nDir));
        const circ   = this.track(new oc.gp_Circ_2(ax2, seg.r));
        const a1Rad  = (seg.a1 * Math.PI) / 180;
        const a2Rad  = (seg.a2 * Math.PI) / 180;
        const arcMaker = this.track(new oc.GC_MakeArcOfCircle_1(circ, a1Rad, a2Rad, true));
        const curve = arcMaker.Value();
        const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_24(curve as never));
        wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        break;
      }

      case "spline": {
        const pts = seg.points;
        if (pts.length < 2) break;
        try {
          const n = pts.length;
          const arr = this.track(new (oc as OcAny).TColgp_Array1OfPnt_2(1, n));
          for (let i = 0; i < n; i++) {
            const [sx, sy] = pts[i]!;
            const [px, py, pz] = this.sketchPt(sx, sy, plane);
            const pt = this.track(new oc.gp_Pnt_3(px, py, pz));
            arr.SetValue(i + 1, pt);
          }
          const geomAbs = (oc as OcAny).GeomAbs_Shape as Record<string, unknown> | undefined;
          const continuity = geomAbs?.GeomAbs_C2 ?? 3; // GeomAbs_C2 = 3
          const bsplineMaker = this.track(
            new (oc as OcAny).GeomAPI_PointsToBSpline_2(arr, 3, 8, continuity as never, 1e-3),
          );
          if (!bsplineMaker.IsDone()) break;
          const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_24(bsplineMaker.Curve() as never));
          if (edgeMaker.IsDone()) wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        } catch { /* B-spline construction failed — skip segment */ }
        break;
      }
    }
  }

  /* ------------------------------ private helpers ------------------------- */

  private translation(x: number, y: number, z: number) {
    const oc = this.oc;
    const vec = this.track(new oc.gp_Vec_4(x, y, z));
    const trsf = this.track(new oc.gp_Trsf_1());
    trsf.SetTranslation_1(vec);
    return trsf;
  }

  private applyTrsf(shape: TopoDS_Shape, trsf: { delete(): void }): TopoDS_Shape {
    const oc = this.oc;
    const xf = this.track(new oc.BRepBuilderAPI_Transform_2(shape, trsf as never, true));
    return this.track(xf.Shape());
  }

  /* ----------------------------- tessellation ----------------------------- */

  toMesh(shape: TopoDS_Shape): MeshResult {
    const oc = this.oc;
    this.track(
      new oc.BRepMesh_IncrementalMesh_2(shape, LIN_DEFLECTION, false, ANG_DEFLECTION, false),
    );

    const positions:       number[] = [];
    const indices:         number[] = [];
    const faceIndexPacked: number[] = [];
    const faceRecords:     FaceRecord[] = [];

    // Edge-to-face adjacency built during the face loop and consumed by extractEdges.
    // Maps edge HashCode → [faceOrdinal, ...]. Seam edges (appear twice in same face wire)
    // are recorded in edgeSeamHashSet.
    const edgeHashToFaceOrds = new Map<number, number[]>();
    const edgeSeamHashSet    = new Set<number>();

    // Surface type enum — accessed once, reused per face
    const surfEnum = ((oc as OcAny).GeomAbs_SurfaceType ?? {}) as Record<string, unknown>;

    let triOffset  = 0;
    let vertOffset = 0;

    const explorer = this.track(
      new oc.TopExp_Explorer_2(
        shape,
        oc.TopAbs_ShapeEnum.TopAbs_FACE as never,
        oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
      ),
    );

    // faceOrdinal tracks only non-skipped faces so ordinal === faceRecords index always holds.
    let faceOrdinal = 0;
    for (; explorer.More(); explorer.Next()) {
      const face = oc.TopoDS.Face_1(explorer.Current());
      const loc  = this.track(new oc.TopLoc_Location_1());
      const handle = oc.BRep_Tool.Triangulation(face, loc, this.meshPurpose as never);
      if (handle.IsNull()) {
        face.delete();
        continue;
      }
      const tri  = handle.get();
      const trsf = loc.Transformation();
      const nbNodes     = tri.NbNodes();
      const nbTriangles = tri.NbTriangles();

      for (let i = 1; i <= nbNodes; i++) {
        const p = tri.Node(i);
        p.Transform(trsf);
        positions.push(p.X(), p.Y(), p.Z());
        p.delete();
      }

      // Face bounding box via OCCT BRepBndLib (analytical, not tessellation-derived)
      const faceBBox: BBox = this.computeShapeBBox(face);

      // Area + centroid via OCCT GProp (analytical, not mesh-based)
      let area = 0;
      let centroid: Vec3 = { x: 0, y: 0, z: 0 };
      try {
        const gp: any = new (oc as OcAny).GProp_GProps_1();
        try {
          (oc as OcAny).BRepGProp.SurfaceProperties_1(face, gp, false, false);
          area = gp.Mass() as number;
          const com: any = gp.CentreOfMass();
          centroid = { x: com.X() as number, y: com.Y() as number, z: com.Z() as number };
          com.delete();
        } finally {
          gp.delete();
        }
      } catch { /* area and centroid stay at defaults */ }

      const reversed = face.Orientation_1() === (oc.TopAbs_Orientation.TopAbs_REVERSED as never);
      const triStart  = triOffset;

      for (let i = 1; i <= nbTriangles; i++) {
        const t = tri.Triangle(i);
        let a = t.Value(1);
        let b = t.Value(2);
        let c = t.Value(3);
        if (reversed) { const tmp = b; b = c; c = tmp; }
        indices.push(vertOffset + a - 1, vertOffset + b - 1, vertOffset + c - 1);
        faceIndexPacked.push((0 << 16) | (faceOrdinal & 0xffff));
        t.delete();
      }

      const triEnd = triOffset + nbTriangles;
      triOffset   += nbTriangles;

      const { surfaceType, surfaceParams, uvBounds } = this.extractFaceSurfaceData(face, surfEnum);

      // Analytical normal: planar faces only — from surface geometry, not tessellation.
      // Cylinder/cone/sphere: no face-level normal stored; axis shown per type in inspector.
      const normal: Vec3 = surfaceParams?.type === "plane"
        ? surfaceParams.normal
        : { x: 0, y: 0, z: 0 };

      faceRecords.push({
        ordinal:       faceOrdinal,
        stableId:      null,
        bodyIndex:     0,
        bodyName:      null,
        triangleStart: triStart,
        triangleEnd:   triEnd,
        surfaceType,
        surfaceParams,
        area,
        centroid,
        normal,
        bbox:          faceBBox,
        uvBounds,
        isDegenerate:  nbTriangles === 0,
        isReversed:    reversed,
      });

      // Build edge-to-face adjacency for this face.
      // Seam detection: if the same edge hash appears twice within this face's
      // wire exploration, it is a seam edge (parametric domain boundary).
      try {
        const edgeEx = new oc.TopExp_Explorer_2(
          face,
          oc.TopAbs_ShapeEnum.TopAbs_EDGE as never,
          oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
        );
        const seenThisFace = new Set<number>();
        for (; edgeEx.More(); edgeEx.Next()) {
          const es = edgeEx.Current();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const hash = (es as unknown as OcAny).HashCode(0x3fffffff) as number;
          if (seenThisFace.has(hash)) {
            edgeSeamHashSet.add(hash);
          }
          seenThisFace.add(hash);
          if (!edgeHashToFaceOrds.has(hash)) edgeHashToFaceOrds.set(hash, []);
          const ords = edgeHashToFaceOrds.get(hash)!;
          if (!ords.includes(faceOrdinal)) ords.push(faceOrdinal);
          es.delete();
        }
        edgeEx.delete();
      } catch { /* adjacency stays incomplete for this face */ }

      faceOrdinal++;
      vertOffset += nbNodes;
      trsf.delete();
      handle.delete();
      face.delete();
    }

    const { records: edgeRecords, segmentBuffer: edgeSegmentBuffer, vertexHashToEdgeOrds } =
      this.extractEdges(shape, faceRecords, edgeHashToFaceOrds, edgeSeamHashSet);
    const vertexRecords = this.extractVertices(shape, vertexHashToEdgeOrds);

    // Layer-2 deterministic topological naming.
    // Populates stableId on every face/edge/vertex record in one pass.
    // Must run before TopologyMap construction so stableId is available in picker.ts.
    assignStableIds(faceRecords, edgeRecords, vertexRecords);

    const faceIndexBuffer = new Uint32Array(faceIndexPacked);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      color: "#cdd2d8",
      metalness: 0.15,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);

    // Body record — one body per shape (multi-body support is Phase 5)
    const bodyRecords: BodyRecord[] = [];
    try {
      let volume = 0;
      try {
        const gp: any = new (oc as OcAny).GProp_GProps_1();
        try {
          (oc as OcAny).BRepGProp.VolumeProperties_1(shape, gp, false, false, false);
          volume = Math.abs(gp.Mass() as number);
        } finally {
          gp.delete();
        }
      } catch { /* volume stays 0 for open shells */ }

      const surfaceArea = faceRecords.reduce((s, f) => s + f.area, 0);
      // Body bbox via OCCT BRepBndLib (analytical, not tessellation-derived)
      const bodyBBox = this.computeShapeBBox(shape);
      bodyRecords.push({
        index:       0,
        name:        null,
        volume,
        surfaceArea,
        bbox:        bodyBBox,
        faceCount:   faceRecords.length,
        edgeCount:   edgeRecords.length,
        vertexCount: vertexRecords.length,
      });
    } catch { /* bodyRecords stays empty */ }

    const topologyMap: TopologyMap = {
      meshId:            meshIdCounter++,
      faces:             faceRecords,
      edges:             edgeRecords,
      vertices:          vertexRecords,
      bodies:            bodyRecords,
      faceIndexBuffer,
      edgeSegmentBuffer,
    };

    return { mesh, triangleCount: indices.length / 3, topologyMap };
  }

  /* -------------------- topology extraction helpers ----------------------- */

  /** Exact bounding box via BRepBndLib — no tessellation dependency. */
  private computeShapeBBox(shape: TopoDS_Shape): BBox {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ocAny = this.oc as OcAny;
    const box: any = new ocAny.Bnd_Box_1();
    try {
      ocAny.BRepBndLib.Add(shape, box, false); // useTriangulation = false → analytical
      const pMin: any = box.CornerMin();
      const pMax: any = box.CornerMax();
      const result: BBox = {
        xMin: pMin.X() as number, yMin: pMin.Y() as number, zMin: pMin.Z() as number,
        xMax: pMax.X() as number, yMax: pMax.Y() as number, zMax: pMax.Z() as number,
      };
      pMin.delete(); pMax.delete();
      return result;
    } finally {
      box.delete();
    }
  }

  private extractFaceSurfaceData(
    face: TopoDS_Shape,
    sEnum: Record<string, unknown>,
  ): { surfaceType: SurfaceType; surfaceParams: SurfaceParams; uvBounds: UVBounds } {
    const emptyUV: UVBounds = { uMin: 0, uMax: 0, vMin: 0, vMax: 0 };
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const adaptor: any = new (this.oc as OcAny).BRepAdaptor_Surface_2(face, true);
      try {
        // UV bounds — read before surface type branching so cone can use them
        const uvBounds: UVBounds = {
          uMin: adaptor.FirstUParameter() as number,
          uMax: adaptor.LastUParameter()  as number,
          vMin: adaptor.FirstVParameter() as number,
          vMax: adaptor.LastVParameter()  as number,
        };

        const st: unknown  = adaptor.GetType();
        let surfaceType:   SurfaceType   = "other";
        let surfaceParams: SurfaceParams = null;

        if (st === sEnum.GeomAbs_Plane) {
          surfaceType = "plane";
          try {
            const pln = adaptor.Plane();
            const ax  = pln.Axis();
            const dir = ax.Direction();
            const loc = ax.Location();
            const nx = dir.X() as number, ny = dir.Y() as number, nz = dir.Z() as number;
            const px = loc.X() as number, py = loc.Y() as number, pz = loc.Z() as number;
            surfaceParams = {
              type:   "plane",
              normal: { x: nx, y: ny, z: nz },
              d:      -(nx * px + ny * py + nz * pz),
            };
            pln.delete();
          } catch { /* params remain null */ }
        } else if (st === sEnum.GeomAbs_Cylinder) {
          surfaceType = "cylinder";
          try {
            const cyl = adaptor.Cylinder();
            const dir = cyl.Axis().Direction();
            const loc = cyl.Location();
            surfaceParams = {
              type:       "cylinder",
              radius:     cyl.Radius() as number,
              axis:       { x: dir.X() as number, y: dir.Y() as number, z: dir.Z() as number },
              axisOrigin: { x: loc.X() as number, y: loc.Y() as number, z: loc.Z() as number },
            };
            cyl.delete();
          } catch { /* params remain null */ }
        } else if (st === sEnum.GeomAbs_Cone) {
          surfaceType = "cone";
          try {
            const cone       = adaptor.Cone();
            const dir        = cone.Axis().Direction();
            const apex       = cone.Apex();
            const semiAngle  = cone.SemiAngle() as number;
            // OCCT cone parameterisation: r(V) = RefRadius + V * sin(SemiAngle)
            // RefRadius is the radius at Location() (V = 0), not necessarily zero.
            const refR = cone.RefRadius() as number;
            const r1   = refR + uvBounds.vMin * Math.sin(semiAngle);
            const r2   = refR + uvBounds.vMax * Math.sin(semiAngle);
            surfaceParams = {
              type:       "cone",
              axis:       { x: dir.X() as number, y: dir.Y() as number, z: dir.Z() as number },
              semiAngle,
              apex:       { x: apex.X() as number, y: apex.Y() as number, z: apex.Z() as number },
              baseRadius: Math.max(Math.abs(r1), Math.abs(r2)),
              topRadius:  Math.min(Math.abs(r1), Math.abs(r2)),
            };
            cone.delete();
          } catch { /* params remain null */ }
        } else if (st === sEnum.GeomAbs_Sphere) {
          surfaceType = "sphere";
          try {
            const sph = adaptor.Sphere();
            const loc = sph.Location();
            surfaceParams = {
              type:   "sphere",
              radius: sph.Radius() as number,
              center: { x: loc.X() as number, y: loc.Y() as number, z: loc.Z() as number },
            };
            sph.delete();
          } catch { /* params remain null */ }
        } else if (st === sEnum.GeomAbs_Torus) {
          surfaceType = "torus";
        } else if (
          st === sEnum.GeomAbs_BSplineSurface ||
          st === sEnum.GeomAbs_BezierSurface
        ) {
          surfaceType = "bspline";
        }

        return { surfaceType, surfaceParams, uvBounds };
      } finally {
        adaptor.delete();
      }
    } catch {
      return { surfaceType: "other", surfaceParams: null, uvBounds: emptyUV };
    }
  }

  private extractEdges(
    shape: TopoDS_Shape,
    faceRecords:        FaceRecord[],
    edgeHashToFaceOrds: Map<number, number[]>,
    edgeSeamHashSet:    Set<number>,
  ): { records: EdgeRecord[]; segmentBuffer: Uint32Array; vertexHashToEdgeOrds: Map<number, number[]> } {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const oc    = this.oc;
    const ocAny = oc as OcAny;
    const edges: EdgeRecord[] = [];
    const segBuf: number[]    = [];   // segment → edge ordinal
    // vertex hash → [edgeOrdinal, ...] — built here, consumed by extractVertices()
    const vertexHashToEdgeOrds = new Map<number, number[]>();
    let ordinal = 0;

    const cEnum = (ocAny.GeomAbs_CurveType ?? {}) as Record<string, unknown>;
    const HASH_MAX = 0x3fffffff;
    const SMOOTH_RAD_THRESHOLD = Math.PI / 180; // angle < 1° → classify as smooth
    // TopExp_Explorer visits each shared edge once per adjacent face; deduplicate by HashCode.
    const seenEdgeHashes = new Set<number>();

    const explorer = this.track(
      new oc.TopExp_Explorer_2(
        shape,
        oc.TopAbs_ShapeEnum.TopAbs_EDGE as never,
        oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
      ),
    );

    for (; explorer.More(); explorer.Next()) {
      const edge = oc.TopoDS.Edge_1(explorer.Current());

      // Deduplicate: TopExp_Explorer_2(shape, EDGE, SHAPE) visits each shared
      // edge once per adjacent face. Skip all but the first occurrence.
      let edgeHash = -1;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        edgeHash = (edge as unknown as OcAny).HashCode(HASH_MAX) as number;
      } catch { /* edgeHash stays -1; dedup skipped */ }
      if (edgeHash !== -1 && seenEdgeHashes.has(edgeHash)) {
        edge.delete();
        continue;
      }
      if (edgeHash !== -1) seenEdgeHashes.add(edgeHash);

      let curveType: CurveType  = "other";
      let length                = 0;
      let radius: number | null = null;
      const polyline: Vec3[]    = [];
      let isClosed              = false;
      let isDegenerate          = false;
      let faceOrdinals: number[] = [];
      let isSeam                = false;
      let convexity: Convexity  = "smooth";
      let dihedralAngle         = 0;
      const nullBBox: BBox      = { xMin: 0, yMin: 0, zMin: 0, xMax: 0, yMax: 0, zMax: 0 };
      let bbox: BBox            = nullBBox;

      // ── Adjacency & seam ─────────────────────────────────────
      // edgeHash was computed above for deduplication; reuse it here.
      if (edgeHash !== -1) {
        faceOrdinals = edgeHashToFaceOrds.get(edgeHash) ?? [];
        isSeam       = edgeSeamHashSet.has(edgeHash);
      }

      // ── Vertex-edge adjacency ─────────────────────────────────
      // Explore this edge's vertices so extractVertices() can populate edgeOrdinals.
      try {
        const vertexEx = new oc.TopExp_Explorer_2(
          edge,
          oc.TopAbs_ShapeEnum.TopAbs_VERTEX as never,
          oc.TopAbs_ShapeEnum.TopAbs_SHAPE  as never,
        );
        const seenInEdge = new Set<number>();
        for (; vertexEx.More(); vertexEx.Next()) {
          const vx = vertexEx.Current();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const vh = (vx as unknown as OcAny).HashCode(HASH_MAX) as number;
          if (!seenInEdge.has(vh)) {
            seenInEdge.add(vh);
            if (!vertexHashToEdgeOrds.has(vh)) vertexHashToEdgeOrds.set(vh, []);
            vertexHashToEdgeOrds.get(vh)!.push(ordinal);
          }
          vx.delete();
        }
        vertexEx.delete();
      } catch { /* vertexHashToEdgeOrds stays incomplete for this edge */ }

      // ── Degenerate check ─────────────────────────────────────
      try {
        isDegenerate = ocAny.BRep_Tool.Degenerated(edge) as boolean;
      } catch { /* stays false */ }

      // ── Exact bounding box (analytical) ──────────────────────
      try {
        bbox = this.computeShapeBBox(edge);
      } catch { /* stays nullBBox */ }

      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const adaptor: any = new ocAny.BRepAdaptor_Curve_2(edge);
        try {
          // ── Curve type ─────────────────────────────────────────
          const ct: unknown = adaptor.GetType();
          if      (ct === cEnum.GeomAbs_Line)         { curveType = "line";       }
          else if (ct === cEnum.GeomAbs_Circle)       { curveType = "circle";     }
          else if (ct === cEnum.GeomAbs_Ellipse)      { curveType = "ellipse";    }
          else if (ct === cEnum.GeomAbs_Hyperbola)    { curveType = "hyperbola";  }
          else if (ct === cEnum.GeomAbs_Parabola)     { curveType = "parabola";   }
          else if (ct === cEnum.GeomAbs_BSplineCurve) { curveType = "bspline";    }
          else if (ct === cEnum.GeomAbs_BezierCurve)  { curveType = "bezier";     }

          // ── Closed flag ────────────────────────────────────────
          try { isClosed = adaptor.IsClosed() as boolean; } catch { /* stays false */ }

          // ── Radius for circles and arcs ────────────────────────
          if (curveType === "circle") {
            try {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const circ: any = adaptor.Circle();
              radius = circ.Radius() as number;
              circ.delete();
            } catch { /* radius stays null */ }
          }

          // ── Exact arc length via GProp ─────────────────────────
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const gp: any = new ocAny.GProp_GProps_1();
            try {
              ocAny.BRepGProp.LinearProperties(edge, gp, false, false);
              length = Math.abs(gp.Mass() as number);
            } finally {
              gp.delete();
            }
          } catch { /* length stays 0 */ }

          // ── Polyline by sampling the parametric curve ──────────
          const t0 = adaptor.FirstParameter() as number;
          const t1 = adaptor.LastParameter()  as number;
          try {
            const N = curveType === "line" ? 1 : 32;
            for (let i = 0; i <= N; i++) {
              const t = t0 + (t1 - t0) * (i / N);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const pnt: any = adaptor.Value(t);
              polyline.push({ x: pnt.X() as number, y: pnt.Y() as number, z: pnt.Z() as number });
              pnt.delete();
            }
          } catch { /* polyline stays empty */ }

          // ── Dihedral & convexity ──────────────────────────────
          // Only meaningful for interior edges (exactly 2 adjacent faces).
          // Uses analytical normals from computeFaceNormalAtPoint — no OCCT calls.
          if (isSeam) {
            convexity = "seam";
          } else if (faceOrdinals.length === 2) {
            try {
              const fA = faceRecords[faceOrdinals[0]];
              const fB = faceRecords[faceOrdinals[1]];
              if (
                fA && fB &&
                fA.surfaceParams !== null && fB.surfaceParams !== null
              ) {
                // Sample the edge midpoint
                const tMid = (t0 + t1) / 2;
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const pntObj: any = new ocAny.gp_Pnt_1();
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const vecObj: any = new ocAny.gp_Vec_1();
                adaptor.D1(tMid, pntObj, vecObj);
                const pt: Vec3 = {
                  x: pntObj.X() as number,
                  y: pntObj.Y() as number,
                  z: pntObj.Z() as number,
                };
                const T = {
                  x: vecObj.X() as number,
                  y: vecObj.Y() as number,
                  z: vecObj.Z() as number,
                };
                pntObj.delete(); vecObj.delete();

                const tLen = Math.sqrt(T.x * T.x + T.y * T.y + T.z * T.z) || 1;
                const tn   = { x: T.x / tLen, y: T.y / tLen, z: T.z / tLen };

                const nA = computeFaceNormalAtPoint(fA, pt);
                const nB = computeFaceNormalAtPoint(fB, pt);

                // Angle between outward normals
                const dot = Math.max(-1, Math.min(1,
                  nA.x * nB.x + nA.y * nB.y + nA.z * nB.z,
                ));
                const alpha = Math.acos(dot);
                dihedralAngle = alpha; // stored in radians; fmtDeg converts for display

                // cross(nA, nB) · T determines convexity sign
                const cx = nA.y * nB.z - nA.z * nB.y;
                const cy = nA.z * nB.x - nA.x * nB.z;
                const cz = nA.x * nB.y - nA.y * nB.x;
                const sign = cx * tn.x + cy * tn.y + cz * tn.z;

                if (dihedralAngle < SMOOTH_RAD_THRESHOLD) {
                  convexity = "smooth";
                } else if (Math.abs(sign) < 1e-6) {
                  convexity = "smooth";
                } else {
                  convexity = sign > 0 ? "convex" : "concave";
                }
              }
            } catch { /* convexity stays "smooth", dihedralAngle stays 0 */ }
          }

        } finally {
          adaptor.delete();
        }
      } catch { /* all adaptor-derived data stays at defaults */ }

      // ── Append segment-buffer entries ─────────────────────────
      // Each consecutive pair of polyline points is one segment.
      for (let s = 0; s < polyline.length - 1; s++) {
        segBuf.push(ordinal);
      }

      edges.push({
        ordinal,
        stableId: null,
        faceOrdinals,
        curveType,
        length,
        radius,
        convexity,
        dihedralAngle,
        polyline,
        isClosed,
        isSeam,
        isDegenerate,
        bbox,
      });

      ordinal++;
      edge.delete();
    }

    return { records: edges, segmentBuffer: new Uint32Array(segBuf), vertexHashToEdgeOrds };
  }

  private extractVertices(
    shape: TopoDS_Shape,
    vertexHashToEdgeOrds: Map<number, number[]>,
  ): VertexRecord[] {
    const oc    = this.oc;
    const ocAny = oc as OcAny;
    const vertices: VertexRecord[] = [];
    let ordinal = 0;
    // TopExp_Explorer visits each shared vertex once per adjacent edge; deduplicate by HashCode.
    const seenVertexHashes = new Set<number>();
    const HASH_MAX = 0x3fffffff;

    const vertexEnum = (oc.TopAbs_ShapeEnum as unknown as Record<string, unknown>).TopAbs_VERTEX;
    const shapeEnum  = (oc.TopAbs_ShapeEnum as unknown as Record<string, unknown>).TopAbs_SHAPE;

    const explorer = this.track(
      new oc.TopExp_Explorer_2(
        shape,
        vertexEnum as never,
        shapeEnum  as never,
      ),
    );

    for (; explorer.More(); explorer.Next()) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const vertex = (ocAny.TopoDS as any).Vertex_1(explorer.Current()) as { delete(): void };

      // Deduplicate: TopExp_Explorer visits each vertex once per adjacent edge.
      let vertexHash = -1;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        vertexHash = (vertex as unknown as OcAny).HashCode(HASH_MAX) as number;
      } catch { /* vertexHash stays -1; dedup skipped */ }
      if (vertexHash !== -1 && seenVertexHashes.has(vertexHash)) {
        vertex.delete();
        continue;
      }
      if (vertexHash !== -1) seenVertexHashes.add(vertexHash);

      let position: Vec3 = { x: 0, y: 0, z: 0 };
      try {
        const pt = (ocAny.BRep_Tool as unknown as Record<string, unknown>).Pnt as
          (v: unknown) => { X(): number; Y(): number; Z(): number; delete(): void };
        const pnt = pt(vertex);
        position = { x: pnt.X(), y: pnt.Y(), z: pnt.Z() };
        pnt.delete();
      } catch { /* position remains at origin */ }

      const edgeOrdinals = vertexHash !== -1
        ? (vertexHashToEdgeOrds.get(vertexHash) ?? [])
        : [];

      vertices.push({ ordinal, stableId: null, position, edgeOrdinals });
      ordinal++;
      vertex.delete();
    }

    return vertices;
  }

  /* ------------------------------ STEP export ----------------------------- */

  toStep(shape: TopoDS_Shape): Uint8Array {
    const oc = this.oc;
    const vpath = "/export-cad.step";
    const ocFs = (oc as unknown as { FS: { readFile(p: string): Uint8Array; unlink(p: string): void } }).FS;

    const progress = this.track(new oc.Message_ProgressRange_1());
    const writer = this.track(new oc.STEPControl_Writer_1());

    const transferStatus = writer.Transfer(shape, 0 as never, true, progress);

    const toInt = (v: unknown): number =>
      typeof v === "number" ? v : (v as { value: number }).value ?? -1;

    if (toInt(transferStatus) !== 1) {
      throw new Error(`STEP transfer failed (status ${toInt(transferStatus)})`);
    }

    const writeStatus = writer.Write(vpath);
    if (toInt(writeStatus) !== 1) {
      throw new Error(`STEP write failed (status ${toInt(writeStatus)})`);
    }

    const bytes = ocFs.readFile(vpath);
    try { ocFs.unlink(vpath); } catch { /* ignore */ }
    return bytes;
  }

  /**
   * Export multiple shapes as a single STEP file with one PRODUCT per shape.
   * Each shape becomes an independently selectable/editable body in downstream
   * CAD applications (FreeCAD, SolidWorks, etc.).
   */
  toStepMultiBody(shapes: TopoDS_Shape[], labels?: string[]): Uint8Array {
    const oc = this.oc;
    const vpath = "/export-cad-assy.step";
    const ocFs = (oc as unknown as { FS: { readFile(p: string): Uint8Array; unlink(p: string): void } }).FS;
    const toInt = (v: unknown): number =>
      typeof v === "number" ? v : (v as { value: number }).value ?? -1;

    const writer = this.track(new oc.STEPControl_Writer_1());
    let transferred = 0;
    for (let i = 0; i < shapes.length; i++) {
      const shape = shapes[i]!;
      const status = toInt(
        writer.Transfer(shape, 0 as never, true, this.track(new oc.Message_ProgressRange_1())),
      );
      if (status === 1) {
        transferred++;
      }
      void labels; // labels reserved for future PMI annotation
    }
    if (transferred === 0) throw new Error("STEP multi-body: no shapes transferred.");

    const writeStatus = toInt(writer.Write(vpath));
    if (writeStatus !== 1) throw new Error(`STEP multi-body write failed (status ${writeStatus})`);

    const bytes = ocFs.readFile(vpath);
    try { ocFs.unlink(vpath); } catch { /* ignore */ }
    return bytes;
  }

  /* ---------------------- 2D drawing projection (HLR) ---------------------- */

  /**
   * Project a shape to clean 2D vector views using OCCT hidden-line removal —
   * the same technique FreeCAD TechDraw uses. Returns, per view, the visible and
   * hidden edge polylines in millimetres (2D drawing coordinates).
   *
   * Visibility depends only on the projector's view direction (Ax2 Z). The 2D
   * (u,v) coordinates are computed by dotting each 3D point with the view's
   * in-plane u/v axes, so the drawing orientation is fully under our control.
   */
  projectDrawingViews(shape: TopoDS_Shape): Array<{
    name: string;
    visible: number[][][];
    hidden: number[][][];
  }> {
    const views = [
      { name: "FRONT", z: [0, 1, 0],                 u: [1, 0, 0],            v: [0, 0, 1] },
      { name: "TOP",   z: [0, 0, 1],                 u: [1, 0, 0],            v: [0, 1, 0] },
      { name: "RIGHT", z: [1, 0, 0],                 u: [0, 1, 0],            v: [0, 0, 1] },
      { name: "ISO",   z: [0.5774, 0.5774, 0.5774],  u: [0.7071, -0.7071, 0], v: [-0.4082, -0.4082, 0.8165] },
    ];
    return views.map((view) => this.projectOneView(shape, view));
  }

  private projectOneView(
    shape: TopoDS_Shape,
    view: { name: string; z: number[]; u: number[]; v: number[] },
  ): { name: string; visible: number[][][]; hidden: number[][][] } {
    const oc = this.oc as OcAny;
    const out = { name: view.name, visible: [] as number[][][], hidden: [] as number[][][] };
    try {
      const algo = new oc.HLRBRep_Algo_1();
      algo.Add_2(shape, 0);
      const origin = new oc.gp_Pnt_3(0, 0, 0);
      const zdir = new oc.gp_Dir_4(view.z[0], view.z[1], view.z[2]);
      const xdir = new oc.gp_Dir_4(view.u[0], view.u[1], view.u[2]);
      const ax2 = new oc.gp_Ax2_2(origin, zdir, xdir);
      const projector = new oc.HLRAlgo_Projector_2(ax2);
      algo.Projector_1(projector);
      algo.Update();
      algo.Hide_1();
      const handle = new oc.Handle_HLRBRep_Algo_2(algo);
      const hlr = new oc.HLRBRep_HLRToShape(handle);

      const visSharp = hlr.VCompound_1();
      const visOutline = hlr.OutLineVCompound_1();
      const hidSharp = hlr.HCompound_1();
      out.visible = [
        ...this.edgesToPolylines(visSharp, view.u, view.v),
        ...this.edgesToPolylines(visOutline, view.u, view.v),
      ];
      out.hidden = this.edgesToPolylines(hidSharp, view.u, view.v);

      try { hlr.delete(); } catch { /**/ }
      try { handle.delete(); } catch { /**/ }
      try { algo.delete(); } catch { /**/ }
      try { projector.delete(); ax2.delete(); zdir.delete(); xdir.delete(); origin.delete(); } catch { /**/ }
    } catch {
      // HLR can fail/timeout on very heavy assemblies — caller falls back to raster.
    }
    return out;
  }

  private edgesToPolylines(compound: TopoDS_Shape, u: number[], v: number[]): number[][][] {
    const oc = this.oc as OcAny;
    const polys: number[][][] = [];
    try {
      const exp = new oc.TopExp_Explorer_2(
        compound,
        oc.TopAbs_ShapeEnum.TopAbs_EDGE as never,
        oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
      );
      for (; exp.More(); exp.Next()) {
        try {
          const edge = oc.TopoDS.Edge_1(exp.Current());
          const curve = new oc.BRepAdaptor_Curve_2(edge);
          const t0 = curve.FirstParameter();
          const t1 = curve.LastParameter();
          let n = 24;
          try {
            const ct = curve.GetType() as unknown as { value?: number };
            const lineEnum = oc.GeomAbs_CurveType.GeomAbs_Line as unknown as { value?: number };
            if (ct?.value !== undefined && ct.value === lineEnum?.value) n = 1;
          } catch { /* keep 24 */ }
          const pts: number[][] = [];
          for (let i = 0; i <= n; i++) {
            const t = t0 + ((t1 - t0) * i) / n;
            const p = curve.Value(t);
            const uu = p.X() * u[0] + p.Y() * u[1] + p.Z() * u[2];
            const vv = p.X() * v[0] + p.Y() * v[1] + p.Z() * v[2];
            pts.push([uu, vv]);
            try { p.delete(); } catch { /**/ }
          }
          if (pts.length >= 2) polys.push(pts);
          try { curve.delete(); } catch { /**/ }
          try { edge.delete(); } catch { /**/ }
        } catch { /* skip bad edge */ }
      }
      try { exp.delete(); } catch { /**/ }
    } catch { /* empty */ }
    return polys;
  }

  /* ------------------------------- STL export ----------------------------- */

  toStl(shape: TopoDS_Shape): Uint8Array {
    const oc = this.oc;
    const vpath = "/export-cad.stl";
    const ocFs = (oc as unknown as { FS: { readFile(p: string): Uint8Array; unlink(p: string): void } }).FS;

    // STL requires a pre-meshed shape; mesh unconditionally (idempotent).
    this.track(
      new oc.BRepMesh_IncrementalMesh_2(shape, LIN_DEFLECTION, false, ANG_DEFLECTION, false),
    );

    const progress = this.track(new oc.Message_ProgressRange_1());
    const writer = this.track(new oc.StlAPI_Writer());
    const writeOk = writer.Write(shape, vpath, progress);

    if (!writeOk) {
      throw new Error("STL write failed");
    }

    const bytes = ocFs.readFile(vpath);
    try { ocFs.unlink(vpath); } catch { /* ignore */ }
    // F2: zero-triangle mesh produces a valid-header but near-empty file.
    if (bytes.length < 50) {
      throw new Error("STL export produced empty geometry — shape may be degenerate");
    }
    return bytes;
  }

  /* ------------------------------ BREP export ----------------------------- */

  toBrep(shape: TopoDS_Shape): Uint8Array {
    const oc = this.oc;
    const vpath = "/export-cad.brep";
    const ocFs = (oc as unknown as { FS: { readFile(p: string): Uint8Array; unlink(p: string): void } }).FS;

    const progress = this.track(new oc.Message_ProgressRange_1());
    const writeOk = oc.BRepTools.Write_3(shape, vpath, progress);

    if (!writeOk) {
      throw new Error("BREP write failed");
    }

    const bytes = ocFs.readFile(vpath);
    try { ocFs.unlink(vpath); } catch { /* ignore */ }
    return bytes;
  }

  /* ------------------------------ IGES export ----------------------------- */

  toIges(shape: TopoDS_Shape): Uint8Array {
    const oc = this.oc;
    const vpath = "/export-cad.igs";
    const ocFs = (oc as unknown as { FS: { readFile(p: string): Uint8Array; unlink(p: string): void } }).FS;

    const progress = this.track(new oc.Message_ProgressRange_1());
    // IGESControl_Writer_2(unit, modecr): unit="MM", modecr=0 (BRep solid mode).
    const writer = this.track(new oc.IGESControl_Writer_2("MM", 0 as never));
    writer.AddShape(shape, progress);
    // F3: Write_2 returns Standard_Boolean — check it before reading the file.
    const igesOk = writer.Write_2(vpath, false as never);
    if (!igesOk) {
      throw new Error("IGES write failed");
    }

    const bytes = ocFs.readFile(vpath);
    try { ocFs.unlink(vpath); } catch { /* ignore */ }
    return bytes;
  }

  /* ----------------------------- FCSTD export ----------------------------- */

  toFcstd(shape: TopoDS_Shape): Uint8Array {
    // Export BREP bytes (reuses the existing path via a dedicated export op)
    const brepBytes = this.toBrep(shape);

    // Minimal FreeCAD document XML — FreeCAD 0.19+ can open this directly.
    const docXml = [
      "<?xml version='1.0' encoding='utf-8'?>",
      "<Document SchemaVersion=\"4\" ProgramVersion=\"0.21.0\" FileVersion=\"1\">",
      "    <Properties Count=\"1\">",
      "        <Property name=\"Label\" type=\"App::PropertyString\">",
      "            <String value=\"BNC_ARC_Model\"/>",
      "        </Property>",
      "    </Properties>",
      "    <Objects Count=\"1\">",
      "        <Object type=\"Part::Feature\" name=\"Shape\" />",
      "    </Objects>",
      "    <ObjectData Count=\"1\">",
      "        <Object name=\"Shape\">",
      "            <Properties Count=\"1\">",
      "                <Property name=\"Shape\" type=\"Part::PropertyPartShape\">",
      "                    <Part file=\"BRep/Shape.brp\"/>",
      "                </Property>",
      "            </Properties>",
      "        </Object>",
      "    </ObjectData>",
      "</Document>",
    ].join("\n");

    return createZip([
      { name: "Document.xml", data: new TextEncoder().encode(docXml) },
      { name: "BRep/Shape.brp", data: brepBytes },
    ]);
  }

  /* ----------------------- STL → STEP conversion -------------------------- */

  fromStlToStep(stlBytes: Uint8Array): Uint8Array {
    const oc = this.oc as OcAny;

    // ── 1. Parse (robust: binary with "solid" header, ASCII >1MB, wrong count) ──
    const rawTris = parseMeshStl(stlBytes);
    if (rawTris.length === 0) {
      throw new Error("STL read failed — no triangles found. Ensure the file is a valid ASCII or binary STL.");
    }

    // ── 2. Weld shared vertices, compute per-triangle normals ─────────────
    const mesh = weldMesh(rawTris);
    if (mesh.triangles.length === 0) {
      throw new Error("STL contains only degenerate triangles.");
    }

    // ── 3. Segment planar regions; then cluster and fit curved regions ────────
    // Planar regions (length ≥ 2) → single B-Rep polygon face with holes.
    // Single-triangle regions are curved — group them by edge-adjacency into
    // connected patches and attempt analytic cylinder / sphere fitting.
    // Only fall back to the faceted-compound path when too many triangles
    // remain unfit after analytic detection (organic / sculpted meshes).
    const regions = segmentPlanarRegions(mesh);

    const curvedTris = regions.filter((r) => r.length === 1).map((r) => r[0]!);
    const curvedClusters = segmentCurvedRegions(mesh, curvedTris);

    type AnalyticEntry =
      | { kind: "cylinder"; cluster: number[]; fit: CylinderFit }
      | { kind: "sphere";   cluster: number[]; fit: SphereFit };

    const analyticEntries: AnalyticEntry[] = [];
    const fallbackTris: number[] = [];

    for (const cluster of curvedClusters) {
      const cylFit = fitCylinder(mesh, cluster);
      if (cylFit) { analyticEntries.push({ kind: "cylinder", cluster, fit: cylFit }); continue; }
      const sphFit = fitSphere(mesh, cluster);
      if (sphFit) { analyticEntries.push({ kind: "sphere", cluster, fit: sphFit }); continue; }
      for (const t of cluster) fallbackTris.push(t);
    }

    const SEWING_FACE_LIMIT = 60_000;
    if (fallbackTris.length > SEWING_FACE_LIMIT) {
      this.lastConversionFaceted = true;
      return this.buildFacetedCompound(mesh);
    }
    this.lastConversionFaceted = false;

    // ── 4. Build B-Rep ────────────────────────────────────────────────────────
    // Sewing tolerance ~ max(bbox_diag*1e-4, 0.01mm). Bridges the float32 gaps
    // left by binary STL coordinates and the analytic-face boundary mismatches.
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!, y = mesh.positions[i+1]!, z = mesh.positions[i+2]!;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const diag = Math.sqrt((maxX-minX)**2+(maxY-minY)**2+(maxZ-minZ)**2) || 1;
    const sewTol = Math.max(diag * 1e-4, 0.01);

    const sewer = new oc.BRepBuilderAPI_Sewing(sewTol, true, true, false, false);

    /** Build a closed wire from an ordered polygon; returns wire or null. */
    const makePolygonWire = (pts: number[][]): unknown | null => {
      try {
        // BRepBuilderAPI_MakePolygon_1: default ctor + Add_1(gp_Pnt) + Wire()
        // Much faster than per-edge MakeEdge approach.
        const pm = new oc.BRepBuilderAPI_MakePolygon_1();
        for (const p of pts) {
          const gpt = new oc.gp_Pnt_3(p[0]!, p[1]!, p[2]!);
          pm.Add_1(gpt);
          try { gpt.delete(); } catch { /**/ }
        }
        pm.Close();
        if (!pm.IsDone()) { try { pm.delete(); } catch { /**/ } return null; }
        const wire = pm.Wire();
        try { pm.delete(); } catch { /**/ }
        return wire;
      } catch { return null; }
    };

    /** Slower but reliable fallback: MakeEdge_3 + MakeWire_1. */
    const makeEdgeWire = (pts: number[][]): unknown | null => {
      try {
        const wm = new oc.BRepBuilderAPI_MakeWire_1();
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i]!, b = pts[(i+1) % pts.length]!;
          const pa = new oc.gp_Pnt_3(a[0]!, a[1]!, a[2]!);
          const pb = new oc.gp_Pnt_3(b[0]!, b[1]!, b[2]!);
          const em = new oc.BRepBuilderAPI_MakeEdge_3(pa, pb);
          try { pa.delete(); pb.delete(); } catch { /**/ }
          if (em.IsDone()) wm.Add_1(em.Edge());
          try { em.delete(); } catch { /**/ }
        }
        if (!wm.IsDone()) { try { wm.delete(); } catch { /**/ } return null; }
        const wire = wm.Wire();
        try { wm.delete(); } catch { /**/ }
        return wire;
      } catch { return null; }
    };

    const makeWire = (pts: number[][]): unknown | null => makePolygonWire(pts) ?? makeEdgeWire(pts);

    let regionFaces = 0;
    let triFaces = 0;

    /** Add a single triangle (by index) to the sewer as a polygon face. */
    const addTriFace = (ti: number): void => {
      const { triangles, positions } = mesh;
      const a = triangles[ti*3]!, b = triangles[ti*3+1]!, c = triangles[ti*3+2]!;
      try {
        const pa = new oc.gp_Pnt_3(positions[a*3]!, positions[a*3+1]!, positions[a*3+2]!);
        const pb = new oc.gp_Pnt_3(positions[b*3]!, positions[b*3+1]!, positions[b*3+2]!);
        const pc = new oc.gp_Pnt_3(positions[c*3]!, positions[c*3+1]!, positions[c*3+2]!);
        const pm = new oc.BRepBuilderAPI_MakePolygon_3(pa, pb, pc, true as never);
        try { pa.delete(); pb.delete(); pc.delete(); } catch { /**/ }
        if (pm.IsDone()) {
          const fm = new oc.BRepBuilderAPI_MakeFace_15(pm.Wire(), true);
          if (fm.IsDone()) { sewer.Add(fm.Face()); triFaces++; }
          try { fm.delete(); } catch { /**/ }
        }
        try { pm.delete(); } catch { /**/ }
      } catch {
        const { positions: pos } = mesh;
        try {
          const pa = new oc.gp_Pnt_3(pos[a*3]!, pos[a*3+1]!, pos[a*3+2]!);
          const pb = new oc.gp_Pnt_3(pos[b*3]!, pos[b*3+1]!, pos[b*3+2]!);
          const pc = new oc.gp_Pnt_3(pos[c*3]!, pos[c*3+1]!, pos[c*3+2]!);
          const eAB = new oc.BRepBuilderAPI_MakeEdge_3(pa, pb);
          const eBC = new oc.BRepBuilderAPI_MakeEdge_3(pb, pc);
          const eCA = new oc.BRepBuilderAPI_MakeEdge_3(pc, pa);
          const wm  = new oc.BRepBuilderAPI_MakeWire_1();
          if (eAB.IsDone() && eBC.IsDone() && eCA.IsDone()) {
            wm.Add_1(eAB.Edge()); wm.Add_1(eBC.Edge()); wm.Add_1(eCA.Edge());
            if (wm.IsDone()) {
              const fm = new oc.BRepBuilderAPI_MakeFace_15(wm.Wire(), true);
              if (fm.IsDone()) { sewer.Add(fm.Face()); triFaces++; }
              try { fm.delete(); } catch { /**/ }
            }
          }
          try { wm.delete(); eAB.delete(); eBC.delete(); eCA.delete(); } catch { /**/ }
          try { pa.delete(); pb.delete(); pc.delete(); } catch { /**/ }
        } catch { /**/ }
      }
    };

    // 4a. Planar regions — one B-Rep face per region with optional holes
    for (const region of regions) {
      if (region.length < 2) continue; // curved → handled in 4b/4c

      let addedAsRegion = false;
      try {
        const loops = extractRegionLoops(mesh, region);
        if (loops && loops.outer.length >= 3) {
          const outerWire = makeWire(loops.outer);
          if (outerWire) {
            const fm = new oc.BRepBuilderAPI_MakeFace_15(outerWire as never, true);
            if (fm.IsDone()) {
              for (const hole of loops.holes) {
                if (hole.length < 3) continue;
                const hw = makeWire(hole);
                if (hw) { try { fm.Add(hw as never); } catch { /**/ } }
              }
              sewer.Add(fm.Face());
              addedAsRegion = true;
              regionFaces++;
            }
            try { fm.delete(); } catch { /**/ }
          }
        }
      } catch { /**/ }

      if (!addedAsRegion) {
        // Planar region whose boundary loop is non-manifold — per-triangle fallback.
        for (const ti of region) addTriFace(ti);
      }
    }

    // 4b. Analytic curved faces (cylinders and spheres detected by PCA/LSQ fit).
    let analyticFaces = 0;
    for (const entry of analyticEntries) {
      const face = entry.kind === "cylinder"
        ? this.makeCylinderFace(entry.fit)
        : this.makeSphereFace(entry.fit, mesh, entry.cluster);
      if (face) {
        sewer.Add(face as never);
        analyticFaces++;
      } else {
        for (const ti of entry.cluster) addTriFace(ti);
      }
    }

    // 4c. Remaining curved triangles that failed all analytic fits.
    for (const ti of fallbackTris) addTriFace(ti);

    if (regionFaces + triFaces + analyticFaces === 0) {
      throw new Error("No B-Rep faces could be built from this STL.");
    }

    // ── 5. Sew ─────────────────────────────────────────────────────────────
    sewer.Perform(this.track(new oc.Message_ProgressRange_1()));
    const sewedShape: TopoDS_Shape = this.track(sewer.SewedShape());
    try { sewer.delete(); } catch { /**/ }

    // ── 6. Try to close into a solid (BRepBuilderAPI_MakeSolid_3) ──────────
    let solidShape: TopoDS_Shape = sewedShape;
    try {
      const ms = new oc.BRepBuilderAPI_MakeSolid_3(sewedShape as never);
      if (ms.IsDone()) {
        const s = this.track(ms.Solid());
        if (s && !s.IsNull()) solidShape = s;
      }
      try { ms.delete(); } catch { /**/ }
    } catch { /**/ }

    // ── 6b. ShapeFix healing — fixes small gaps, bad wires, degenerate edges ─
    // Runs after MakeSolid so healing can promote a poorly-closed shell into a
    // solid, or improve an existing solid's edge/face tolerances.
    try {
      const sf = new oc.ShapeFix_Shape_2(solidShape);
      (sf as unknown as { SetPrecision(v: number): void }).SetPrecision(sewTol);
      sf.Perform(this.track(new oc.Message_ProgressRange_1()));
      const healed = this.track(sf.Shape());
      if (healed && !healed.IsNull()) solidShape = healed;
      try { sf.delete(); } catch { /**/ }
    } catch { /**/ }

    // ── 7. Unify remaining coplanar fragments ──────────────────────────────
    let finalShape: TopoDS_Shape = solidShape;
    try {
      const unify = new oc.ShapeUpgrade_UnifySameDomain_2(solidShape, true, true, false);
      unify.SetAngularTolerance(0.035);
      unify.SetLinearTolerance(sewTol * 2);
      unify.Build();
      const unified = this.track(unify.Shape());
      if (unified && !unified.IsNull()) finalShape = unified;
      try { unify.delete(); } catch { /**/ }
    } catch { /**/ }

    // ── 8. Write STEP ─────────────────────────────────────────────────────
    const ocFs = (oc as unknown as {
      FS: { readFile(p: string): Uint8Array; unlink(p: string): void };
    }).FS;
    const stepOut = "/conv_output.step";
    const writer = this.track(new oc.STEPControl_Writer_1());
    writer.Transfer(finalShape, 0 as never, true, this.track(new oc.Message_ProgressRange_1()));
    writer.Write(stepOut);
    const result = ocFs.readFile(stepOut);
    try { ocFs.unlink(stepOut); } catch { /**/ }
    if (!result || result.length < 50) {
      throw new Error("STEP output is empty — conversion failed.");
    }
    return result;
  }

  /* ── Analytic surface face builders ──────────────────────────────────── */

  /**
   * Creates an OCCT Geom_CylindricalSurface face from a cylinder fit.
   * Returns the TopoDS_Face handle, or null if OCCT construction fails.
   * The face UV bounds [thetaMin..thetaMax] × [zMin..zMax] cover exactly
   * the triangulated region — full circles use [0, 2π].
   */
  private makeCylinderFace(fit: CylinderFit): unknown | null {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const oc = this.oc as any;
    try {
      const [ox, oy, oz] = fit.origin;
      const [ax, ay, az] = fit.axis;
      const [ux, uy, uz] = fit.frame.u;
      const gO   = new oc.gp_Pnt_3(ox, oy, oz);
      const gA   = new oc.gp_Dir_4(ax, ay, az);
      const gX   = new oc.gp_Dir_4(ux, uy, uz);
      const ax3  = new oc.gp_Ax3_3(gO, gA, gX);
      const surf = new oc.Geom_CylindricalSurface_2(ax3, fit.radius);
      const fm   = new oc.BRepBuilderAPI_MakeFace_14(
        surf as never, fit.thetaMin, fit.thetaMax, fit.zMin, fit.zMax, 1e-6,
      );
      try { gO.delete(); gA.delete(); gX.delete(); ax3.delete(); surf.delete(); } catch { /**/ }
      if (!fm.IsDone()) { try { fm.delete(); } catch { /**/ } return null; }
      const face = fm.Face();
      try { fm.delete(); } catch { /**/ }
      return face;
    } catch { return null; }
  }

  /**
   * Creates an OCCT Geom_SphericalSurface face from a sphere fit.
   * Orients the sphere's north pole toward the cluster centroid so the
   * region sits near the parameterisation's equator, minimising UV distortion.
   */
  private makeSphereFace(fit: SphereFit, mesh: WeldedMesh, cluster: number[]): unknown | null {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const oc = this.oc as any;
    try {
      const [cx, cy, cz] = fit.center;

      // North-pole direction = from sphere centre toward region centroid.
      const vSet = new Set<number>();
      for (const t of cluster) {
        vSet.add(mesh.triangles[t * 3]!);
        vSet.add(mesh.triangles[t * 3 + 1]!);
        vSet.add(mesh.triangles[t * 3 + 2]!);
      }
      let sx = 0, sy = 0, sz = 0;
      for (const vi of vSet) {
        sx += mesh.positions[vi * 3]! - cx;
        sy += mesh.positions[vi * 3 + 1]! - cy;
        sz += mesh.positions[vi * 3 + 2]! - cz;
      }
      const sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      const npx = sx / sl, npy = sy / sl, npz = sz / sl;

      const frame = makeOrthonormalFrame(npx, npy, npz);

      // Compute UV bounds (latitude V, longitude U) for all cluster vertices.
      let uMin = Infinity, uMax = -Infinity;
      let vMin = Infinity, vMax = -Infinity;
      const uLons: number[] = [];
      for (const vi of vSet) {
        const dx = (mesh.positions[vi * 3]! - cx) / fit.radius;
        const dy = (mesh.positions[vi * 3 + 1]! - cy) / fit.radius;
        const dz = (mesh.positions[vi * 3 + 2]! - cz) / fit.radius;
        const lat = Math.asin(Math.max(-1, Math.min(1, dx * npx + dy * npy + dz * npz)));
        const lon = Math.atan2(
          dx * frame.v[0] + dy * frame.v[1] + dz * frame.v[2],
          dx * frame.u[0] + dy * frame.u[1] + dz * frame.u[2],
        );
        if (lat < vMin) vMin = lat; if (lat > vMax) vMax = lat;
        if (lon < uMin) uMin = lon; if (lon > uMax) uMax = lon;
        uLons.push(lon);
      }

      // Detect full vs partial sphere using largest angular gap.
      uLons.sort((a, b) => a - b);
      let maxGap = uLons[0]! + 2 * Math.PI - uLons[uLons.length - 1]!;
      for (let i = 1; i < uLons.length; i++) {
        const g = uLons[i]! - uLons[i - 1]!;
        if (g > maxGap) maxGap = g;
      }
      if (maxGap < 0.15) { uMin = -Math.PI; uMax = Math.PI; }

      // Add small margin; clamp to valid sphere UV range.
      const EPS = 0.02;
      vMin = Math.max(-Math.PI / 2, vMin - EPS);
      vMax = Math.min( Math.PI / 2, vMax + EPS);
      uMin = Math.max(-Math.PI, uMin - EPS);
      uMax = Math.min( Math.PI, uMax + EPS);

      const gO   = new oc.gp_Pnt_3(cx, cy, cz);
      const gNP  = new oc.gp_Dir_4(npx, npy, npz);
      const gX   = new oc.gp_Dir_4(frame.u[0], frame.u[1], frame.u[2]);
      const ax3  = new oc.gp_Ax3_3(gO, gNP, gX);
      const surf = new oc.Geom_SphericalSurface_2(ax3, fit.radius);
      const fm   = new oc.BRepBuilderAPI_MakeFace_14(
        surf as never, uMin, uMax, vMin, vMax, 1e-6,
      );
      try { gO.delete(); gNP.delete(); gX.delete(); ax3.delete(); surf.delete(); } catch { /**/ }
      if (!fm.IsDone()) { try { fm.delete(); } catch { /**/ } return null; }
      const face = fm.Face();
      try { fm.delete(); } catch { /**/ }
      return face;
    } catch { return null; }
  }

  /* ── Faceted-compound fallback for curved/organic meshes ──────────────── */
  // Splits triangles into chunks of CHUNK_SIZE, sews each chunk into a shell,
  // then transfers each shell individually to the STEP writer.
  // This avoids the TopoDS_Compound → STEPControl_Writer type mismatch that
  // causes Transfer to silently fail in the OCCT WASM binding.
  private buildFacetedCompound(mesh: WeldedMesh): Uint8Array {
    const oc = this.oc as OcAny;
    const ocFs = (oc as unknown as {
      FS: { readFile(p: string): Uint8Array; unlink(p: string): void };
    }).FS;

    const { positions, triangles } = mesh;
    const totalTris  = triangles.length / 3;
    const CHUNK_SIZE = 3_000;

    const toInt = (v: unknown): number =>
      typeof v === "number" ? v : (v as { value: number }).value ?? -1;

    const stepOut = "/conv_faceted.step";
    const writer  = this.track(new oc.STEPControl_Writer_1());
    let sectionsWritten = 0;

    for (let chunkStart = 0; chunkStart < totalTris; chunkStart += CHUNK_SIZE) {
      const chunkEnd = Math.min(chunkStart + CHUNK_SIZE, totalTris);
      const sewer = new oc.BRepBuilderAPI_Sewing(0.01, true, true, false, false);
      let sewFaces = 0;

      for (let i = chunkStart; i < chunkEnd; i++) {
        const a = triangles[i * 3]!, b = triangles[i * 3 + 1]!, c = triangles[i * 3 + 2]!;
        try {
          const pa = new oc.gp_Pnt_3(positions[a*3]!, positions[a*3+1]!, positions[a*3+2]!);
          const pb = new oc.gp_Pnt_3(positions[b*3]!, positions[b*3+1]!, positions[b*3+2]!);
          const pc = new oc.gp_Pnt_3(positions[c*3]!, positions[c*3+1]!, positions[c*3+2]!);
          try {
            let added = false;
            try {
              const pm = new oc.BRepBuilderAPI_MakePolygon_3(pa as never, pb as never, pc as never, true as never);
              if (pm.IsDone()) {
                const fm = new oc.BRepBuilderAPI_MakeFace_15(pm.Wire(), true);
                if (fm.IsDone()) { sewer.Add(fm.Face()); sewFaces++; added = true; }
                try { fm.delete(); } catch { /**/ }
              }
              try { pm.delete(); } catch { /**/ }
            } catch { /**/ }
            if (!added) {
              const eAB = new oc.BRepBuilderAPI_MakeEdge_3(pa, pb);
              const eBC = new oc.BRepBuilderAPI_MakeEdge_3(pb, pc);
              const eCA = new oc.BRepBuilderAPI_MakeEdge_3(pc, pa);
              const wm  = new oc.BRepBuilderAPI_MakeWire_1();
              if (eAB.IsDone() && eBC.IsDone() && eCA.IsDone()) {
                wm.Add_1(eAB.Edge()); wm.Add_1(eBC.Edge()); wm.Add_1(eCA.Edge());
                if (wm.IsDone()) {
                  const fm = new oc.BRepBuilderAPI_MakeFace_15(wm.Wire(), true);
                  if (fm.IsDone()) { sewer.Add(fm.Face()); sewFaces++; }
                  try { fm.delete(); } catch { /**/ }
                }
              }
              try { wm.delete(); eAB.delete(); eBC.delete(); eCA.delete(); } catch { /**/ }
            }
          } finally {
            try { pa.delete(); pb.delete(); pc.delete(); } catch { /**/ }
          }
        } catch { /**/ }
      }

      if (sewFaces > 0) {
        try {
          sewer.Perform(this.track(new oc.Message_ProgressRange_1()));
          const chunk = this.track(sewer.SewedShape());
          // SewedShape returns a proper TopoDS_Shape — Transfer handles it correctly
          if (chunk && !(chunk as { IsNull(): boolean }).IsNull()) {
            const status = toInt(
              writer.Transfer(chunk, 0 as never, true, this.track(new oc.Message_ProgressRange_1())),
            );
            if (status === 1) sectionsWritten++;
          }
        } catch { /**/ }
      }
      try { sewer.delete(); } catch { /**/ }
    }

    if (sectionsWritten === 0) {
      throw new Error(
        "Faceted STEP: no geometry could be transferred — mesh may be degenerate.",
      );
    }

    writer.Write(stepOut);
    const result = ocFs.readFile(stepOut);
    try { ocFs.unlink(stepOut); } catch { /**/ }

    if (!result || result.length < 50) {
      throw new Error("Faceted STEP output is empty — conversion failed.");
    }
    return result;
  }

  dispose(): void {
    for (let i = this.garbage.length - 1; i >= 0; i--) {
      try { this.garbage[i]!.delete(); } catch { /* ignore double-free */ }
    }
    this.garbage.length = 0;
  }
}

// STL parsing and mesh helpers live in ./mesh-to-brep.ts
