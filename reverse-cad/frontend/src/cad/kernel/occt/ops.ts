import * as THREE from "three";
import type { OpenCascadeInstance, TopoDS_Shape } from "opencascade.js";
import { createZip } from "../../../lib/zip";
import type { MeshResult } from "../types";
import type { SketchDef, SketchSegment, SketchPlane } from "../../dsl";
import { analyzeSketchChain, weldSketchChain, formatGapError } from "../../sketch-wire";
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
import { meshToFacetedStep, type StepProgress } from "./mesh-to-step";
import { importedSolidBytes } from "../../imported-solids";
import { readStepBytes } from "../../../reconstruct/step-reader";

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

/**
 * Chord deflection for tessellation. It must scale with the shape rather than be
 * a fixed absolute — 0.1mm is right for a 200mm bracket but demands 0.1mm
 * accuracy on a 37-metre airliner, which produced 982k triangles.
 *
 * Scale by the SMALLEST bbox dimension, not the diagonal. The diagonal was tried
 * first and regressed zoomed-in quality on grouped parts: seven pizzas unioned
 * into one color() part span 4.1m, so a 165mm disc inside it was meshed at ~1mm
 * and came out visibly faceted. The smallest dimension approximates local feature
 * size — for a curved body it tracks the smallest radius, and for a flat plate it
 * costs nothing because a plate is 12 triangles at any deflection.
 */
const LIN_DEFLECTION_RATIO = 0.0006;
const LIN_DEFLECTION_MIN   = 0.08;
const LIN_DEFLECTION_MAX   = 3.0;
// Radians between adjacent surface normals. For a REVOLVED or swept surface
// OCCT drives the sweep step from this, not from the linear deflection, so 0.4
// rad (23 deg) meant every revolve got ~16 segments per turn however fine the
// linear tolerance was — the finned sleeve's curves came out visibly polygonal
// at 0.08 mm linear. 0.2 rad (11.5 deg, ~31 per turn) reads as smooth; measured
// cost across the reference set is +15% to +78% triangles, worst case 21k.
const ANG_DEFLECTION = 0.1;
// The angular rule alone has no lower end: a 0.5 mm edge round gets the same 16 facets per quarter
// turn as a 50 mm boss, each 0.05 mm long. A part with every edge broken at the minimum radius
// (fillet(part, r, "break")) went from 22 000 to 293 000 triangles that way and took minutes to
// mesh. Facets shorter than this are not made for the picture on screen: a 0.5 round still gets
// five to a quarter turn, anything of radius 1.5 or more is meshed exactly as before.
const MESH_MIN_FACET = 0.15;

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

/**
 * A boolean that failed, or produced a shape the geometry says is impossible.
 * Distinct from a generic Error so the fuzzy-retry paths inside union() and
 * subtract() re-throw it instead of treating it as a reason to try again.
 */
export class BooleanError extends Error {}

/**
 * A kernel object reached through bindings the typings do not describe the way they behave
 * (out-parameters, overloads by suffix): used as it is, and checked by the tests, not the compiler.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

/** A point, as three numbers. */
type Triple = [number, number, number];

/** An edge as the rounding code sees it: where it is, where it ends and in which directions, and whether it is sharp. */
type EdgeInfo = {
  edge: TopoDS_Shape;
  mid: Triple;
  /** Its two end points, as keys (edges that share a key share a corner). */
  ends: [string, string];
  /** The direction of the curve at each end (unit vectors). */
  dirs: [Triple, Triple];
  sharp: boolean;
};

export class OcctOps {
  private garbage: Deletable[] = [];
  private readonly meshPurpose: unknown;
  /** True after a fromStlToStep call that used the faceted-compound fallback. */
  lastConversionFaceted = false;
  /** While true, toMesh also works out the solid's bounding box on its surfaces (TopologyMap.exactBox). */
  exactBoxNext = false;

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

  /**
   * A true helical tube — ONE continuous swept surface, no joints.
   *
   * Chording a helix out of cylinders leaves a topological edge ring at every
   * joint: the wire coil (#48) drew 144 of them and the seams were the whole
   * complaint. No loft can stand in, either. A sketch can only sit on a
   * principal plane, and such a plane cuts the wire at the helix angle — for
   * that coil 14.86 deg — so circular sections flatten it to a ribbon (353 mm3
   * against 1378, exactly sin(14.86 deg) of it) and the true elliptical
   * sections self-intersect whatever their spacing.
   *
   * The clean construction: a helix is a straight LINE in the (u,v) parameter
   * space of a cylinder, so MakeEdge(line2d, cylindricalSurface) is the spine
   * exactly — not an approximation — and MakePipe sweeps a disc along it.
   */
  helix(coilDia: number, pitch: number, turns: number, wireDia: number): TopoDS_Shape {
    const oc = this.oc as OcAny;
    const R = coilDia / 2;
    const wr = wireDia / 2;
    const slope = pitch / (2 * Math.PI);   // dv/du on the cylinder

    const origin = this.track(new oc.gp_Pnt_3(0, 0, 0));
    const dz = this.track(new oc.gp_Dir_4(0, 0, 1));
    const dx = this.track(new oc.gp_Dir_4(1, 0, 0));
    const ax3 = this.track(new oc.gp_Ax3_3(origin, dz, dx));
    const cyl = this.track(new oc.gp_Cylinder_2(ax3, R));
    const surf = this.track(new oc.Geom_CylindricalSurface_2(cyl));
    const hSurf = this.track(new oc.Handle_Geom_Surface_2(surf));

    const p2d = this.track(new oc.gp_Pnt2d_3(0, 0));
    const d2d = this.track(new oc.gp_Dir2d_4(1, slope));
    const line = this.track(new oc.Geom2d_Line_3(p2d, d2d));
    const hLine = this.track(new oc.Handle_Geom2d_Curve_2(line));

    // The 2D line is parameterised by arc length in (u,v), so u = t / |(1,slope)|.
    const tEnd = 2 * Math.PI * turns * Math.sqrt(1 + slope * slope);
    const em = this.track(new oc.BRepBuilderAPI_MakeEdge_31(hLine, hSurf, 0, tEnd));
    const edge = this.track(em.Edge());
    (oc.BRepLib as unknown as OcAny).BuildCurves3d_2(edge);   // give the pcurve a 3D curve
    const spine = this.track(new oc.BRepBuilderAPI_MakeWire_2(edge));

    // Profile: a disc at the spine's start, square to the tangent there.
    const tl = Math.hypot(R, slope);
    const start = this.track(new oc.gp_Pnt_3(R, 0, 0));
    const tdir = this.track(new oc.gp_Dir_4(0, R / tl, slope / tl));
    const pax = this.track(new oc.gp_Ax2_3(start, tdir));
    const circ = this.track(new oc.gp_Circ_2(pax, wr));
    const ce = this.track(new oc.BRepBuilderAPI_MakeEdge_8(circ));
    const cw = this.track(new oc.BRepBuilderAPI_MakeWire_2(this.track(ce.Edge())));
    const cf = this.track(new oc.BRepBuilderAPI_MakeFace_15(cw.Wire(), true));

    const pipe = this.track(new oc.BRepOffsetAPI_MakePipe_1(spine.Wire(), cf.Face()));
    pipe.Build(this.track(new oc.Message_ProgressRange_1()));
    return this.track(pipe.Shape());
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
      if (op.IsDone()) return this.checkBooleanResult("union", this.refine(this.track(op.Shape())), a, b);
    } catch (e) {
      if (e instanceof BooleanError) throw e;
      /* fall through to fuzzy retry */
    }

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
        if (op.IsDone()) return this.checkBooleanResult("union", this.refine(this.track(op.Shape())), a, b);
      }
    } catch (e) {
      if (e instanceof BooleanError) throw e;
      /* fall through */
    }

    // No silent fallback. Returning `a` here deleted whole features while the
    // model still "built": the wall hook (2026-09-11) lost its entire hook and
    // went on to pass its dimension check, because the only trace was a
    // console.warn that a headless build never shows anyone.
    throw new BooleanError(
      "union() failed — the two shapes could not be fused, even with a fuzzy tolerance.\n" +
      this.describeOperands(a, b) +
      "\nUsually one operand is non-manifold or self-intersecting, or they meet only tangentially. " +
      "Give them a real overlap (2 mm is plenty) instead of a grazing contact, or fuse in an order " +
      "that never pairs those two shapes directly.",
    );
  }

  subtract(a: TopoDS_Shape, b: TopoDS_Shape): TopoDS_Shape {
    const oc = this.oc;
    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Cut_3(a, b, range));
      op.Build(this.track(new oc.Message_ProgressRange_1()));
      if (op.IsDone()) return this.checkBooleanResult("subtract", this.refine(this.track(op.Shape())), a, b);
    } catch (e) {
      if (e instanceof BooleanError) throw e;
      /* fall through to fuzzy retry */
    }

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
        if (op.IsDone()) return this.checkBooleanResult("subtract", this.refine(this.track(op.Shape())), a, b);
      }
    } catch (e) {
      if (e instanceof BooleanError) throw e;
      /* fall through */
    }

    throw new BooleanError(
      "subtract() failed — the tool could not be cut from the target, even with a fuzzy tolerance.\n" +
      this.describeOperands(a, b) +
      "\nCheck the tool actually passes through the material, and that it is sized to just clear the " +
      "feature rather than being many times larger than the part.",
    );
  }

  /** Operand sizes and positions, so a boolean error is something you can act on. */
  private describeOperands(a: TopoDS_Shape, b: TopoDS_Shape): string {
    const f = (n: number) => (Math.round(n * 100) / 100).toString();
    const one = (s: TopoDS_Shape, name: string) => {
      try {
        const t = this.computeShapeBBox(s);
        return `  ${name}: ${f(t.xMax - t.xMin)} x ${f(t.yMax - t.yMin)} x ${f(t.zMax - t.zMin)} mm ` +
               `at x[${f(t.xMin)}, ${f(t.xMax)}] y[${f(t.yMin)}, ${f(t.yMax)}] z[${f(t.zMin)}, ${f(t.zMax)}]`;
      } catch { return `  ${name}: (bounding box unavailable)`; }
    };
    return `${one(a, "first ")}\n${one(b, "second")}`;
  }

  /**
   * A boolean that reports success can still be wrong, and silently so.
   *
   * Two invariants hold for any shapes, whatever their form: a FUSE can only add
   * material, so its result must still contain both operands; a CUT can only
   * remove material, so its result can never grow past the target. Checking them
   * converts two failure modes that used to reach the user as finished models
   * into build errors — a fuse that quietly dropped an operand, and a cut with
   * an oversized tool that corrupted the solid instead of cutting it (that one
   * grew a part 4 mm behind its own back face and still passed its size check).
   */
  private checkBooleanResult(
    op: "union" | "subtract",
    result: TopoDS_Shape,
    a: TopoDS_Shape,
    b: TopoDS_Shape,
  ): TopoDS_Shape {
    // Booleans legitimately move a boundary by tolerance; 0.05 mm is well below
    // any real feature and well above that noise.
    const TOL = 0.05;
    let r: BBox, ba: BBox, bb: BBox;
    // Quick boxes first. An exact box costs seconds on a solid whose every edge is rounded (each
    // blend face is searched for its extremes), and this guard measured three of them after
    // EVERY boolean: a cut on such a part took 20 s, of which the cut itself was one. The quick
    // box of a shape can only be too big, never too small, and it over-states both sides of the
    // comparison alike - so when the quick boxes agree, the result is sound. Only when they
    // disagree is it measured exactly, which is what decides: a sound result is never rejected
    // on a quick box's word (that is what made pipe bends fail, see computeShapeBBox).
    try {
      const qr = this.computeShapeBBox(result, "quick"), qa = this.computeShapeBBox(a, "quick"), qb = this.computeShapeBBox(b, "quick");
      const inside = (inner: BBox, outer: BBox) =>
        outer.xMin <= inner.xMin + TOL && outer.xMax >= inner.xMax - TOL &&
        outer.yMin <= inner.yMin + TOL && outer.yMax >= inner.yMax - TOL &&
        outer.zMin <= inner.zMin + TOL && outer.zMax >= inner.zMax - TOL;
      if (op === "union" ? inside(qa, qr) && inside(qb, qr) : inside(qr, qa)) return result;
    } catch { /* measured exactly below */ }
    try {
      r = this.computeShapeBBox(result);
      ba = this.computeShapeBBox(a);
      bb = this.computeShapeBBox(b);
    } catch {
      return result; // cannot measure it — do not invent a failure
    }
    const f = (n: number) => (Math.round(n * 100) / 100).toString();
    const span = (x: BBox) => `${f(x.xMax - x.xMin)} x ${f(x.yMax - x.yMin)} x ${f(x.zMax - x.zMin)}`;
    const at = (x: BBox) => `x[${f(x.xMin)}, ${f(x.xMax)}] y[${f(x.yMin)}, ${f(x.yMax)}] z[${f(x.zMin)}, ${f(x.zMax)}]`;

    if (op === "union") {
      const contains = (inner: BBox) =>
        r.xMin <= inner.xMin + TOL && r.xMax >= inner.xMax - TOL &&
        r.yMin <= inner.yMin + TOL && r.yMax >= inner.yMax - TOL &&
        r.zMin <= inner.zMin + TOL && r.zMax >= inner.zMax - TOL;
      const lostA = !contains(ba);
      const lostB = !contains(bb);
      if (lostA || lostB) {
        const lost = lostB && !lostA ? bb : ba;
        throw new BooleanError(
          `union() reported success but DROPPED the ${lostB && !lostA ? "second" : "first"} shape — ` +
          "a fuse can only add material, so the result must still contain both operands.\n" +
          this.describeOperands(a, b) +
          `\n  result: ${span(r)} mm at ${at(r)} — too small to contain ${span(lost)} mm.\n` +
          "The operands are probably touching tangentially rather than overlapping. Give them a real " +
          "overlap, or fuse in an order that never pairs those two shapes directly.",
        );
      }
    } else {
      const grew =
        r.xMin < ba.xMin - TOL || r.xMax > ba.xMax + TOL ||
        r.yMin < ba.yMin - TOL || r.yMax > ba.yMax + TOL ||
        r.zMin < ba.zMin - TOL || r.zMax > ba.zMax + TOL;
      if (grew) {
        throw new BooleanError(
          "subtract() reported success but the result is BIGGER than what it cut from — " +
          "a cut can only remove material, so this shape is corrupt rather than cut.\n" +
          `  target: ${span(ba)} mm at ${at(ba)}\n` +
          `  tool:   ${span(bb)} mm at ${at(bb)}\n` +
          `  result: ${span(r)} mm at ${at(r)}\n` +
          "A cutting tool many times larger than the material it passes through is the usual cause. " +
          "Size it to just clear the feature.",
        );
      }
    }
    return result;
  }

  intersect(a: TopoDS_Shape, b: TopoDS_Shape): TopoDS_Shape {
    const oc = this.oc;
    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Common_3(a, b, range));
      op.Build(this.track(new oc.Message_ProgressRange_1()));
      if (op.IsDone()) return this.refine(this.track(op.Shape()));
    } catch { /* fall through to fuzzy retry */ }

    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Common_3(a, b, range));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const opAny = op as unknown as Record<string, any>;
      if (typeof opAny.SetFuzzyValue === "function") {
        opAny.SetFuzzyValue(1e-4);
        op.Build(this.track(new oc.Message_ProgressRange_1()));
        if (op.IsDone()) return this.refine(this.track(op.Shape()));
      }
    } catch { /* fall through */ }

    console.warn("intersect() failed — shapes may not overlap or are non-manifold. Returning first operand.");
    return a;
  }

  shell(shape: TopoDS_Shape, thickness: number): TopoDS_Shape {
    const oc = this.oc as OcAny;
    if (thickness <= 0) throw new Error("shell() thickness must be positive.");

    const openFace = this.shellFindTopFace(shape);

    try {
      const faceList = this.track(new oc.TopTools_ListOfShape_1());
      if (openFace) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const listAny = faceList as unknown as Record<string, any>;
        if (typeof listAny.Append_1 === "function") listAny.Append_1(openFace);
        else if (typeof listAny.Append === "function") listAny.Append(openFace);
      }

      const offset = -Math.abs(thickness);
      const tol = 1e-3;

      // Try the newer OCC 7 API: default ctor + MakeThickSolidByJoin
      if (typeof oc.BRepOffsetAPI_MakeThickSolid === "function") {
        try {
          const maker = this.track(new oc.BRepOffsetAPI_MakeThickSolid());
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const makerAny = maker as unknown as Record<string, any>;
          if (typeof makerAny.MakeThickSolidByJoin === "function") {
            makerAny.MakeThickSolidByJoin(shape, faceList, offset, tol);
            maker.Build(this.track(new oc.Message_ProgressRange_1()));
            if (maker.IsDone()) return this.track(maker.Shape());
          }
        } catch { /* try next variant */ }
      }

      // Older / direct constructor variants
      for (const ctorName of ["BRepOffsetAPI_MakeThickSolid_1", "BRepOffsetAPI_MakeThickSolid_2"]) {
        if (typeof oc[ctorName] === "function") {
          try {
            const maker = this.track(new oc[ctorName](shape, faceList, offset, tol, 0, false, false, 0, false));
            maker.Build(this.track(new oc.Message_ProgressRange_1()));
            if (maker.IsDone()) return this.track(maker.Shape());
          } catch { /* try next */ }
        }
      }
    } catch (e) {
      console.warn(`shell() outer error: ${(e as Error).message}`);
    }

    // (said, not passed over: a part that was to be hollow and is solid is not the part that was written)
    this.note(`shell ${thickness}: the kernel could not hollow this shape — it is still SOLID. Build the hollow as its own solid and subtract it`);
    return shape;
  }

  /**
   * Mould draft: every face that runs ALONG the pull direction is tilted by `angleDeg` about
   * the line where it crosses the neutral plane (the plane square to the pull direction at
   * `neutral` along it), so the cross-section there stays exactly as built.
   *
   * A POSITIVE angle makes the shape SMALLER the further it goes in the +direction from the
   * neutral plane — a moulded part narrowing towards the closed end of its cavity. The same
   * call on the solid that will be cut out as the hollow narrows that too, which keeps the
   * wall between them at one thickness.
   *
   * Flat faces become tilted flat faces, a rounded vertical corner becomes a cone. Faces that
   * do not run along the pull direction (top, bottom, fillets, holes across it) are left alone.
   *
   * Until 2026-10-12 this asked the library for a constructor that this build does not have
   * and returned the shape UNCHANGED, with a console warning nobody reads: no model could have
   * a draft angle, and nothing said so. What cannot be done now leaves a note (takeNotes).
   */
  draft(shape: TopoDS_Shape, angleDeg: number, direction: "x" | "y" | "z" = "z", neutral = 0): TopoDS_Shape {
    const oc = this.oc as Loose;
    if (!(Math.abs(angleDeg) > 1e-9)) return shape;
    const said = `draft ${angleDeg}° along ${direction}`;
    const d: Triple = direction === "x" ? [1, 0, 0] : direction === "y" ? [0, 1, 0] : [0, 0, 1];
    const sEnum = (oc.GeomAbs_SurfaceType ?? {}) as Record<string, unknown>;
    const along = (dir: Loose): number => Math.abs((dir.X() as number) * d[0] + (dir.Y() as number) * d[1] + (dir.Z() as number) * d[2]);
    /** Does this face run along the pull direction (a wall), so that it is one to tilt? */
    const isWall = (face: TopoDS_Shape): boolean => {
      let adaptor: Loose = null;
      try {
        adaptor = new oc.BRepAdaptor_Surface_2(face, true);
        const st: unknown = adaptor.GetType();
        if (st === sEnum.GeomAbs_Plane) {
          const pln = adaptor.Plane();
          try { return along(pln.Axis().Direction()) < 1e-6; } finally { pln.delete(); }
        }
        if (st === sEnum.GeomAbs_Cylinder) {
          const cyl = adaptor.Cylinder();
          try { return along(cyl.Axis().Direction()) > 1 - 1e-9; } finally { cyl.delete(); }
        }
        return false;
      } catch {
        return false;
      } finally {
        adaptor?.delete();
      }
    };
    const attempt = (sign: number): { out: TopoDS_Shape; asked: number; refused: number } | null => {
      let drafter: Loose;
      try { drafter = this.track(new oc.BRepOffsetAPI_DraftAngle_2(shape)); } catch { return null; }
      const pull = this.track(new oc.gp_Dir_4(d[0], d[1], d[2]));
      const at = this.track(new oc.gp_Pnt_3(d[0] * neutral, d[1] * neutral, d[2] * neutral));
      const plane = this.track(new oc.gp_Pln_3(at, pull));
      const angle = (sign * angleDeg * Math.PI) / 180;
      let asked = 0, refused = 0;
      const explorer = this.track(new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_FACE as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never));
      for (; explorer.More(); explorer.Next()) {
        const face = oc.TopoDS.Face_1(explorer.Current());
        if (!isWall(face)) continue;
        asked++;
        try {
          drafter.Add(face, pull, angle, plane, true);
          if (!drafter.AddDone()) { drafter.Remove(face); refused++; }
        } catch {
          refused++;
        }
      }
      if (asked === 0 || refused === asked) return { out: shape, asked, refused };
      try {
        drafter.Build(this.track(new oc.Message_ProgressRange_1()));
        if (!drafter.IsDone()) return null;
        const out = this.track(drafter.Shape()) as TopoDS_Shape;
        if (!out || out.IsNull()) return null;
        const check = new oc.BRepCheck_Analyzer(out, true, false);
        try { if (!check.IsValid_2()) return null; } finally { check.delete(); }
        return this.signedVolume(out) > 0 ? { out, asked, refused } : null;
      } catch {
        return null;
      }
    };
    /** How much of the shape lies beyond the neutral plane (in the +direction): what a positive draft must reduce. */
    const beyond = (s: TopoDS_Shape): number => {
      const big = 1e5;
      try {
        const lo = this.track(new oc.gp_Pnt_3(d[0] ? neutral : -big, d[1] ? neutral : -big, d[2] ? neutral : -big));
        const hi = this.track(new oc.gp_Pnt_3(d[0] ? neutral + big : big, d[1] ? neutral + big : big, d[2] ? neutral + big : big));
        const half = this.track(this.track(new oc.BRepPrimAPI_MakeBox_4(lo, hi)).Shape());
        const op = this.track(new oc.BRepAlgoAPI_Common_3(s, half, this.track(new oc.Message_ProgressRange_1())));
        op.Build(this.track(new oc.Message_ProgressRange_1()));
        return op.IsDone() ? Math.abs(this.signedVolume(this.track(op.Shape()))) : NaN;
      } catch {
        return NaN;
      }
    };

    // The library's sign for the angle follows each face's own orientation; which sign narrows
    // the shape is found by doing it, not assumed. Both are built only if the first widens.
    const before = beyond(shape);
    let result: { out: TopoDS_Shape; asked: number; refused: number } | null = null;
    for (const sign of [1, -1]) {
      const r = attempt(sign);
      if (!r) continue;
      if (r.asked === 0) { this.note(`${said}: the shape has no face that runs along ${direction} — nothing was tilted`); return shape; }
      if (r.refused === r.asked) break;
      const after = beyond(r.out);
      // (no volume beyond the neutral plane to judge by: the part lies on the other side, where
      //  narrowing towards +direction means GROWING away from the plane — judge by the whole)
      const narrower = Number.isFinite(before) && before > 1e-9
        ? after < before
        : Math.abs(this.signedVolume(r.out)) > Math.abs(this.signedVolume(shape));
      if ((angleDeg > 0) === narrower) { result = r; break; }
    }
    if (!result) {
      this.note(`${said}: the kernel could not tilt the faces of this shape — its walls are as built, with NO draft. Draft the plain block before it is rounded or cut, or build the taper as a loft between the outline at the parting plane and the same outline moved in by height × tan(angle)`);
      return shape;
    }
    if (result.refused > 0) {
      this.note(`${said}: ${result.refused} of ${result.asked} faces could not be tilted and are as built`);
    }
    return result.out;
  }

  offset(shape: TopoDS_Shape, distance: number): TopoDS_Shape {
    const oc = this.oc as OcAny;
    const tol = 1e-3;

    // Try modern API: default ctor + PerformByJoin (OCCT 7.x)
    if (typeof oc.BRepOffsetAPI_MakeOffsetShape === "function") {
      try {
        const maker = this.track(new oc.BRepOffsetAPI_MakeOffsetShape());
        const makerAny = maker as unknown as OcAny;
        if (typeof makerAny.PerformByJoin === "function") {
          makerAny.PerformByJoin(shape, distance, tol, 0, false, false, 0, false);
          maker.Build(this.track(new oc.Message_ProgressRange_1()));
          if (maker.IsDone()) return this.track(maker.Shape());
        }
      } catch { /* try next variant */ }
    }

    // Try older direct-constructor variants
    for (const name of ["BRepOffsetAPI_MakeOffsetShape_1", "BRepOffsetAPI_MakeOffsetShape_2"]) {
      if (typeof oc[name] === "function") {
        try {
          const maker = this.track(new oc[name](shape, distance, tol, 0, false, false, 0, false));
          maker.Build(this.track(new oc.Message_ProgressRange_1()));
          if (maker.IsDone()) return this.track(maker.Shape());
        } catch { /* try next */ }
      }
    }

    this.note(`offset ${distance}: the kernel could not offset this shape — it is as built, not offset`);
    return shape;
  }

  /* ----------------------------- direct edits ------------------------------ */
  //
  // Editing a solid that has no history — a piece kept exactly from an imported STEP, or any built
  // part — where a drawing says it differs. (The user's question, 2026-10-13: "can we edit STP
  // directly based on mismatches identified".) Three edits, all on the solid as it stands:
  //
  //   moveFaces    the flat faces at one position along an axis move to another; the rounds that
  //                blend into them move with them, and the walls beside them are continued
  //   stretch      the part is cut square to an axis and everything on one side moves: lengthened
  //                with the cross-section at the cut, or shortened by what is taken out there
  //   resizeRound  every full round face of one radius — a hole, a pin — gets another
  //
  // In a script they are forms of offset(): offset(part, d, "z", 12), offset(part, d, "z", 12,
  // "above"), offset(part, d, "r", 3.5) (cad/dsl.ts). Each one throws when the solid does not
  // have what it names, checks what it made by volume, and leaves a note where the result is not
  // what a designer would have drawn (a step at the joint): nothing is edited by guess.

  private static readonly AXIS_OF: Record<"x" | "y" | "z", Triple> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  /** A flat face is square to an axis within this — the dot product, as cad/model-facts.ts lists them. */
  private static readonly SQUARE = 0.99996;
  /** A face RUNS ALONG an axis (a wall, as far as an edit along that axis goes) within this many degrees. */
  private static readonly ALONG_DEG = 0.5;
  /** A named position finds a face within this (mm): what the report's measurements agree within. */
  private static readonly FACE_AT = 0.05;
  /**
   * What measuring a volume costs on a free-form solid, as a share of it: a 48 000 mm³ moulding read 4 mm³
   * differently after an edit that provably added exactly its cross-section times the distance.
   */
  private static readonly VOLUME_NOISE = 5e-4;

  /** offset(part, distance, where, at[, carry]) as a script writes it: which of the three edits it is. */
  offsetAt(shape: TopoDS_Shape, distance: number, where: "x" | "y" | "z" | "r", at: number, carry?: "above" | "below"): TopoDS_Shape {
    if (where === "r") return this.resizeRound(shape, at, distance);
    return carry ? this.stretch(shape, where, at, distance, carry) : this.moveFaces(shape, where, at, distance);
  }

  /** How a face lies to an axis: square to it, running along it, a flat face leaning between the two, or curved across it. */
  private faceLie(face: TopoDS_Shape, a: Triple): { lie: "square"; facing: 1 | -1 } | { lie: "along" } | { lie: "leaning"; deg: number } | { lie: "round" } {
    const oc = this.oc as Loose;
    const sEnum = (oc.GeomAbs_SurfaceType ?? {}) as Record<string, unknown>;
    const along = (OcctOps.ALONG_DEG * Math.PI) / 180;
    const dot = (dir: Loose): number => (dir.X() as number) * a[0] + (dir.Y() as number) * a[1] + (dir.Z() as number) * a[2];
    let adaptor: Loose = null;
    try {
      adaptor = new oc.BRepAdaptor_Surface_2(face, true);
      const st: unknown = adaptor.GetType();
      if (st === sEnum.GeomAbs_Plane) {
        const pln = adaptor.Plane();
        try {
          // (the surface's own normal; a face laid on it the other way round faces the other way)
          const laid = face.Orientation_1() === oc.TopAbs_Orientation.TopAbs_REVERSED ? -1 : 1;
          const n = laid * (pln.Direct() ? 1 : -1) * dot(pln.Axis().Direction());
          if (Math.abs(n) >= OcctOps.SQUARE) return { lie: "square", facing: n > 0 ? 1 : -1 };
          if (Math.abs(n) <= Math.sin(along)) return { lie: "along" };
          return { lie: "leaning", deg: (Math.asin(Math.min(1, Math.abs(n))) * 180) / Math.PI };
        } finally { pln.delete(); }
      }
      if (st === sEnum.GeomAbs_Cylinder) {
        const cyl = adaptor.Cylinder();
        try { return Math.abs(dot(cyl.Axis().Direction())) >= Math.cos(along) ? { lie: "along" } : { lie: "round" }; } finally { cyl.delete(); }
      }
      if (st === sEnum.GeomAbs_SurfaceOfExtrusion) {
        return Math.abs(dot(adaptor.Direction())) >= Math.cos(along) ? { lie: "along" } : { lie: "round" };
      }
      return { lie: "round" };
    } catch {
      return { lie: "round" };
    } finally {
      adaptor?.delete();
    }
  }

  /** The flat faces of a shape that are square to an axis: where each lies along it, which way it faces, its area. */
  private flatFaces(shape: TopoDS_Shape, axis: "x" | "y" | "z"): Array<{ face: TopoDS_Shape; at: number; facing: 1 | -1; area: number }> {
    const oc = this.oc as Loose;
    const a = OcctOps.AXIS_OF[axis];
    const out: Array<{ face: TopoDS_Shape; at: number; facing: 1 | -1; area: number }> = [];
    const ex = new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_FACE as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never);
    try {
      for (; ex.More(); ex.Next()) {
        const face = oc.TopoDS.Face_1(ex.Current());
        const lie = this.faceLie(face, a);
        if (lie.lie !== "square") { face.delete(); continue; }
        const gp = new oc.GProp_GProps_1();
        try {
          oc.BRepGProp.SurfaceProperties_1(face, gp, false, false);
          const c = gp.CentreOfMass();
          out.push({
            face: this.track(face) as TopoDS_Shape,
            at: (c.X() as number) * a[0] + (c.Y() as number) * a[1] + (c.Z() as number) * a[2],
            facing: lie.facing,
            area: gp.Mass() as number,
          });
          c.delete();
        } finally { gp.delete(); }
      }
    } finally { ex.delete(); }
    return out;
  }

  /** The outward normal of a face at a point on it (null where the surface has none). */
  private outwardNormalAt(face: Loose, pnt: Loose): Triple | null {
    const oc = this.oc as Loose;
    const surf = oc.BRep_Tool.Surface_2(face);
    const uvOf = new oc.ShapeAnalysis_Surface(surf);
    try {
      const uv = uvOf.ValueOfUV(pnt, 1e-6);
      const props = new oc.GeomLProp_SLProps_1(surf, uv.X(), uv.Y(), 1, 1e-6);
      try {
        if (!props.IsNormalDefined()) return null;
        const d = props.Normal();
        const k = face.Orientation_1() === oc.TopAbs_Orientation.TopAbs_REVERSED ? -1 : 1;
        return [k * (d.X() as number), k * (d.Y() as number), k * (d.Z() as number)];
      } finally { props.delete(); uv.delete(); }
    } catch {
      return null;
    } finally { uvOf.delete(); }
  }

  /** What two shapes have in common — and an error, not the first shape, when the kernel cannot say. */
  private common(a: TopoDS_Shape, b: TopoDS_Shape): TopoDS_Shape {
    const oc = this.oc;
    for (const fuzzy of [0, 1e-4]) {
      try {
        const op = this.track(new oc.BRepAlgoAPI_Common_3(a, b, this.track(new oc.Message_ProgressRange_1())));
        if (fuzzy) {
          (op as unknown as Loose).SetFuzzyValue(fuzzy);
          op.Build(this.track(new oc.Message_ProgressRange_1()));
        }
        if (op.IsDone()) return this.refine(this.track(op.Shape()));
      } catch { /* once more with a tolerance, then say so */ }
    }
    throw new BooleanError("the kernel could not work out what two shapes have in common.\n" + this.describeOperands(a, b));
  }

  /** The solids a shape is made of (a boolean's result may be several). */
  private solidsOf(shape: TopoDS_Shape): TopoDS_Shape[] {
    const oc = this.oc as Loose;
    const out: TopoDS_Shape[] = [];
    const ex = new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_SOLID as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never);
    try { for (; ex.More(); ex.Next()) out.push(this.track(oc.TopoDS.Solid_1(ex.Current())) as TopoDS_Shape); } finally { ex.delete(); }
    return out;
  }

  /** A point that lies on a face: the middle of one of its edges (its centroid need not - a ring's is in the hole). */
  private pointOn(face: TopoDS_Shape): Triple | null {
    const oc = this.oc as Loose;
    const ex = new oc.TopExp_Explorer_2(face, oc.TopAbs_ShapeEnum.TopAbs_EDGE as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never);
    try {
      for (; ex.More(); ex.Next()) {
        const edge = oc.TopoDS.Edge_1(ex.Current());
        try {
          if (oc.BRep_Tool.Degenerated(edge)) continue;
          const c = new oc.BRepAdaptor_Curve_2(edge);
          try {
            const p = c.Value(((c.FirstParameter() as number) + (c.LastParameter() as number)) / 2);
            try { return [p.X() as number, p.Y() as number, p.Z() as number]; } finally { p.delete(); }
          } finally { c.delete(); }
        } finally { edge.delete(); }
      }
    } catch { /* no point */ } finally { ex.delete(); }
    return null;
  }

  /** A block spanning `lo`..`hi` along an axis and all of `around` (and a margin) across it. */
  private slabBox(axis: "x" | "y" | "z", lo: number, hi: number, around: BBox, margin: number): TopoDS_Shape {
    const oc = this.oc;
    const min: Triple = [around.xMin - margin, around.yMin - margin, around.zMin - margin];
    const max: Triple = [around.xMax + margin, around.yMax + margin, around.zMax + margin];
    const i = axis === "x" ? 0 : axis === "y" ? 1 : 2;
    min[i] = Math.min(lo, hi); max[i] = Math.max(lo, hi);
    const p = this.track(new oc.gp_Pnt_3(min[0], min[1], min[2]));
    const q = this.track(new oc.gp_Pnt_3(max[0], max[1], max[2]));
    return this.track(this.track(new oc.BRepPrimAPI_MakeBox_4(p, q)).Shape());
  }

  /** A face swept `length` along an axis, as a solid the right way out. */
  private prismAlong(face: TopoDS_Shape, a: Triple, length: number): TopoDS_Shape {
    const oc = this.oc;
    const vec = this.track(new oc.gp_Vec_4(a[0] * length, a[1] * length, a[2] * length));
    const sweep = (f: TopoDS_Shape): TopoDS_Shape => {
      const prism = this.track(new oc.BRepPrimAPI_MakePrism_1(f, vec, false, true));
      prism.Build(this.track(new oc.Message_ProgressRange_1()));
      return this.track(prism.Shape());
    };
    return this.orientSolid(sweep(face), () => sweep(this.track(face.Reversed())));
  }

  /** A solid the kernel calls valid, with its volume the right way round — or an error saying which edit made it otherwise. */
  private soundOrThrow(shape: TopoDS_Shape, said: string): TopoDS_Shape {
    const oc = this.oc as Loose;
    let ok = false;
    try {
      const check = new oc.BRepCheck_Analyzer(shape, true, false);
      try { ok = !!check.IsValid_2(); } finally { check.delete(); }
    } catch { ok = false; }
    if (!ok || !(this.signedVolume(shape) > 0)) {
      throw new BooleanError(`${said}: the kernel did not make a sound solid of it — the part is not edited. Edit it in smaller steps, or at a place where its faces are plainer.`);
    }
    return shape;
  }

  /**
   * offset(part, distance, axis, at) — the flat faces square to `axis` at `at` are moved to
   * `at + distance`.
   *
   * What moves with them: the rounds that blend smoothly into them (and the corner patches
   * between those), so a filleted pocket floor goes deeper with its fillets and a rounded boss
   * grows with its round-over. What stays: everything else — the walls beside the face are
   * continued (straight, along the axis) or cut where the face now is. Material is added where a
   * face moves out of the solid and removed where it moves into it; at one position some faces may
   * do the one and some the other (the two sides of a slot).
   */
  moveFaces(shape: TopoDS_Shape, axis: "x" | "y" | "z", at: number, distance: number): TopoDS_Shape {
    const oc = this.oc as Loose;
    const a = OcctOps.AXIS_OF[axis];
    const AX = axis.toUpperCase();
    const mm = (n: number) => (Math.round(n * 1000) / 1000).toString();
    if (!(Math.abs(distance) > 1e-9)) return shape;
    const said = `offset(…, ${mm(distance)}, "${axis}", ${mm(at)})`;
    const flat = this.flatFaces(shape, axis);
    const chosen = flat.filter((f) => Math.abs(f.at - at) <= OcctOps.FACE_AT);
    if (chosen.length === 0) {
      const have = [...new Set(flat.map((f) => mm(Math.round(f.at * 100) / 100)))].sort((p, q) => Number(p) - Number(q));
      throw new Error(
        `${said}: the solid has no flat face square to ${AX} at ${mm(at)} — ` +
        (have.length ? `its flat faces square to ${AX} are at ${have.join(", ")}` : `it has no flat face square to ${AX} at all`) +
        `. Name a position the build's measurements list ("flat faces at ${AX}").`,
      );
    }
    const HMAX = 0x3fffffff;
    const hashOf = (s: Loose): number => { try { return s.HashCode(HMAX) as number; } catch { return -1; } };
    const isChosen = (f: Loose): boolean => chosen.some((c) => (c.face as Loose).IsSame(f));
    const edgeFaces = this.track(new oc.TopTools_IndexedDataMapOfShapeListOfShape_1());
    oc.TopExp.MapShapesAndAncestors(shape, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_FACE, edgeFaces);
    /** The faces across the edges of a face, with — at the middle of each edge — which way that face looks and the way INTO this one. */
    const across = (face: Loose): Array<{ other: Loose; own: Triple | null; normal: Triple | null; into: Triple | null }> => {
      const out: Array<{ other: Loose; own: Triple | null; normal: Triple | null; into: Triple | null }> = [];
      const ex = new oc.TopExp_Explorer_2(face, oc.TopAbs_ShapeEnum.TopAbs_EDGE as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never);
      try {
        for (; ex.More(); ex.Next()) {
          const edge = oc.TopoDS.Edge_1(ex.Current());   // turned the way the face has it
          try {
            if (oc.BRep_Tool.Degenerated(edge)) continue;
            const i = edgeFaces.FindIndex(edge) as number;
            if (!i) continue;
            const list = edgeFaces.FindFromIndex(i);
            if ((list.Size() as number) !== 2) continue;
            const f1 = oc.TopoDS.Face_1(list.First_1()), f2 = oc.TopoDS.Face_1(list.Last_1());
            const other = f1.IsSame(face) ? f2 : f1;
            if (other.IsSame(face)) continue;             // a seam of the face itself
            const c = new oc.BRepAdaptor_Curve_2(edge);
            const p = new oc.gp_Pnt_1(), v = new oc.gp_Vec_1();
            try {
              c.D1(((c.FirstParameter() as number) + (c.LastParameter() as number)) / 2, p, v);
              const len = Math.hypot(v.X(), v.Y(), v.Z());
              const k = edge.Orientation_1() === oc.TopAbs_Orientation.TopAbs_REVERSED ? -1 : 1;
              const t: Triple | null = len > 1e-12 ? [(k * v.X()) / len, (k * v.Y()) / len, (k * v.Z()) / len] : null;
              const nf = this.outwardNormalAt(face, p);
              // (seen from outside, a face lies to the LEFT of its own edges: normal × direction)
              const into: Triple | null = t && nf ? [nf[1] * t[2] - nf[2] * t[1], nf[2] * t[0] - nf[0] * t[2], nf[0] * t[1] - nf[1] * t[0]] : null;
              out.push({ other: this.track(other), own: nf, normal: this.outwardNormalAt(other, p), into });
            } finally { p.delete(); v.delete(); c.delete(); }
          } finally { edge.delete(); }
        }
      } finally { ex.delete(); }
      return out;
    };
    const SMOOTH = Math.cos(OcctOps.SMOOTH_EDGE_RAD);
    const box = this.computeShapeBBox(shape, "quick");
    const span = Math.max(box.xMax - box.xMin, box.yMax - box.yMin, box.zMax - box.zMin);
    const margin = Math.max(1, span * 0.02);
    const move = this.translation(a[0] * distance, a[1] * distance, a[2] * distance);
    const before = this.signedVolume(shape);
    let out = shape;

    for (const facing of [1, -1] as const) {
      const group = chosen.filter((f) => f.facing === facing);
      if (group.length === 0) continue;
      const outward = facing * distance > 0;
      const nf: Triple = [a[0] * facing, a[1] * facing, a[2] * facing];
      // The rounds that blend into these faces, and what else stands at their edges.
      const blends: Loose[] = [];
      const blendHashes = new Map<number, Loose[]>();
      const inBlends = (f: Loose): boolean => (blendHashes.get(hashOf(f)) ?? []).some((b) => b.IsSame(f));
      const addBlend = (f: Loose) => { blends.push(f); const h = hashOf(f); blendHashes.set(h, [...(blendHashes.get(h) ?? []), f]); };
      const fallingAway: Loose[] = [];           // sharp, not along the axis, and convex: what a face moved IN leaves a sliver under
      for (const g of group) {
        for (const n of across(g.face)) {
          if (isChosen(n.other) || inBlends(n.other)) continue;
          const lie = this.faceLie(n.other, a);
          if (lie.lie === "along" || lie.lie === "square") continue;
          const smooth = !!n.normal && n.normal[0] * nf[0] + n.normal[1] * nf[1] + n.normal[2] * nf[2] >= SMOOTH;
          if (smooth) { addBlend(n.other); continue; }
          const convex = !!n.normal && !!n.into && n.normal[0] * n.into[0] + n.normal[1] * n.into[1] + n.normal[2] * n.into[2] < 0;
          if (convex && !fallingAway.some((f) => f.IsSame(n.other))) fallingAway.push(n.other);
        }
      }
      // (the patch in the corner where two of those rounds meet: it blends into a round, and touches
      //  the face itself at a corner - which the wall below a round never does)
      if (blends.length) {
        const corners: Loose[] = [];
        for (const g of group) {
          const vx = new oc.TopExp_Explorer_2(g.face, oc.TopAbs_ShapeEnum.TopAbs_VERTEX as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never);
          try { for (; vx.More(); vx.Next()) corners.push(this.track(oc.TopoDS.Vertex_1(vx.Current()))); } finally { vx.delete(); }
        }
        const touches = (f: Loose): boolean => {
          const vx = new oc.TopExp_Explorer_2(f, oc.TopAbs_ShapeEnum.TopAbs_VERTEX as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never);
          try {
            for (; vx.More(); vx.Next()) {
              const v = vx.Current();
              if (corners.some((c) => c.IsSame(v))) return true;
            }
            return false;
          } finally { vx.delete(); }
        };
        for (const b of [...blends]) {
          for (const n of across(b)) {
            if (isChosen(n.other) || inBlends(n.other)) continue;
            const lie = this.faceLie(n.other, a);
            if (lie.lie === "along" || lie.lie === "square") continue;
            const smooth = !!n.own && !!n.normal && n.own[0] * n.normal[0] + n.own[1] * n.normal[1] + n.own[2] * n.normal[2] >= SMOOTH;
            if (smooth && touches(n.other)) addBlend(n.other);
          }
        }
      }

      if (blends.length === 0) {
        // Plain faces: what they sweep is added, or taken out.
        if (outward) {
          for (const g of group) out = this.union(out, this.prismAlong(g.face, a, distance));
        } else {
          // INTO the solid. A wall that falls away from the face (a drafted boss, a bevel) is wider
          // behind it, so taking out only what the face sweeps would leave a collar standing around
          // where it now is. Where the layer the face crosses ends at that face - nothing stands
          // on it, no other step lies in it - the whole of that layer goes: the solid is cut there.
          const done = new Set<number>();
          try {
            const layer = this.common(out, this.slabBox(axis, at + distance, at, box, margin));
            for (const piece of this.solidsOf(layer)) {
              const tops = this.flatFaces(piece, axis).filter((f) => f.facing === facing);
              const onTop = tops.filter((f) => Math.abs(f.at - at) <= OcctOps.FACE_AT);
              if (onTop.length === 0) continue;
              const within = this.regionTest(piece);
              const mine = group.map((g, i) => ({ g, i })).filter(({ g }) => {
                const p = this.pointOn(g.face);
                return !!p && within([p[0] - nf[0] * 1e-4, p[1] - nf[1] * 1e-4, p[2] - nf[2] * 1e-4]);
              });
              if (mine.length === 0) continue;
              const topArea = onTop.reduce((sum, f) => sum + f.area, 0);
              const mineArea = mine.reduce((sum, m) => sum + m.g.area, 0);
              const [first, last] = [Math.min(at, at + distance), Math.max(at, at + distance)];
              const anotherStep = tops.some((f) => f.at > first + OcctOps.FACE_AT && f.at < last - OcctOps.FACE_AT);
              if (anotherStep || topArea > mineArea * (1 + 1e-6) + 1e-6) continue;       // something stands on it, or a step lies in it
              // (cut with a block around the piece where nothing else of the solid is inside that block: a clean cut)
              const around = this.computeShapeBBox(piece);
              const block = this.slabBox(axis, at + distance, at + facing * 0.01, around, 0.01);
              const inBlock = Math.abs(this.signedVolume(this.common(out, block)));
              const pieceVolume = Math.abs(this.signedVolume(piece));
              out = this.subtract(out, Math.abs(inBlock - pieceVolume) <= Math.max(1e-4 * pieceVolume, 1e-6) ? block : piece);
              for (const m of mine) done.add(m.i);
            }
          } catch { /* the faces are moved by what they sweep, below */ }
          let swept = false;
          group.forEach((g, i) => {
            if (done.has(i)) return;
            out = this.subtract(out, this.prismAlong(g.face, a, distance));
            swept = true;
          });
          if (swept && fallingAway.length) {
            this.note(
              `${said}: a wall beside the face at ${AX} ${mm(at)} leans away from it, and something stands on the face (or a step lies in the way) - ` +
              `the face is moved by its own outline, which leaves a thin collar where that wall is wider than the face`,
            );
          }
        }
        continue;
      }

      // Faces with rounds: the end of the solid there — faces, rounds and the material just
      // behind them — is taken as one piece and moved; behind it the solid is continued with its
      // own cross-section (moved out) or shortened by what the piece now covers (moved in).
      const cap = [...group.map((g) => g.face as Loose), ...blends];
      let lo = Infinity, hi = -Infinity;
      for (const f of cap) {
        const b = this.computeShapeBBox(f);
        const [l, h] = axis === "x" ? [b.xMin, b.xMax] : axis === "y" ? [b.yMin, b.yMax] : [b.zMin, b.zMax];
        lo = Math.min(lo, l); hi = Math.max(hi, h);
      }
      const SKIN = 0.01;
      const behind = facing > 0 ? lo - SKIN : hi + SKIN;     // just behind the last of the rounds
      const front = facing > 0 ? hi + SKIN : lo - SKIN;
      const reach = span + margin;
      const back = this.translation(-a[0] * reach, -a[1] * reach, -a[2] * reach);
      let column: TopoDS_Shape | null = null;
      for (const f of cap) {
        const one = this.prismAlong(this.applyTrsf(f, back), a, 2 * reach);
        column = column ? this.union(column, one) : one;
      }
      const region = (from: number) => this.common(column!, this.slabBox(axis, from, front, box, margin));
      const piece = this.common(out, region(behind));
      if (!(Math.abs(this.signedVolume(piece)) > 1e-9)) {
        throw new BooleanError(`${said}: the material behind the faces at ${AX} ${mm(at)} could not be taken as one piece — the part is not edited`);
      }
      const cut = this.flatFaces(piece, axis).filter((f) => Math.abs(f.at - behind) <= 1e-4 && f.facing === -facing);
      const section = cut.reduce((s, f) => s + f.area, 0);
      const wasVolume = this.signedVolume(out);
      if (outward) {
        for (const f of cut) out = this.union(out, this.prismAlong(f.face, a, distance));
        out = this.union(out, this.applyTrsf(piece, move));
      } else {
        out = this.union(this.subtract(out, region(behind + distance)), this.applyTrsf(piece, move));
      }
      const expected = (outward ? 1 : -1) * section * Math.abs(distance);
      const got = this.signedVolume(out) - wasVolume;
      if (Math.abs(got - expected) > Math.max(0.002 * Math.abs(expected), OcctOps.VOLUME_NOISE * Math.abs(wasVolume), 1e-3)) {
        this.note(
          `${said}: the walls behind the face at ${AX} ${mm(at)} do not run straight along ${AX} over the ${mm(Math.abs(distance))} mm it moved — ` +
          `the volume changed by ${mm(got)} mm³ where a straight wall gives ${mm(expected)}; a small step is left where the moved end meets them`,
        );
      }
    }

    this.soundOrThrow(out, said);
    const after = this.flatFaces(out, axis).filter((f) => Math.abs(f.at - (at + distance)) <= OcctOps.FACE_AT);
    if (after.length === 0) {
      throw new BooleanError(`${said}: after the edit the solid has no flat face at ${AX} ${mm(at + distance)} — the part is not edited`);
    }
    if (Math.abs(this.signedVolume(out) - before) < 1e-9) {
      throw new BooleanError(`${said}: the edit changed nothing — the part is not edited`);
    }
    return out;
  }

  /**
   * offset(part, distance, axis, at, "above" | "below") — the part is cut square to `axis` at `at`
   * and everything above (or below) the cut moves by `distance`.
   *
   * Moved AWAY from the cut, the gap is filled with the cross-section at the cut: the part is
   * longer by `distance`, and every feature beyond the cut is where it was relative to its end.
   * Moved TOWARDS the cut, the material the moved side now covers is taken out: the part is
   * shorter. Where the cross-section is the same over that stretch the result is exact; where it
   * is not (draft, a taper) the two ends meet with a step, and a note says how much.
   */
  stretch(shape: TopoDS_Shape, axis: "x" | "y" | "z", at: number, distance: number, carry: "above" | "below"): TopoDS_Shape {
    const a = OcctOps.AXIS_OF[axis];
    const AX = axis.toUpperCase();
    const mm = (n: number) => (Math.round(n * 1000) / 1000).toString();
    if (!(Math.abs(distance) > 1e-9)) return shape;
    const said = `offset(…, ${mm(distance)}, "${axis}", ${mm(at)}, "${carry}")`;
    const side = carry === "above" ? 1 : -1;
    const box = this.computeShapeBBox(shape, "quick");
    const [lo, hi] = axis === "x" ? [box.xMin, box.xMax] : axis === "y" ? [box.yMin, box.yMax] : [box.zMin, box.zMax];
    const span = Math.max(box.xMax - box.xMin, box.yMax - box.yMin, box.zMax - box.zMin);
    const margin = Math.max(1, span * 0.02);
    const far = side > 0 ? hi + margin : lo - margin;
    const lengthen = side * distance > 0;
    const half = (from: number) => this.slabBox(axis, from, far, box, margin);
    const moved = this.common(shape, half(at));
    const cut = this.flatFaces(moved, axis).filter((f) => Math.abs(f.at - at) <= 1e-4 && f.facing === -side);
    const section = cut.reduce((s, f) => s + f.area, 0);
    if (!(section > 1e-9) || !(Math.abs(this.signedVolume(moved)) > 1e-9)) {
      throw new Error(`${said}: the solid has no material ${carry} ${AX} ${mm(at)} to move (it runs from ${AX} ${mm(lo)} to ${mm(hi)})`);
    }
    const before = this.signedVolume(shape);
    const move = this.translation(a[0] * distance, a[1] * distance, a[2] * distance);
    let out: TopoDS_Shape;
    if (lengthen) {
      out = this.subtract(shape, half(at));
      if (!(Math.abs(this.signedVolume(out)) > 1e-9)) {
        throw new Error(`${said}: the whole solid lies ${carry} ${AX} ${mm(at)} — there is nothing on the other side to lengthen it from`);
      }
      for (const f of cut) out = this.union(out, this.prismAlong(f.face, a, distance));
      out = this.union(out, this.applyTrsf(moved, move));
      const expected = section * Math.abs(distance);
      const got = this.signedVolume(out) - before;
      if (Math.abs(got - expected) > Math.max(0.02 * expected, OcctOps.VOLUME_NOISE * Math.abs(before), 1e-3)) {
        throw new BooleanError(`${said}: the lengthened part's volume is off by ${mm(got - expected)} mm³ — the kernel did not join it soundly; the part is not edited`);
      }
    } else {
      const kept = this.subtract(shape, half(at + distance));
      const facing = this.flatFaces(kept, axis).filter((f) => Math.abs(f.at - (at + distance)) <= 1e-4 && f.facing === side);
      const other = facing.reduce((s, f) => s + f.area, 0);
      if (!(other > 1e-9)) {
        throw new Error(`${said}: taking ${mm(Math.abs(distance))} mm out at ${AX} ${mm(at)} leaves nothing on the other side to join to`);
      }
      out = this.union(kept, this.applyTrsf(moved, move));
      const expected = -section * Math.abs(distance);
      const got = this.signedVolume(out) - before;
      if (Math.abs(other - section) > Math.max(1e-3 * section, 1e-3) ||
          Math.abs(got - expected) > Math.max(2e-3 * Math.abs(expected), OcctOps.VOLUME_NOISE * Math.abs(before), 1e-3)) {
        this.note(
          `${said}: the cross-section is not the same over the ${mm(Math.abs(distance))} mm taken out ` +
          `(${mm(section)} mm² at ${AX} ${mm(at)}, ${mm(other)} mm² at ${AX} ${mm(at + distance)}) — a step is left where the two ends meet. ` +
          `Cut where the part's walls run straight along ${AX}.`,
        );
      }
    }
    return this.soundOrThrow(out, said);
  }

  /**
   * offset(part, delta, "r", radius) — every FULL round face of that radius (a hole, a pin: one
   * whose faces go all the way round its axis) gets the radius `radius + delta`, over the length
   * it has. A hole is filled and cut again (or cut wider); a pin is clad, or turned down.
   * Rounds — quarter-turn faces, the ends of a slot — are not round faces in this sense and are
   * left alone.
   */
  resizeRound(shape: TopoDS_Shape, radius: number, delta: number): TopoDS_Shape {
    const oc = this.oc as Loose;
    const mm = (n: number) => (Math.round(n * 1000) / 1000).toString();
    if (!(Math.abs(delta) > 1e-9)) return shape;
    const said = `offset(…, ${mm(delta)}, "r", ${mm(radius)})`;
    const to = radius + delta;
    if (!(to > 1e-6)) throw new Error(`${said}: that leaves no radius at all (R${mm(to)})`);
    const sEnum = (oc.GeomAbs_SurfaceType ?? {}) as Record<string, unknown>;
    type Patch = { o: Triple; d: Triple; x: Triple; y: Triple; r: number; hole: boolean; u: [number, number]; v: [number, number] };
    const patches: Patch[] = [];
    const radii: number[] = [];
    const ex = new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_FACE as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never);
    try {
      for (; ex.More(); ex.Next()) {
        const face = oc.TopoDS.Face_1(ex.Current());
        let adaptor: Loose = null;
        try {
          adaptor = new oc.BRepAdaptor_Surface_2(face, true);
          if (adaptor.GetType() !== sEnum.GeomAbs_Cylinder) continue;
          const cyl = adaptor.Cylinder();
          try {
            const r = cyl.Radius() as number;
            radii.push(r);
            if (Math.abs(r - radius) > OcctOps.FACE_AT) continue;
            const loc = cyl.Location(), dir = cyl.Axis().Direction();
            const xd = cyl.XAxis().Direction(), yd = cyl.YAxis().Direction();
            // (the surface looks away from its axis; a face laid on it the other way round is the wall of a hole)
            const laid = face.Orientation_1() === oc.TopAbs_Orientation.TopAbs_REVERSED ? -1 : 1;
            patches.push({
              o: [loc.X(), loc.Y(), loc.Z()], d: [dir.X(), dir.Y(), dir.Z()], r,
              x: [xd.X(), xd.Y(), xd.Z()], y: [yd.X(), yd.Y(), yd.Z()],
              hole: laid * (cyl.Direct() ? 1 : -1) < 0,
              u: [adaptor.FirstUParameter(), adaptor.LastUParameter()],
              v: [adaptor.FirstVParameter(), adaptor.LastVParameter()],
            });
          } finally { cyl.delete(); }
        } catch { /* not a face this edit is about */ } finally { adaptor?.delete(); face.delete(); }
      }
    } finally { ex.delete(); }

    // Faces on one axis, one after another along it, are one round feature.
    type Run = { o: Triple; d: Triple; x: Triple; y: Triple; r: number; hole: boolean; v: [number, number]; arcs: Array<[number, number]> };
    const runs: Run[] = [];
    /** A face's own run of angle, in the measure of the run it joins (each surface counts from its own direction, in its own sense). */
    const arcIn = (q: { x: Triple; y: Triple }, p: Patch): [number, number] => {
      const from = Math.atan2(p.x[0] * q.y[0] + p.x[1] * q.y[1] + p.x[2] * q.y[2], p.x[0] * q.x[0] + p.x[1] * q.x[1] + p.x[2] * q.x[2]);
      const same = p.y[0] * (-Math.sin(from) * q.x[0] + Math.cos(from) * q.y[0]) + p.y[1] * (-Math.sin(from) * q.x[1] + Math.cos(from) * q.y[1]) +
        p.y[2] * (-Math.sin(from) * q.x[2] + Math.cos(from) * q.y[2]) > 0;
      return same ? [from + p.u[0], from + p.u[1]] : [from - p.u[1], from - p.u[0]];
    };
    for (const p of patches) {
      const run = runs.find((q) => {
        if (q.hole !== p.hole) return false;
        const dot = q.d[0] * p.d[0] + q.d[1] * p.d[1] + q.d[2] * p.d[2];
        if (Math.abs(dot) < 0.999999) return false;
        const w: Triple = [p.o[0] - q.o[0], p.o[1] - q.o[1], p.o[2] - q.o[2]];
        const t = w[0] * q.d[0] + w[1] * q.d[1] + w[2] * q.d[2];
        if (Math.hypot(w[0] - t * q.d[0], w[1] - t * q.d[1], w[2] - t * q.d[2]) > 1e-3) return false;
        // (its own length along the axis, in the first face's measure)
        const s = dot > 0 ? 1 : -1;
        const v0 = t + s * p.v[0], v1 = t + s * p.v[1];
        const [a0, a1] = [Math.min(v0, v1), Math.max(v0, v1)];
        if (a0 > q.v[1] + 1e-3 || a1 < q.v[0] - 1e-3) return false;
        q.v = [Math.min(q.v[0], a0), Math.max(q.v[1], a1)];
        q.arcs.push(arcIn(q, p));
        return true;
      });
      if (!run) runs.push({ o: p.o, d: p.d, x: p.x, y: p.y, r: p.r, hole: p.hole, v: [Math.min(...p.v), Math.max(...p.v)], arcs: [p.u] });
    }
    /** Do these arcs (each a run of the angle about the axis) go all the way round between them? */
    const allRound = (arcs: Array<[number, number]>): boolean => {
      const TURN = 2 * Math.PI;
      const cuts: Array<[number, number]> = [];
      for (const [u0, u1] of arcs) {
        if (u1 - u0 >= TURN - 1e-6) return true;
        const s = ((u0 % TURN) + TURN) % TURN, e = s + (u1 - u0);
        if (e <= TURN) cuts.push([s, e]); else { cuts.push([s, TURN]); cuts.push([0, e - TURN]); }
      }
      cuts.sort((p, q) => p[0] - q[0]);
      let reach = 0;
      for (const [s, e] of cuts) { if (s > reach + 1e-4) return false; reach = Math.max(reach, e); }
      return reach >= TURN - 1e-4;
    };
    const full = runs.filter((r) => allRound(r.arcs) && r.v[1] - r.v[0] > 1e-6);
    if (full.length === 0) {
      const have = [...new Set(radii.map((r) => `R${mm(Math.round(r * 100) / 100)}`))].slice(0, 12);
      throw new Error(
        `${said}: the solid has no full round face (a hole, a pin) of radius ${mm(radius)}` +
        (patches.length ? ` — it has ${patches.length} cylindrical face${patches.length === 1 ? "" : "s"} of that radius, none going all the way round (rounds, slot ends)` : "") +
        (have.length ? `. Its cylindrical faces: ${have.join(", ")}` : ". It has no cylindrical face") + ".",
      );
    }

    const inside = this.regionTest(shape);
    const before = this.signedVolume(shape);
    /** A cylinder on a run's axis, from v0 to v1 along it. */
    const rod = (run: Run, r: number, v0: number, v1: number): TopoDS_Shape => {
      const p = this.track(new oc.gp_Pnt_3(run.o[0] + run.d[0] * v0, run.o[1] + run.d[1] * v0, run.o[2] + run.d[2] * v0));
      const ax = this.track(new oc.gp_Ax2_3(p, this.track(new oc.gp_Dir_4(run.d[0], run.d[1], run.d[2]))));
      return this.track(this.track(new oc.BRepPrimAPI_MakeCylinder_3(ax, r, v1 - v0)).Shape());
    };
    /** Is there only air just past one end of a run, as far out as `r`? Then a tool may run on past it. */
    const openPast = (run: Run, v: number, r: number): boolean => {
      // two directions square to the axis
      const ref: Triple = Math.abs(run.d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const e1: Triple = [run.d[1] * ref[2] - run.d[2] * ref[1], run.d[2] * ref[0] - run.d[0] * ref[2], run.d[0] * ref[1] - run.d[1] * ref[0]];
      const l1 = Math.hypot(...e1); e1[0] /= l1; e1[1] /= l1; e1[2] /= l1;
      const e2: Triple = [run.d[1] * e1[2] - run.d[2] * e1[1], run.d[2] * e1[0] - run.d[0] * e1[2], run.d[0] * e1[1] - run.d[1] * e1[0]];
      const c: Triple = [run.o[0] + run.d[0] * v, run.o[1] + run.d[1] * v, run.o[2] + run.d[2] * v];
      const ring: Triple[] = [c];
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        ring.push([c[0] + r * (Math.cos(ang) * e1[0] + Math.sin(ang) * e2[0]), c[1] + r * (Math.cos(ang) * e1[1] + Math.sin(ang) * e2[1]), c[2] + r * (Math.cos(ang) * e1[2] + Math.sin(ang) * e2[2])]);
      }
      return ring.every((p) => !inside(p));
    };
    const PAST = 0.05;      // how far past an end the "is it open" question is asked
    let out = shape;
    for (const run of full) {
      const [v0, v1] = run.v;
      const wide = Math.max(run.r, to);
      const over = Math.max(1, 0.25 * wide);
      // (a tool runs on past an end only where there is nothing but air there, at its own width)
      const e0 = openPast(run, v0 - PAST, wide * 0.999) ? over : 0;
      const e1 = openPast(run, v1 + PAST, wide * 0.999) ? over : 0;
      if (run.hole) {
        // narrower: filled first (a hair over its own radius, so the plug is IN the wall and not just touching it)
        if (to < run.r) out = this.union(out, rod(run, run.r + 1e-3, v0, v1));
        out = this.subtract(out, rod(run, to, v0 - e0, v1 + e1));
      } else if (to > run.r) {
        out = this.union(out, rod(run, to, v0, v1));
      } else {
        const sleeve = this.subtract(rod(run, run.r + 1e-3, v0 - e0, v1 + e1), rod(run, to, v0 - e0 - 1, v1 + e1 + 1));
        out = this.subtract(out, sleeve);
      }
    }
    this.soundOrThrow(out, said);
    const grew = this.signedVolume(out) - before;
    const adds = full.some((r) => r.hole === (delta < 0));
    const removes = full.some((r) => r.hole === (delta > 0));
    if (Math.abs(grew) < 1e-9 || (!removes && grew < 0) || (!adds && grew > 0)) {
      throw new BooleanError(`${said}: the edit did not change the solid the way a ${delta > 0 ? "larger" : "smaller"} radius must — the part is not edited`);
    }
    return out;
  }

  /**
   * An ISO metric thread (ISO 68-1 profile) on a rod of the MAJOR diameter, z = 0..length.
   *
   * external: the rod with a helical groove cut into it — 60° flanks, a P/8 flat at the crest, the root
   *   rounded R = H/6, so the minor diameter is d3 = d − 1.2269 P (ISO 965). No tooth stands outside d.
   * internal: a sleeve (outer radius R + 1.5 P) whose bore is that same external thread, the space a
   *   mating rod fills. To thread a hole in a part, subtract the EXTERNAL thread of the hole's size.
   *
   * The groove is its profile swept along an exact helix (a straight line in the (u,v) space of a
   * cylinder, as helix() builds it) with the binormal held on the axis, so every section is the same
   * profile turned and lifted. A Frenet or corrected-Frenet sweep twists it a little more each turn. The
   * groove runs a pitch past both ends, so the thread is full to the end faces, and it is at most 0.94 P
   * wide, so its turns never touch.
   *
   * Until 2026-10-29 this returned a plain cylinder for every call: its B-spline helix constructor does
   * not exist in this build, and the catch swallowed that. Had it built, its teeth stood OUTSIDE the major
   * diameter (breathing plug 2A011814B005). It now throws rather than return something that is not a
   * thread.
   *
   * leadChamfer: a 45° chamfer at z = 0 down to the minor diameter. runout: the crest tapers to the minor
   * diameter over the last 2 P.
   */
  thread(
    majorDiameter: number,
    pitch:         number,
    length:        number,
    threadType:    "external" | "internal" = "external",
    leadChamfer:   boolean = false,
    runout:        boolean = false,
  ): TopoDS_Shape {
    const oc = this.oc as OcAny;
    const R = majorDiameter / 2;
    const P = pitch;
    if (!(R > 0 && P > 0 && length > 0)) throw new Error("thread(): majorDiameter, pitch and length must all be > 0");
    const H = (Math.sqrt(3) / 2) * P;
    const rho = H / 6;                        // root radius
    const rApex = R - (7 * H) / 8;            // apex of the fundamental triangle
    const rMinor = rApex + rho;               // d3 / 2
    if (rMinor < 0.3 * R) throw new Error(`thread(): pitch ${P} is too coarse for a ${majorDiameter} diameter`);
    const e = 0.05 * P;                       // the groove stands this far outside the rod
    const halfTop = (7 * P) / 16 + e * Math.tan(Math.PI / 6);
    const z0 = -P;                            // the helix starts a pitch below the rod ...
    const turns = (length + 2 * P) / P;       // ... and ends a pitch above it

    // Spine: an exact helix on the major cylinder, from (R, 0, z0).
    const slope = P / (2 * Math.PI);
    const origin = this.track(new oc.gp_Pnt_3(0, 0, z0));
    const dz = this.track(new oc.gp_Dir_4(0, 0, 1));
    const dx = this.track(new oc.gp_Dir_4(1, 0, 0));
    const cyl = this.track(new oc.gp_Cylinder_2(this.track(new oc.gp_Ax3_3(origin, dz, dx)), R));
    const hSurf = this.track(new oc.Handle_Geom_Surface_2(this.track(new oc.Geom_CylindricalSurface_2(cyl))));
    const line = this.track(new oc.Geom2d_Line_3(this.track(new oc.gp_Pnt2d_3(0, 0)), this.track(new oc.gp_Dir2d_4(1, slope))));
    const hLine = this.track(new oc.Handle_Geom2d_Curve_2(line));
    const tEnd = 2 * Math.PI * turns * Math.sqrt(1 + slope * slope);
    const spineEdge = this.track(this.track(new oc.BRepBuilderAPI_MakeEdge_31(hLine, hSurf, 0, tEnd)).Edge());
    (oc.BRepLib as unknown as OcAny).BuildCurves3d_2(spineEdge);
    const spine = this.track(new oc.BRepBuilderAPI_MakeWire_2(spineEdge));

    // Groove profile in the plane y = 0 at the spine's start, centred on z0: the root arc, the two
    // flanks, and a flat top just outside the rod.
    const pt = (r: number, z: number) => this.track(new oc.gp_Pnt_3(r, 0, z0 + z));
    const s = (Math.sqrt(3) / 2) * rho;
    const tL = pt(rApex + 1.5 * rho, -s), tR = pt(rApex + 1.5 * rho, s), bottom = pt(rMinor, 0);
    const oR = pt(R + e, halfTop), oL = pt(R + e, -halfTop);
    const arc = this.track(new oc.GC_MakeArcOfCircle_4(tL, bottom, tR));
    const arcCurve = this.track(new oc.Handle_Geom_Curve_2(arc.Value().get()));
    const pw = this.track(new oc.BRepBuilderAPI_MakeWire_1());
    pw.Add_1(this.track(this.track(new oc.BRepBuilderAPI_MakeEdge_24(arcCurve as never)).Edge()));
    for (const [a, b] of [[tR, oR], [oR, oL], [oL, tL]]) {
      pw.Add_1(this.track(this.track(new oc.BRepBuilderAPI_MakeEdge_3(a, b)).Edge()));
    }
    if (!pw.IsDone()) throw new Error("thread(): the groove profile did not close");

    const pipe = this.track(new oc.BRepOffsetAPI_MakePipeShell(spine.Wire()));
    pipe.SetMode_3(dz);                       // binormal on the axis: no twist along the helix
    pipe.Add_1(pw.Wire(), false, false);
    pipe.Build(this.track(new oc.Message_ProgressRange_1()));
    if (!pipe.IsDone() || !pipe.MakeSolid()) throw new Error("thread(): the groove sweep failed");
    const groove = this.orientSolid(this.track(pipe.Shape()));

    const rod = this.cylinder(length, R, R);
    let result = this.subtract(rod, groove);
    const v = this.signedVolume(result);
    const vMax = Math.PI * R * R * length, vMin = Math.PI * rMinor * rMinor * length;
    if (!(v > vMin && v < vMax)) {
      throw new Error(`thread(): the groove did not cut the rod (volume ${v.toFixed(1)}, expected ${vMin.toFixed(1)}..${vMax.toFixed(1)})`);
    }

    if (threadType === "internal") {
      return this.subtract(this.cylinder(length, R + 1.5 * P, R + 1.5 * P), result);
    }

    if (leadChamfer) {
      const c = R - rMinor + 0.05 * P;
      const tool = this.subtract(this.cylinder(c, R + P, R + P), this.cylinder(c, rMinor, rMinor + c));
      result = this.subtract(result, tool);
    }
    if (runout && 2 * P < length - P) {
      const rl = 2 * P;
      const tool = this.translate(
        this.subtract(this.cylinder(rl, R + P, R + P), this.cylinder(rl, R, rMinor)), 0, 0, length - rl);
      result = this.subtract(result, tool);
    }
    return result;
  }

  private shellFindTopFace(shape: TopoDS_Shape): TopoDS_Shape | null {
    const oc = this.oc as OcAny;
    let topFace: TopoDS_Shape | null = null;
    let maxZ = -Infinity;

    const explorer = this.track(
      new oc.TopExp_Explorer_2(
        shape,
        oc.TopAbs_ShapeEnum.TopAbs_FACE as never,
        oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
      ),
    );
    for (; explorer.More(); explorer.Next()) {
      const face = oc.TopoDS.Face_1(explorer.Current());
      try {
        const gprops = this.track(new oc.GProp_GProps_1());
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (oc.BRepGProp as unknown as OcAny).SurfaceProperties_1(face, gprops, false);
        const centroid = gprops.CentreOfMass();
        const z = centroid.Z();
        try { centroid.delete(); } catch { /* ignore */ }
        if (z > maxZ) {
          maxZ = z;
          topFace = this.track(face);
        } else {
          face.delete();
        }
      } catch {
        try { face.delete(); } catch { /* ignore */ }
      }
    }
    return topFace;
  }

  /* ------------------------------ transforms ------------------------------ */

  translate(shape: TopoDS_Shape, x: number, y: number, z: number): TopoDS_Shape {
    return this.applyTrsf(shape, this.translation(x, y, z));
  }

  /**
   * A piece kept exactly from an imported file (box(w, d, h, "imported:<key>") in a script): its own
   * STEP, read once per kernel and handed out again after that - a build never changes the shapes it
   * builds on, and this one is not among those a build frees.
   */
  importedSolid(key: string): TopoDS_Shape {
    const oc = this.oc as Loose;
    const kept: Map<string, TopoDS_Shape> = (oc.__importedSolids ??= new Map<string, TopoDS_Shape>());
    const had = kept.get(key);
    if (had) return had;
    const bytes = importedSolidBytes(key);
    if (!bytes) {
      throw new Error(`the geometry of imported piece ${key} is not at hand (the backend keeps it: /api/imported-solid/${key}) - import the STEP file again`);
    }
    let shape = readStepBytes(this.oc, bytes);
    // a file of one solid is that solid, not a group of one
    const solids: TopoDS_Shape[] = [];
    const it = new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_SOLID as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never);
    try { for (; it.More(); it.Next()) solids.push(oc.TopoDS.Solid_1(it.Current())); }
    finally { it.delete(); }
    if (solids.length === 0) throw new Error(`imported piece ${key} holds no solid`);
    if (solids.length === 1) shape = solids[0]!;
    kept.set(key, shape);
    return shape;
  }

  scale(shape: TopoDS_Shape, factor: number): TopoDS_Shape {
    const oc = this.oc;
    const origin = this.track(new oc.gp_Pnt_3(0, 0, 0));
    const trsf = this.track(new oc.gp_Trsf_1());
    trsf.SetScale(origin, factor);
    return this.applyTrsf(shape, trsf);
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

  /* ----------- faces on one surface, sharp edges, and rounding them -------- */

  /** What the kernel could not do as it was asked, since the last takeNotes(): edges a fillet left sharp, say. */
  private notes: string[] = [];

  /**
   * The kernel's notes, handed over and cleared. A build that leaves any is not the model that
   * was asked for; whoever ran it (build-cli, the app) says so instead of showing it as finished.
   */
  takeNotes(): string[] {
    const n = this.notes;
    this.notes = [];
    return n;
  }

  private note(text: string): void {
    this.notes.push(text);
    console.warn(text);
  }

  /**
   * Faces that lie on ONE surface, merged into one face — and edges on one curve into one edge.
   *
   * A boolean keeps every face of both operands apart, also where two of them are the same
   * surface: a rib fused into a wall up to its outer skin leaves the rib's outline drawn on the
   * outside of the part; stacked pieces leave a line at every join. Those lines are not edges
   * of the part. They were what the Model Mania knob (2026-10-09) showed on its dome — the hub
   * and the three ribs, traced on the outside — and they also stop a fillet, which cannot run
   * across them. Every boolean's result goes through here.
   *
   * Only what is geometrically the same surface is merged (the kernel's own tolerances): no
   * face moves, no volume changes. If the merge fails the boolean's result is returned as it is.
   *
   * A cylinder face that a helix bounds (a thread's crest) is left in its pieces: see threadForm().
   */
  refine(shape: TopoDS_Shape): TopoDS_Shape {
    const oc = this.oc as Loose;
    try {
      const unify = new oc.ShapeUpgrade_UnifySameDomain_2(shape, true, true, false);
      try {
        for (const e of this.threadForm(shape).stripEdges) unify.KeepShape(e);
        unify.Build();
        const out = this.track(unify.Shape()) as TopoDS_Shape;
        if (out && !out.IsNull() && out.ShapeType() === shape.ShapeType()) return out;
      } finally {
        try { unify.delete(); } catch { /* already gone */ }
      }
    } catch { /* leave the shape as the boolean made it */ }
    return shape;
  }

  /**
   * A thread's form in a shape: its crest strips (cylinder faces a helix bounds) and every other face
   * a helix about the same axis bounds (its flanks and root).
   *
   * `stripEdges`, for refine() to keep. A thread cut into a rod leaves its crest as one strip winding
   * round the cylinder, cut into pieces where it crosses the cylinder's seam. Merging those pieces
   * back took UnifySameDomain over 3 minutes for an M12 x 1.5 x 5 thread; with their edges kept it
   * took 6 ms (breathing plug 2A011814B005, 2026-10-29). Nothing is lost: the pieces are one surface
   * and the viewer draws no line between them.
   *
   * `faces` (hash codes), for sharpEdgeSummary(): an edge of a thread's form is left as it is by the
   * no-sharp-edges rule (the engine prompt lists "a thread's form" with knurling and lettering), so it
   * is counted apart, not as an edge nobody rounded.
   */
  private threadForm(shape: TopoDS_Shape): { stripEdges: TopoDS_Shape[]; faces: Set<number> } {
    const oc = this.oc as Loose;
    const HMAX = 0x3fffffff;
    const sEnum = (oc.GeomAbs_SurfaceType ?? {}) as Record<string, unknown>;
    const stripEdges: TopoDS_Shape[] = [];
    const faces = new Set<number>();
    const axes: Array<{ O: number[]; D: number[] }> = [];
    const edgesOf = (face: Loose): Loose[] => {
      const out: Loose[] = [];
      const ex = new oc.TopExp_Explorer_2(face, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
      try { for (; ex.More(); ex.Next()) out.push(ex.Current()); } finally { ex.delete(); }
      return out;
    };
    const each = (visit: (face: Loose) => void): void => {
      const ex = new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
      try {
        for (; ex.More(); ex.Next()) {
          try { visit(oc.TopoDS.Face_1(ex.Current())); } catch { /* a face this cannot read is not counted */ }
        }
      } finally { ex.delete(); }
    };
    try {
      each((face) => {
        const surf = new oc.BRepAdaptor_Surface_2(face, true);
        try {
          if (surf.GetType() !== sEnum.GeomAbs_Cylinder) return;
          const cyl = surf.Cylinder(), ax = cyl.Axis(), o = ax.Location(), d = ax.Direction();
          const axis = { O: [o.X() as number, o.Y() as number, o.Z() as number], D: [d.X() as number, d.Y() as number, d.Z() as number] };
          for (const g of [d, o, ax, cyl]) g.delete();
          const edges = edgesOf(face);
          if (!edges.some((e) => this.isHelix(e, axis.O, axis.D))) return;
          stripEdges.push(...edges);
          faces.add(face.HashCode(HMAX) as number);
          const same = axes.some((a) => {
            const c = Math.abs(a.D[0]! * axis.D[0]! + a.D[1]! * axis.D[1]! + a.D[2]! * axis.D[2]!);
            const w = [axis.O[0]! - a.O[0]!, axis.O[1]! - a.O[1]!, axis.O[2]! - a.O[2]!];
            const along = w[0]! * a.D[0]! + w[1]! * a.D[1]! + w[2]! * a.D[2]!;
            return c > 0.9999 && Math.hypot(w[0]! - along * a.D[0]!, w[1]! - along * a.D[1]!, w[2]! - along * a.D[2]!) < 1e-4;
          });
          if (!same) axes.push(axis);
        } finally { surf.delete(); }
      });
      if (axes.length) {
        // the flanks and the root: swept faces, never a plane, cylinder or cone (a chamfer the groove
        // runs through is bounded by a spiral, but its edge with the end face is still to be rounded)
        const analytic = [sEnum.GeomAbs_Plane, sEnum.GeomAbs_Cylinder, sEnum.GeomAbs_Cone, sEnum.GeomAbs_Sphere, sEnum.GeomAbs_Torus];
        each((face) => {
          const h = face.HashCode(HMAX) as number;
          if (faces.has(h)) return;
          const surf = new oc.BRepAdaptor_Surface_2(face, true);
          try { if (analytic.includes(surf.GetType())) return; } finally { surf.delete(); }
          const edges = edgesOf(face);
          if (axes.some((a) => edges.some((e) => this.isHelix(e, a.O, a.D)))) faces.add(h);
        });
      }
    } catch { /* keep what was found */ }
    return { stripEdges, faces };
  }

  /**
   * Whether an edge is a helix about the axis through O along D: over more than a quarter turn
   * round the axis, its height along it rises in step with the angle (a straight line in a
   * cylinder's own (angle, height) coordinates). The curve where a hole or a plane meets a
   * cylinder does not do that.
   */
  private isHelix(edge: TopoDS_Shape, O: number[], D: number[]): boolean {
    const oc = this.oc as Loose;
    const cEnum = (oc.GeomAbs_CurveType ?? {}) as Record<string, unknown>;
    const U = Math.abs(D[2]!) < 0.9 ? [D[1]!, -D[0]!, 0] : [0, D[2]!, -D[1]!];
    const ul = Math.hypot(U[0]!, U[1]!, U[2]!);
    const u = [U[0]! / ul, U[1]! / ul, U[2]! / ul];
    const v = [D[1]! * u[2]! - D[2]! * u[1]!, D[2]! * u[0]! - D[0]! * u[2]!, D[0]! * u[1]! - D[1]! * u[0]!];
    let c: Loose = null;
    try {
      c = new oc.BRepAdaptor_Curve_2(oc.TopoDS.Edge_1(edge));
      const ct = c.GetType();
      if (ct === cEnum.GeomAbs_Line || ct === cEnum.GeomAbs_Circle || ct === cEnum.GeomAbs_Ellipse) return false;
      const t0 = c.FirstParameter() as number, t1 = c.LastParameter() as number;
      const th: number[] = [], h: number[] = [];
      for (let i = 0; i <= 8; i++) {
        const p = c.Value(t0 + ((t1 - t0) * i) / 8);
        const w = [(p.X() as number) - O[0]!, (p.Y() as number) - O[1]!, (p.Z() as number) - O[2]!];
        p.delete();
        let a = Math.atan2(w[0]! * v[0]! + w[1]! * v[1]! + w[2]! * v[2]!, w[0]! * u[0]! + w[1]! * u[1]! + w[2]! * u[2]!);
        if (th.length) a += 2 * Math.PI * Math.round((th[th.length - 1]! - a) / (2 * Math.PI));
        th.push(a);
        h.push(w[0]! * D[0]! + w[1]! * D[1]! + w[2]! * D[2]!);
      }
      const span = th[8]! - th[0]!, rise = h[8]! - h[0]!;
      if (Math.abs(span) < Math.PI / 2 || Math.abs(rise) < 1e-6) return false;
      const off = th.reduce((m, a, i) => Math.max(m, Math.abs(h[i]! - h[0]! - (rise * (a - th[0]!)) / span)), 0);
      return off < 0.02 * Math.abs(rise);
    } catch {
      return false;
    } finally {
      c?.delete();
    }
  }

  /** Two faces closer to tangent than this along an edge are one smooth surface there: nothing to round. */
  private static readonly SMOOTH_EDGE_RAD = (3 * Math.PI) / 180;

  /**
   * Every edge of a shape once, with a point in its middle, its two end points, and whether
   * its two faces meet at an angle there.
   *
   * The angle is measured: the outward normals of the two faces at three points of the edge,
   * taken from the surfaces themselves. Two shortcuts that look as if they answered this do not:
   *   - the topology map's `convexity` is worked out from analytic face parameters, so every
   *     edge of a torus, a fillet or a loft reads "smooth", and its sign follows the edge's
   *     arbitrary direction;
   *   - BRepLib.ContinuityOfFaces reports C0 along the tangent contact line of a fillet on a
   *     sphere or a torus (normals measured 0.00 degrees apart) — and a fillet asked to round
   *     such a line fails, taking every real edge in the same operation with it.
   */
  private edgesWithSharpness(shape: TopoDS_Shape): EdgeInfo[] {
    const oc = this.oc as Loose;
    const HMAX = 0x3fffffff;
    const map = this.track(new oc.TopTools_IndexedDataMapOfShapeListOfShape_1());
    oc.TopExp.MapShapesAndAncestors(shape, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_FACE, map);
    const key = (p: Loose): string => `${(p.X() as number).toFixed(5)},${(p.Y() as number).toFixed(5)},${(p.Z() as number).toFixed(5)}`;
    const surfaces = new Map<number, { surf: Loose; uvOf: Loose }>();
    /** The outward normal of a face at a point on it (null where the surface has none: an apex, a pole). */
    const normalAt = (face: Loose, pnt: Loose): Triple | null => {
      let h = -1;
      try { h = face.HashCode(HMAX) as number; } catch { /* no hash: not cached */ }
      let entry = h !== -1 ? surfaces.get(h) : undefined;
      if (!entry) {
        const surf = oc.BRep_Tool.Surface_2(face);
        entry = { surf, uvOf: this.track(new oc.ShapeAnalysis_Surface(surf)) };
        if (h !== -1) surfaces.set(h, entry);
      }
      const uv = entry.uvOf.ValueOfUV(pnt, 1e-6);
      const props = new oc.GeomLProp_SLProps_1(entry.surf, uv.X(), uv.Y(), 1, 1e-6);
      try {
        if (!props.IsNormalDefined()) return null;
        const d = props.Normal();
        const k = face.Orientation_1() === oc.TopAbs_Orientation.TopAbs_REVERSED ? -1 : 1;
        return [k * (d.X() as number), k * (d.Y() as number), k * (d.Z() as number)];
      } finally {
        props.delete();
        uv.delete();
      }
    };
    const out: EdgeInfo[] = [];
    /** The direction of a curve at a parameter, as a unit vector (zero if it has none there). */
    const tangentAt = (c: Loose, t: number): Triple => {
      const p = new oc.gp_Pnt_1(), v = new oc.gp_Vec_1();
      try {
        c.D1(t, p, v);
        const len = Math.hypot(v.X(), v.Y(), v.Z()) || 1;
        return [v.X() / len, v.Y() / len, v.Z() / len];
      } catch {
        return [0, 0, 0];
      } finally {
        p.delete(); v.delete();
      }
    };
    const n = map.Extent() as number;
    for (let i = 1; i <= n; i++) {
      try {
        const edge = this.track(oc.TopoDS.Edge_1(map.FindKey(i)));
        if (oc.BRep_Tool.Degenerated(edge)) continue;
        const faces = map.FindFromIndex(i);
        const c = new oc.BRepAdaptor_Curve_2(edge);
        try {
          const t0 = c.FirstParameter() as number, t1 = c.LastParameter() as number;
          const pm = c.Value((t0 + t1) / 2), pa = c.Value(t0), pb = c.Value(t1);
          const dirs: [Triple, Triple] = [tangentAt(c, t0), tangentAt(c, t1)];
          let sharp = false;
          if ((faces.Size() as number) === 2) {
            const f1 = oc.TopoDS.Face_1(faces.First_1());
            const f2 = oc.TopoDS.Face_1(faces.Last_1());
            if (!f1.IsSame(f2)) {
              for (const at of [0.5, 0.25, 0.75]) {
                const pt = at === 0.5 ? pm : c.Value(t0 + (t1 - t0) * at);
                try {
                  const na = normalAt(f1, pt), nb = normalAt(f2, pt);
                  if (na && nb) {
                    const dot = Math.max(-1, Math.min(1, na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2]));
                    if (Math.acos(dot) > OcctOps.SMOOTH_EDGE_RAD) { sharp = true; break; }
                  }
                } finally {
                  if (at !== 0.5) pt.delete();
                }
              }
            }
          }
          out.push({ edge, mid: [pm.X(), pm.Y(), pm.Z()], ends: [key(pa), key(pb)], dirs, sharp });
          pm.delete(); pa.delete(); pb.delete();
        } finally {
          c.delete();
        }
      } catch { /* an edge the kernel cannot describe is not one it can round */ }
    }
    return out;
  }

  /** Is a point inside (or on) a region? */
  private regionTest(region: TopoDS_Shape): (p: Triple) => boolean {
    const oc = this.oc as Loose;
    const cls = this.track(new oc.BRepClass3d_SolidClassifier_2(region));
    return (p) => {
      const pnt = new oc.gp_Pnt_3(p[0], p[1], p[2]);
      try {
        cls.Perform(pnt, 1e-6);
        const st = cls.State();
        return st === oc.TopAbs_State.TopAbs_IN || st === oc.TopAbs_State.TopAbs_ON;
      } catch {
        return false;
      } finally {
        pnt.delete();
      }
    };
  }

  /**
   * One fillet / chamfer operation on exactly these edges; null unless it gives a sound solid.
   * `size` is one number for all of them, or one for each.
   */
  private roundEdges(shape: TopoDS_Shape, edges: TopoDS_Shape[], size: number | number[], kind: "fillet" | "chamfer"): TopoDS_Shape | null {
    const oc = this.oc as Loose;
    if (edges.length === 0) return null;
    const sizeOf = (i: number): number => (typeof size === "number" ? size : size[i]!);
    try {
      const maker = this.track(kind === "fillet"
        ? new oc.BRepFilletAPI_MakeFillet(shape, oc.ChFi3d_FilletShape.ChFi3d_Rational as never)
        : new oc.BRepFilletAPI_MakeChamfer(shape));
      edges.forEach((e, i) => maker.Add_2(sizeOf(i), e));
      maker.Build(this.track(new oc.Message_ProgressRange_1()));
      if (!maker.IsDone()) return null;
      const out = this.track(maker.Shape()) as TopoDS_Shape;
      if (!out || out.IsNull()) return null;
      const check = new oc.BRepCheck_Analyzer(out, true, false);
      try {
        if (!check.IsValid_2()) return null;
      } finally {
        check.delete();
      }
      // (a "done" fillet that turned the solid inside out or emptied it is not done)
      return this.signedVolume(out) > 0 ? out : null;
    } catch {
      return null;
    }
  }

  /**
   * Rounds (or bevels) the SHARP edges of a shape — all of them, or with `region` only those
   * whose middle lies inside it.
   *
   * Edges where two faces already meet smoothly are never candidates: the seam between a dome
   * and the fillet beside it is an edge of the topology and not of the part, and asking the
   * kernel to round it makes the whole operation fail. That is why "fillet all edges" used to
   * come back unrounded on any shape that had one curved blend already.
   *
   * All the edges go in ONE operation first, so that corners where rounded edges meet are
   * blended. If the kernel cannot do that, the edges are taken group by group (edges that
   * share a corner form a group) and — where a region was given — inside a group that fails,
   * line by line (an edge with everything it runs smoothly into), for a few seconds at most.
   * Whatever is still sharp at the end is NOTED with where it is (takeNotes), not passed over
   * in silence, and never rounded at some smaller radius instead.
   */
  private roundWithin(
    shape: TopoDS_Shape,
    region: TopoDS_Shape | null,
    size: number,
    kind: "fillet" | "chamfer",
    also: Array<{ region: TopoDS_Shape; size: number }> = [],
  ): TopoDS_Shape {
    const word = (kind === "fillet" ? `fillet R${size}` : `chamfer ${size}`) +
      (also.length ? ` (${also.map((a) => (kind === "fillet" ? `R${a.size}` : `${a.size}`)).join(", ")} in ${also.length === 1 ? "its own region" : "their own regions"})` : "");
    const sharp = this.edgesWithSharpness(shape).filter((e) => e.sharp);
    const inside = region ? this.regionTest(region) : null;
    const others = also.map((a) => ({ test: this.regionTest(a.region), size: a.size }));
    // Each edge with the size it is to have: the last region it lies in decides.
    const sized = new Map<EdgeInfo, number>();
    for (const e of sharp) {
      let own: number | null = inside === null || inside(e.mid) ? size : null;
      for (const o of others) if (o.test(e.mid)) own = o.size;
      if (own !== null) sized.set(e, own);
    }
    const chosen = [...sized.keys()];
    if (chosen.length === 0) {
      this.note(`${word}: no sharp edge ${region ? "inside the region given" : "on the shape"} — nothing was done`);
      return shape;
    }
    const whole = this.roundEdges(shape, chosen.map((e) => e.edge), chosen.map((e) => sized.get(e)!), kind);
    if (whole) return whole;

    // Group by group: edges that share an end point belong together (their corner is blended).
    const partition = (edges: EdgeInfo[], joined: (a: EdgeInfo, b: EdgeInfo, corner: string) => boolean): EdgeInfo[][] => {
      const parent = edges.map((_, i) => i);
      const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
      const at = new Map<string, number[]>();
      edges.forEach((e, i) => { for (const k of e.ends) at.set(k, [...(at.get(k) ?? []), i]); });
      for (const [corner, members] of at) {
        for (let x = 0; x < members.length; x++) {
          for (let y = x + 1; y < members.length; y++) {
            if (joined(edges[members[x]!]!, edges[members[y]!]!, corner)) parent[find(members[x]!)] = find(members[y]!);
          }
        }
      }
      const sets = new Map<number, EdgeInfo[]>();
      edges.forEach((e, i) => { const r = find(i); sets.set(r, [...(sets.get(r) ?? []), e]); });
      return [...sets.values()];
    };
    /** Do two edges run smoothly into each other at the corner they share? (Then they are one line to round, never two.) */
    const inLine = (x: EdgeInfo, y: EdgeInfo, corner: string): boolean => {
      const dx = x.dirs[x.ends[0] === corner ? 0 : 1], dy = y.dirs[y.ends[0] === corner ? 0 : 1];
      return Math.abs(dx[0] * dy[0] + dx[1] * dy[1] + dx[2] * dy[2]) > Math.cos((12 * Math.PI) / 180);
    };
    const dist = (a: Triple, b: Triple) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    /**
     * These edges, found again on `cur` by their middles (edges an earlier step did not touch are
     * where they were): the edges and the size each is to have — or null if not all are there.
     */
    const again = (cur: TopoDS_Shape, wanted: EdgeInfo[], reach: number): { edges: TopoDS_Shape[]; sizes: number[] } | null => {
      const now = this.edgesWithSharpness(cur).filter((e) => e.sharp);
      const edges: TopoDS_Shape[] = [], sizes: number[] = [];
      for (const w of wanted) {
        let best: EdgeInfo | null = null;
        for (const e of now) if (dist(e.mid, w.mid) <= reach && (!best || dist(e.mid, w.mid) < dist(best.mid, w.mid))) best = e;
        if (!best || edges.includes(best.edge)) return null;
        edges.push(best.edge); sizes.push(sized.get(w)!);
      }
      return { edges, sizes };
    };
    let cur = shape;
    const missed: Triple[] = [];
    // Trying lines one by one is slow where the kernel fails slowly; it gets this long, and no longer.
    const giveUpAt = Date.now() + 12_000;
    for (const group of partition(chosen, () => true)) {
      const found = again(cur, group, 1e-4);
      const together = found ? this.roundEdges(cur, found.edges, found.sizes, kind) : null;
      if (together) { cur = together; continue; }
      // The group cannot be done whole. With a region - a script that chose its edges - its lines
      // are tried one at a time, a LINE being an edge with everything it runs smoothly into: a
      // closed loop, or the whole run of a rib's foot. Never one edge out of a line: that leaves a
      // loop half rounded, with a stub at each end. Without a region ("every edge of this shape")
      // a group that cannot be rounded whole is left whole: four of a block's twelve edges rounded
      // is nobody's intent.
      if (!region || Date.now() > giveUpAt) { for (const e of group) missed.push(e.mid); continue; }
      for (const line of partition(group, inLine)) {
        if (Date.now() > giveUpAt) { for (const e of line) missed.push(e.mid); continue; }
        // (a line that began where an earlier one was rounded has been shortened: its edges' middles have moved a little)
        const found1 = again(cur, line, Math.max(size, 1e-4));
        const alone = found1 ? this.roundEdges(cur, found1.edges, found1.sizes, kind) : null;
        if (alone) cur = alone;
        else for (const e of line) missed.push(e.mid);
      }
    }
    if (missed.length > 0) {
      const at = missed.slice(0, 6).map((m) => `(${m.map((v) => (Math.round(v * 10) / 10).toString()).join(", ")})`).join(" ");
      this.note(`${word}: ${missed.length} of ${chosen.length} edges could NOT be ${kind === "fillet" ? "rounded" : "bevelled"} and are still sharp — ` +
        `their middles: ${at}${missed.length > 6 ? ` and ${missed.length - 6} more` : ""}`);
    }
    return cur;
  }

  /**
   * Round only the sharp edges whose middle lies inside `region`. `also`: further regions with
   * radii of their own, rounded in the same operation (the last region an edge lies in decides).
   */
  filletWithin(shape: TopoDS_Shape, region: TopoDS_Shape, radius: number, also?: Array<{ radius: number; within: TopoDS_Shape }>): TopoDS_Shape {
    return this.roundWithin(shape, region, radius, "fillet", (also ?? []).map((a) => ({ region: a.within, size: a.radius })));
  }

  /** Bevel only the sharp edges whose middle lies inside `region`. */
  chamferWithin(shape: TopoDS_Shape, region: TopoDS_Shape, distance: number): TopoDS_Shape {
    return this.roundWithin(shape, region, distance, "chamfer");
  }

  /**
   * fillet(shape, r): every sharp edge of the shape, rounded at r (see roundWithin).
   *
   * "Every edge" is one intent: when not every edge can be rounded at r, a shape with some of
   * its edges at r and the rest sharp is not what was meant either. Then the older behaviour is
   * kept as the last resort — every edge at half, then a quarter of the radius, so the shape
   * looks as it always did — and it is NOTED as what it is. A script that means particular
   * edges says which: fillet(shape, r, region).
   */
  fillet(shape: TopoDS_Shape, radius: number): TopoDS_Shape {
    const before = this.notes.length;
    const out = this.roundWithin(shape, null, radius, "fillet");
    if (this.notes.length === before) return out;                    // rounded as written
    for (const r of [radius * 0.5, radius * 0.25]) {
      const result = this.tryFillet(shape, r);
      if (result) {
        this.notes.length = before;
        this.note(`fillet R${radius}: not possible on every edge of this shape — all its edges were rounded at R${r} instead`);
        return result;
      }
    }
    return out;
  }

  /* --------------------------- no sharp edges ----------------------------- */

  /**
   * How much room each edge of a shape has for a round: the width of the narrower of its two
   * faces, measured from the edge to the nearest other edge of that face that does not start
   * or end on it (the far side of a strip, the other rim of a ring). Infinity where a face has
   * no far side. Read off sampled points of the edges — good to a few percent, which is what
   * choosing a radius needs.
   */
  private edgeRooms(shape: TopoDS_Shape): (edge: TopoDS_Shape) => { room: number; length: number } {
    const oc = this.oc as Loose;
    const HMAX = 0x3fffffff;
    type Poly = { edge: Loose; pts: Triple[]; ends: [string, string] };
    const key = (p: Triple): string => `${p[0].toFixed(5)},${p[1].toFixed(5)},${p[2].toFixed(5)}`;
    const cache = new Map<number, Poly[]>();
    const polyOf = (edge: Loose): Poly | null => {
      let h = -1;
      try { h = edge.HashCode(HMAX) as number; } catch { /* no hash */ }
      const had = cache.get(h)?.find((p) => p.edge.IsSame(edge));
      if (had) return had;
      try {
        if (oc.BRep_Tool.Degenerated(edge)) return null;
        const c = new oc.BRepAdaptor_Curve_2(edge);
        try {
          const t0 = c.FirstParameter() as number, t1 = c.LastParameter() as number;
          const pts: Triple[] = [];
          for (let i = 0; i <= 8; i++) {
            const p = c.Value(t0 + ((t1 - t0) * i) / 8);
            pts.push([p.X(), p.Y(), p.Z()]);
            p.delete();
          }
          const poly: Poly = { edge, pts, ends: [key(pts[0]!), key(pts[8]!)] };
          cache.set(h, [...(cache.get(h) ?? []), poly]);
          return poly;
        } finally {
          c.delete();
        }
      } catch {
        return null;
      }
    };
    const facesOf = new Map<Poly, Poly[][]>();
    const faces = this.track(new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_FACE as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never));
    for (; faces.More(); faces.Next()) {
      const rim: Poly[] = [];
      const edges = this.track(new oc.TopExp_Explorer_2(faces.Current(), oc.TopAbs_ShapeEnum.TopAbs_EDGE as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never));
      for (; edges.More(); edges.Next()) {
        const poly = polyOf(this.track(oc.TopoDS.Edge_1(edges.Current())));
        if (poly && !rim.includes(poly)) rim.push(poly);
      }
      for (const p of rim) facesOf.set(p, [...(facesOf.get(p) ?? []), rim]);
    }
    const toSegment = (p: Triple, a: Triple, b: Triple): number => {
      const ab: Triple = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const len2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / len2)) : 0;
      return Math.hypot(p[0] - a[0] - t * ab[0], p[1] - a[1] - t * ab[1], p[2] - a[2] - t * ab[2]);
    };
    const apart = (x: Poly, y: Poly): number => {
      let d = Infinity;
      for (let i = 0; i <= 8; i += 2) {
        for (let j = 0; j < 8; j++) d = Math.min(d, toSegment(x.pts[i]!, y.pts[j]!, y.pts[j + 1]!));
      }
      return d;
    };
    return (edge) => {
      const me = polyOf(edge);
      if (!me) return { room: 0, length: 0 };
      let room = Infinity;
      // (edges that meet are neighbours, not the far side - told by where their ends ARE: after a draft
      //  or a boolean two edges of one corner can end a few hundred-thousandths apart)
      const meets = (other: Poly): boolean => {
        for (const a of [me.pts[0]!, me.pts[8]!]) {
          for (const b of [other.pts[0]!, other.pts[8]!]) {
            if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-3) return true;
          }
        }
        return false;
      };
      for (const rim of facesOf.get(me) ?? []) {
        for (const other of rim) {
          if (other === me || meets(other)) continue;
          room = Math.min(room, apart(me, other));
        }
      }
      let length = 0;
      for (let i = 0; i < 8; i++) length += Math.hypot(me.pts[i + 1]![0] - me.pts[i]![0], me.pts[i + 1]![1] - me.pts[i]![1], me.pts[i + 1]![2] - me.pts[i]![2]);
      return { room, length };
    };
  }

  /**
   * NO SHARP EDGES: every edge where two faces meet at an angle is rounded at `radius` — the
   * minimum radius of the part. An edge whose faces are too narrow for that gets what fits
   * (0.4 of the narrower face, so that a round from each side still leaves a flat between);
   * an edge with room for less than a third of `radius` is left as it is: the step of a
   * 0.2 deep groove, raised lettering, a feather edge. Radii the script made itself are not
   * touched — they are smooth already.
   *
   * All the edges go in ONE operation, each with its own radius, so corners blend. Where the
   * kernel cannot do that, the lines (an edge with all it runs smoothly into) are halved and
   * halved again: what can be rounded together is, in as few operations as the edges that
   * cannot allow, a line that fails alone is tried once more at half its radius, and after
   * `BREAK_TRIES` operations the pass stops with what it has. It never fails a build: how
   * many edges are still sharp is read off the finished solid (toMesh → topologyMap.sharp).
   */
  breakEdges(shape: TopoDS_Shape, radius: number): TopoDS_Shape {
    if (!(radius > 0)) return shape;
    const floor = radius / 2 - 1e-9;
    type Pick = { info: EdgeInfo; r: number };
    const plan = (cur: TopoDS_Shape): Pick[] => {
      const measure = this.edgeRooms(cur);
      const sharp = this.edgesWithSharpness(cur).filter((e) => e.sharp).map((info) => {
        const m = measure(info.edge);
        // (one radius for every edge that has the room, HALF of it for the tight ones — never something
        //  in between: corners where rounds of one radius meet are the ones the kernel blends reliably)
        const fits = 0.45 * m.room;
        return { info, r: fits >= radius ? radius : fits >= radius / 2 ? radius / 2 : 0, length: m.length, room: m.room, why: "" };
      });
      for (const e of sharp) if (e.r === 0) e.why = `room ${e.room.toFixed(3)}`;
      // A round cannot end at a step smaller than itself: an edge that meets a sharp edge too small
      // to be rounded (the 0.2 step of a groove) takes no more than that step allows. Leaving an
      // edge out can shorten what its neighbours may take in turn, so this settles in a few rounds.
      for (let round = 0; round < 6; round++) {
        const small = new Map<string, number>();        // corner -> the shortest left-out edge that ends there
        for (const e of sharp) {
          if (e.r >= floor) continue;
          for (const k of e.info.ends) small.set(k, Math.min(small.get(k) ?? Infinity, e.length));
        }
        let changed = false;
        for (const e of sharp) {
          if (e.r < floor) continue;
          const step = Math.min(small.get(e.info.ends[0]) ?? Infinity, small.get(e.info.ends[1]) ?? Infinity);
          const most = 0.8 * step;
          const r = most >= e.r ? e.r : most >= radius / 2 ? radius / 2 : 0;
          if (r < e.r) { e.r = r; changed = true; if (r === 0) e.why = `ends at a step of ${step.toFixed(3)}`; }
        }
        if (!changed) break;
      }
      if ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.ARC_BREAK_DEBUG === "2") {
        for (const e of sharp) if (e.r < radius) console.warn(`  breakEdges: edge at (${e.info.mid.map((v) => v.toFixed(2)).join(", ")}) length ${e.length.toFixed(2)} -> R${e.r} ${e.why}`);
      }
      return sharp.filter((e) => e.r >= floor).map((e) => ({ info: e.info, r: Math.round(e.r * 1000) / 1000 }));
    };
    const t0 = Date.now();
    const debug = (how: string, out: TopoDS_Shape): TopoDS_Shape => {
      if ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.ARC_BREAK_DEBUG) {
        const left = this.edgesWithSharpness(out).filter((e) => e.sharp).length;
        const could = out === shape ? picks.length : plan(out).length;
        console.warn(`breakEdges R${radius}: ${picks.length} edges planned, ${how}, ${tries} operation${tries === 1 ? "" : "s"}, ${could} of them still sharp (${left} sharp edges in all, the rest too small for a round), ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      }
      return out;
    };
    const picks = plan(shape);
    if (picks.length === 0) return shape;
    let tries = 1;
    const whole = this.roundEdges(shape, picks.map((p) => p.info.edge), picks.map((p) => p.r), "fillet");
    if (whole) return debug("all in one operation", whole);

    // Lines: edges that run smoothly into each other at a shared end are rounded together or not at all.
    const parent = picks.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
    const at = new Map<string, number[]>();
    picks.forEach((p, i) => { for (const k of p.info.ends) at.set(k, [...(at.get(k) ?? []), i]); });
    const smooth = (x: EdgeInfo, y: EdgeInfo, corner: string): boolean => {
      const dx = x.dirs[x.ends[0] === corner ? 0 : 1], dy = y.dirs[y.ends[0] === corner ? 0 : 1];
      return Math.abs(dx[0] * dy[0] + dx[1] * dy[1] + dx[2] * dy[2]) > Math.cos((12 * Math.PI) / 180);
    };
    for (const [corner, members] of at) {
      for (let x = 0; x < members.length; x++) {
        for (let y = x + 1; y < members.length; y++) {
          if (smooth(picks[members[x]!]!.info, picks[members[y]!]!.info, corner)) parent[find(members[x]!)] = find(members[y]!);
        }
      }
    }
    const sets = new Map<number, Pick[]>();
    picks.forEach((p, i) => { const r = find(i); sets.set(r, [...(sets.get(r) ?? []), p]); });
    // (lines that lie near each other are tried together: a feature's edges fail or pass as one)
    const where = (line: Pick[]): number => line[0]!.info.mid[2] * 1e6 + line[0]!.info.mid[1] * 1e3 + line[0]!.info.mid[0];
    const lines = [...sets.values()].sort((a, b) => where(a) - where(b));

    let cur = shape;
    const dist = (a: Triple, b: Triple) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    /** These edges as they are on `cur` now: found again by their middles (an edge next to a new round has moved a little). */
    const again = (wanted: Pick[], scale: number): { edges: TopoDS_Shape[]; radii: number[] } => {
      const now = this.edgesWithSharpness(cur).filter((e) => e.sharp);
      const edges: TopoDS_Shape[] = [], radii: number[] = [];
      for (const w of wanted) {
        let best: EdgeInfo | null = null;
        for (const e of now) if (dist(e.mid, w.info.mid) <= Math.max(w.r, 1e-4) && (!best || dist(e.mid, w.info.mid) < dist(best.mid, w.info.mid))) best = e;
        if (best && !edges.includes(best.edge)) { edges.push(best.edge); radii.push(Math.round(w.r * scale * 1000) / 1000); }
      }
      return { edges, radii };
    };
    const solve = (some: Pick[][]): void => {
      if (some.length === 0 || tries >= OcctOps.BREAK_TRIES) return;
      const all = again(some.flat(), 1);
      if (all.edges.length === 0) return;
      tries++;
      const done = this.roundEdges(cur, all.edges, all.radii, "fillet");
      if (done) { cur = done; return; }
      if (some.length === 1) {
        // One line that will not take its radius: once more at half, if half is still a round worth having.
        if (some[0]!.every((p) => p.r > radius / 2 + 1e-9) && tries < OcctOps.BREAK_TRIES) {
          const half = again(some[0]!, 0.5);
          tries++;
          const smaller = half.edges.length ? this.roundEdges(cur, half.edges, half.radii, "fillet") : null;
          if (smaller) cur = smaller;
        }
        return;
      }
      const mid = some.length >> 1;
      solve(some.slice(0, mid));
      solve(some.slice(mid));
    };
    const mid = lines.length >> 1;
    if (lines.length === 1) solve(lines);
    else { solve(lines.slice(0, mid)); solve(lines.slice(mid)); }
    return debug(`${lines.length} lines taken in parts`, cur);
  }

  /** How many fillet operations one breakEdges() pass may try before it stops with what it has. */
  private static readonly BREAK_TRIES = 40;

  /**
   * The sharp edges of a shape: how many of how many, how much room the roomiest of them has
   * beside it (edgeRooms: the narrower of its two faces), and where the first few are — the
   * roomiest first. The room is what tells two kinds of sharp edge apart: one with a few tenths
   * beside it is the step of a shallow groove or of raised lettering, too small for any round;
   * one with millimetres beside it is an edge nobody rounded. `room` is null when measuring it
   * would take too long (a shape of many thousand sharp edges).
   *
   * An edge on a thread's form (threadForm()) is counted in `threadForm`, not as sharp: a thread is
   * not broken, and the ends of its groove have millimetres of flank beside them.
   */
  sharpEdgeSummary(shape: TopoDS_Shape, most = 8): { count: number; total: number; at: Triple[]; room: number | null; threadForm: number } {
    const edges = this.edgesWithSharpness(shape);
    let sharp = edges.filter((e) => e.sharp);
    const form = sharp.length ? this.threadForm(shape).faces : new Set<number>();
    let threadForm = 0;
    if (form.size) {
      const oc = this.oc as Loose;
      const map = this.track(new oc.TopTools_IndexedDataMapOfShapeListOfShape_1());
      oc.TopExp.MapShapesAndAncestors(shape, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_FACE, map);
      const onForm = (edge: TopoDS_Shape): boolean => {
        try {
          const i = map.FindIndex(edge) as number;
          if (i < 1) return false;
          const list = map.FindFromIndex(i);
          if ((list.Size() as number) < 1) return false;
          return [list.First_1(), list.Last_1()].some((f: Loose) => form.has(f.HashCode(0x3fffffff) as number));
        } catch { /* not found: counted as sharp */ }
        return false;
      };
      const kept = sharp.filter((e) => !onForm(e.edge));
      threadForm = sharp.length - kept.length;
      sharp = kept;
    }
    let rooms: number[] | null = null;
    if (sharp.length > 0) {
      try {
        const measure = this.edgeRooms(shape);
        const until = Date.now() + 1500;
        rooms = [];
        for (const e of sharp) {
          if (Date.now() > until) { rooms = null; break; }
          rooms.push(measure(e.edge).room);
        }
      } catch { rooms = null; }
    }
    const order = sharp.map((_, i) => i);
    if (rooms) { const r = rooms; order.sort((a, b) => r[b]! - r[a]!); }
    const most2 = rooms ? rooms.reduce((m, v) => Math.max(m, v), 0) : null;
    return {
      count: sharp.length,
      total: edges.length,
      at: order.slice(0, most).map((i) => sharp[i]!.mid.map((v) => Math.round(v * 100) / 100) as Triple),
      room: sharp.length === 0 ? 0 : most2 === null ? null : Math.min(9999, Math.round(most2 * 100) / 100),
      threadForm,
    };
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

  /** chamfer(shape, d): every sharp edge, bevelled at d — with the same last resort as fillet(). */
  chamfer(shape: TopoDS_Shape, distance: number): TopoDS_Shape {
    const before = this.notes.length;
    const out = this.roundWithin(shape, null, distance, "chamfer");
    if (this.notes.length === before) return out;
    for (const d of [distance * 0.5, distance * 0.25]) {
      const result = this.tryChamfer(shape, d);
      if (result) {
        this.notes.length = before;
        this.note(`chamfer ${distance}: not possible on every edge of this shape — all its edges were bevelled at ${d} instead`);
        return result;
      }
    }
    return out;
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

  /**
   * A swept solid comes out INSIDE-OUT when its profile is wound against the
   * sweep — a counter-clockwise "xz" profile revolved about +Z, for one. It still
   * renders and still measures (volume is read as an absolute value), but every
   * boolean on it is inverted: subtract() ADDS the tool, so a drilled hole
   * arrives as a solid plug. A full revolve was caught by the boolean check as
   * "result is BIGGER"; a 270° one slipped through and shipped. Winding is not
   * something a profile's author should have to know about, so fix it here.
   *
   * `rebuild` sweeps the same profile with its face reversed, which yields a
   * correctly built solid. Merely flagging the inside-out one as reversed is
   * the fallback: it measures right, but a tool that straddles one of its faces
   * still fails to cut.
   */
  private signedVolume(shape: TopoDS_Shape): number {
    const oc = this.oc as OcAny;
    const gp = new oc.GProp_GProps_1();
    try {
      oc.BRepGProp.VolumeProperties_1(shape, gp, false, false, false);
      return gp.Mass() as number;
    } finally {
      gp.delete();
    }
  }

  private orientSolid(shape: TopoDS_Shape, rebuild?: () => TopoDS_Shape): TopoDS_Shape {
    try {
      if (this.signedVolume(shape) >= 0) return shape;
      if (rebuild) {
        const again = rebuild();
        if (this.signedVolume(again) > 0) return again;
      }
      return this.track(shape.Reversed());
    } catch { /* not a closed solid — leave it as built */ }
    return shape;
  }

  extrude(sketchDef: SketchDef, depth: number): TopoDS_Shape {
    const oc = this.oc as OcAny;
    const face = this.buildSketchFace(sketchDef);
    const extDir = this.sketchNormal(sketchDef.plane);
    const vec = this.track(new oc.gp_Vec_4(extDir[0] * depth, extDir[1] * depth, extDir[2] * depth));
    const sweep = (f: TopoDS_Shape): TopoDS_Shape => {
      const prism = this.track(new oc.BRepPrimAPI_MakePrism_1(f, vec, false, true));
      prism.Build(this.track(new oc.Message_ProgressRange_1()));
      return this.track(prism.Shape());
    };
    return this.orientSolid(sweep(face), () => sweep(this.track(face.Reversed())));
  }

  revolve(sketchDef: SketchDef, angleDeg: number, axis: "x" | "y" | "z" = "z"): TopoDS_Shape {
    const oc = this.oc as OcAny;
    const face = this.buildSketchFace(sketchDef);
    const origin = this.track(new oc.gp_Pnt_3(0, 0, 0));
    const dx = axis === "x" ? 1 : 0;
    const dy = axis === "y" ? 1 : 0;
    const dz = axis === "z" ? 1 : 0;
    const dir = this.track(new oc.gp_Dir_4(dx, dy, dz));
    const ax1 = this.track(new oc.gp_Ax1_2(origin, dir));
    const angleRad = (angleDeg * Math.PI) / 180;
    const sweep = (f: TopoDS_Shape): TopoDS_Shape => {
      const revol = this.track(new oc.BRepPrimAPI_MakeRevol_1(f, ax1, angleRad, false));
      revol.Build(this.track(new oc.Message_ProgressRange_1()));
      return this.track(revol.Shape());
    };
    return this.orientSolid(sweep(face), () => sweep(this.track(face.Reversed())));
  }

  loft(sketchDefs: SketchDef[], guides?: SketchDef[]): TopoDS_Shape {
    const oc = this.oc as OcAny;

    // Build the section wires OUTSIDE the retry below.
    //
    // These used to be built inside `tryThruSections`, whose catch-all exists to
    // fall back from smooth to ruled lofting. That catch also swallowed every
    // wire error — so a profile with a 2 mm gap between two segments, which
    // buildSketchWire reports precisely (naming both segments, both points and
    // the distance), reached the user as the generic "loft() failed — wires may
    // not be compatible", pointing at nothing. Build them first and let a wire
    // problem propagate as itself; only the ThruSections call gets the fallback.
    const wires = sketchDefs.map((def) => oc.TopoDS.Wire_1(this.buildSketchWire(def)));
    const guideWires = (guides ?? []).map((g) => {
      try { return oc.TopoDS.Wire_1(this.buildSketchWire(g)); }
      catch { return null; }   // a bad guide curve is optional detail, not the model
    });

    const tryThruSections = (ruled: boolean): TopoDS_Shape | null => {
      try {
        const thru = this.track(new oc.BRepOffsetAPI_ThruSections(true, ruled, 1e-6));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (thru as any).CheckCompatibility(true);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        for (const wire of wires) (thru as any).AddWire(wire);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        for (const g of guideWires) if (g) (thru as any).AddGuideWire(g);
        thru.Build(this.track(new oc.Message_ProgressRange_1()));
        if (thru.IsDone()) return this.track(thru.Shape());
      } catch { /* fall through to the ruled attempt */ }
      return null;
    };

    const result = tryThruSections(false) ?? tryThruSections(true);
    if (result) return this.orientSolid(result);
    throw new Error(
      `loft() failed — ThruSections could not blend ${wires.length} section wires. ` +
      "The sections are closed, so check they have compatible shapes and consistent " +
      "orientation, and that each sketch has its own offset (parallel planes).",
    );
  }

  /**
   * Open-shell loft (surface, not solid) through 2+ profile curves.
   * Uses BRepOffsetAPI_ThruSections with isSolid=false — the result is a BRep
   * shell without end caps. Use for Class-A surface patches and organic skins.
   *
   * OCCT classes: BRepOffsetAPI_ThruSections(isSolid=false, ruled=false)
   */
  surfaceLoft(sketchDefs: SketchDef[]): TopoDS_Shape {
    const oc = this.oc as OcAny;
    if (sketchDefs.length < 2) throw new Error("surfaceLoft() requires at least 2 sketch sections.");

    const tryThru = (ruled: boolean, smooth: boolean): TopoDS_Shape | null => {
      try {
        const thru = this.track(new oc.BRepOffsetAPI_ThruSections(false, ruled, 1e-6));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (thru as any).CheckCompatibility(false);
        // G1 smoothing: SetSmoothing + Approx_Centripetal parametrization + C1 continuity.
        // Only attempted for non-ruled surfaces — ruled ones use linear interpolation.
        if (smooth && !ruled) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (thru as any).SetSmoothing(true);
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (thru as any).SetParType(1);        // Approx_Centripetal = 1
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (thru as any).SetContinuity(2);     // GeomAbs_C1 = 2
          } catch { /* smoothing methods unavailable in this build — continue */ }
        }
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

    // Chain: G1-smooth → unsmoothed → ruled fallback
    const result = tryThru(false, true) ?? tryThru(false, false) ?? tryThru(true, false);
    if (result) return result;
    throw new Error("surfaceLoft() failed — profile wires may be incompatible.");
  }

  /**
   * Fill a closed boundary with a smooth surface patch.
   * Each boundary is a SketchDef wire; all wires must form a closed loop.
   *
   * Three strategies (most-to-least capable):
   *   1. BRepFill_Filling G1 — tangent continuity; each boundary edge is constrained
   *      to be tangent to an infinite planar support face in the sketch plane.
   *      Produces Class-A quality surface that is flat at boundaries.
   *   2. BRepFill_Filling G0 — position continuity (original behavior).
   *   3. BRepBuilderAPI_MakeFace — planar fallback for coplanar boundaries.
   *
   * OCCT classes: BRepFill_Filling (Add_1 / Add_2), BRepBuilderAPI_MakeFace
   *
   * G1 overload: BRepFill_Filling::Add(edge, supportFace, GeomAbs_G1=1, isBound=true)
   * The support face is an infinite gp_Pln in the boundary's sketch plane.
   * The edge lies on this plane (sketchPt ensures plane-local coords), so OCCT
   * can evaluate the plane normal as the tangent reference at each boundary point.
   */
  boundarySurface(boundaryDefs: SketchDef[], continuity: "G0" | "G1" = "G1"): TopoDS_Shape {
    const oc = this.oc as OcAny;
    if (boundaryDefs.length < 2) throw new Error("boundarySurface() requires at least 2 boundary curves.");

    const wires: TopoDS_Shape[] = boundaryDefs.map((def) => this.buildSketchWire(def));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (typeof (oc as any).BRepFill_Filling === "function") {

      // ── Strategy 1: G1 tangent fill via infinite plane support faces ────
      if (continuity === "G1") {
        try {
          // Build one infinite planar support face per boundary sketch plane.
          // Each boundary's edges lie in their sketch plane, so OCCT can use the
          // plane's normal as the tangent reference for the G1 constraint.
          const supportFaces: (TopoDS_Shape | null)[] = boundaryDefs.map((def) => {
            try {
              const [nx, ny, nz] = this.sketchNormal(def.plane ?? "xy");
              const pln = this.track(new oc.gp_Pln_3(
                this.track(new oc.gp_Pnt_3(0, 0, 0)),
                this.track(new oc.gp_Dir_4(nx, ny, nz)),
              ));
              const fm    = this.track(new oc.BRepBuilderAPI_MakeFace_3(pln));
              const fmAny = fm as unknown as OcAny;
              return fmAny.Face ? this.track(fmAny.Face()) : null;
            } catch { return null; }
          });

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const filler  = this.track(new (oc as any).BRepFill_Filling());
          const fa      = filler as unknown as OcAny;
          let   added   = 0;

          for (let wi = 0; wi < wires.length; wi++) {
            const sf = supportFaces[wi];
            const ex = this.track(new oc.TopExp_Explorer_2(
              wires[wi]!,
              oc.TopAbs_ShapeEnum.TopAbs_EDGE  as never,
              oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
            ));
            for (; ex.More(); ex.Next()) {
              const edge        = oc.TopoDS.Edge_1(ex.Current());
              let   addedEdge   = false;

              // Try 4-arg G1 overload: Add(edge, face, order=GeomAbs_G1=1, isBound=true)
              if (sf) {
                for (const fn of ["Add_2", "Add"] as const) {
                  try {
                    if (typeof fa[fn] === "function") {
                      fa[fn](edge, sf, 1 /* GeomAbs_G1 */, true);
                      addedEdge = true;
                      added++;
                      break;
                    }
                  } catch { /* try next overload name */ }
                }
              }

              // Per-edge G0 fallback if no support face or all G1 overloads threw
              if (!addedEdge) {
                try {
                  if      (typeof fa.Add_1 === "function") { fa.Add_1(edge, 0, false); added++; }
                  else if (typeof fa.Add   === "function") { fa.Add(edge, 0, false);   added++; }
                } catch { /* skip this edge */ }
              }
              edge.delete();
            }
          }

          if (added > 0 && typeof fa.Build === "function") {
            fa.Build();
            if (fa.IsDone?.()) return this.track(fa.Face());
          }
        } catch { /* fall through to G0 */ }
      }

      // ── Strategy 2: G0 position-only fill (original behavior) ───────────
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const filler  = this.track(new (oc as any).BRepFill_Filling());
        const fa      = filler as unknown as OcAny;
        let   added   = 0;

        for (const wire of wires) {
          const ex = this.track(new oc.TopExp_Explorer_2(
            wire,
            oc.TopAbs_ShapeEnum.TopAbs_EDGE  as never,
            oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
          ));
          for (; ex.More(); ex.Next()) {
            const edge = oc.TopoDS.Edge_1(ex.Current());
            try {
              if      (typeof fa.Add_1 === "function") { fa.Add_1(edge, 0, false); added++; }
              else if (typeof fa.Add   === "function") { fa.Add(edge, 0, false);   added++; }
            } catch { /* skip incompatible edge */ }
            edge.delete();
          }
        }
        if (added > 0 && typeof fa.Build === "function") {
          fa.Build();
          if (fa.IsDone?.()) return this.track(fa.Face());
        }
      } catch { /* fall through to planar */ }
    }

    // ── Strategy 3: join all boundary wires and build a planar face ─────────
    try {
      const joinedWire = this.track(new oc.BRepBuilderAPI_MakeWire_1());
      const joinAny    = joinedWire as unknown as OcAny;
      for (const wire of wires) {
        if      (typeof joinAny.Add_2 === "function") joinAny.Add_2(oc.TopoDS.Wire_1(wire));
        else if (typeof joinAny.Add   === "function") joinAny.Add(oc.TopoDS.Wire_1(wire));
      }
      if (!joinedWire.IsDone()) throw new Error("boundary wire join failed");

      const firstPlane = boundaryDefs[0]?.plane ?? "xy";
      const [nx, ny, nz] = this.sketchNormal(firstPlane);
      const origin  = this.track(new oc.gp_Pnt_3(0, 0, 0));
      const nDir    = this.track(new oc.gp_Dir_4(nx, ny, nz));
      const pln     = this.track(new oc.gp_Pln_3(origin, nDir));
      const fMaker  = this.track(new oc.BRepBuilderAPI_MakeFace_3(pln));
      fMaker.Add(this.track(oc.TopoDS.Wire_1(joinedWire.Wire())));
      if (fMaker.IsDone()) return this.track(fMaker.Face());
    } catch { /* fall through */ }

    throw new Error("boundarySurface() failed — boundaries may not form a closed loop.");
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

  rib(sketchDef: SketchDef, thickness: number, height: number, draftAngle = 0): TopoDS_Shape {
    const { segments, plane } = sketchDef;
    let result: TopoDS_Shape | null = null;

    for (const seg of segments) {
      let ribSolid: TopoDS_Shape | null = null;

      if (seg.kind === "line") {
        ribSolid = this.ribFromLine(seg.x1, seg.y1, seg.x2, seg.y2, plane, thickness, height);
      } else if (seg.kind === "arc") {
        // Sample arc into line segments, build one rib per chord
        ribSolid = this.ribFromArc(seg.cx, seg.cy, seg.r, seg.a1, seg.a2, plane, thickness, height);
      } else if (seg.kind === "spline") {
        // Treat consecutive control-point pairs as line segments
        const pts = seg.points;
        for (let i = 0; i + 1 < pts.length; i++) {
          const [ax, ay] = pts[i]!;
          const [bx, by] = pts[i + 1]!;
          const s = this.ribFromLine(ax, ay, bx, by, plane, thickness, height);
          if (s) ribSolid = ribSolid ? this.union(ribSolid, s) : s;
        }
      } else {
        // Closed profile (circle, rect, polygon, ellipse) — extrude directly as a rib slab
        const ribDef: SketchDef = { plane, segments: [seg] };
        try { ribSolid = this.extrude(ribDef, height); } catch { /* skip */ }
      }

      if (ribSolid) result = result ? this.union(result, ribSolid) : ribSolid;
    }

    if (!result) throw new Error("rib() failed — no valid segments in sketch.");

    // Optional mold-release draft on rib walls (positive angle = taper inward toward top)
    if (draftAngle > 0) {
      const dir = plane === "xy" ? "z" : plane === "xz" ? "y" : "x";
      try { result = this.draft(result, draftAngle, dir); } catch { /* keep undrafted */ }
    }

    return result;
  }

  private ribFromLine(
    x1: number, y1: number,
    x2: number, y2: number,
    plane: SketchPlane,
    thickness: number,
    height: number,
  ): TopoDS_Shape | null {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1e-6) return null;

    // Perpendicular in 2D sketch space — correct for xy, xz, yz because
    // sketchPt() maps (u, v) to the right 3D plane and extrude() uses sketchNormal().
    const ux = dx / len, uy = dy / len;
    const px = -uy, py = ux;
    const ht = thickness / 2;

    const corners: Array<[number, number]> = [
      [x1 + px * ht, y1 + py * ht],
      [x2 + px * ht, y2 + py * ht],
      [x2 - px * ht, y2 - py * ht],
      [x1 - px * ht, y1 - py * ht],
    ];

    const polyDef: SketchDef = { plane, segments: [{ kind: "polygon", points: corners }] };
    try { return this.extrude(polyDef, height); } catch { return null; }
  }

  private ribFromArc(
    cx: number, cy: number, r: number,
    a1Deg: number, a2Deg: number,
    plane: SketchPlane,
    thickness: number,
    height: number,
  ): TopoDS_Shape | null {
    // Sample the arc into N chords; N scales with angular span so small arcs get fewer segments
    const spanDeg = Math.abs(a2Deg - a1Deg);
    const N = Math.max(4, Math.ceil(spanDeg / 15));   // one chord every ~15°
    const step = (a2Deg - a1Deg) / N;
    const toRad = Math.PI / 180;

    let result: TopoDS_Shape | null = null;
    for (let i = 0; i < N; i++) {
      const ang1 = (a1Deg + i * step) * toRad;
      const ang2 = (a1Deg + (i + 1) * step) * toRad;
      const ax = cx + r * Math.cos(ang1);
      const ay = cy + r * Math.sin(ang1);
      const bx = cx + r * Math.cos(ang2);
      const by = cy + r * Math.sin(ang2);
      const s = this.ribFromLine(ax, ay, bx, by, plane, thickness, height);
      if (s) result = result ? this.union(result, s) : s;
    }
    return result;
  }

  /* -------------------- sketch → planar OCCT face ------------------------- */

  /**
   * Returns the extrusion normal for a sketch plane.
   * XY → +Z, XZ → +Y, YZ → +X
   */
  /**
   * Axis frame for a CIRCULAR curve drawn in a sketch plane.
   *
   * The DSL contract is that `arc(cx, cy, r, a1, a2)` measures its angles from
   * the sketch's +X axis toward its +Y axis, so the point at angle `a` is
   * `(cx + r·cos a, cy + r·sin a)` in sketch coordinates. Honouring that means
   * pinning BOTH axes of the circle's `gp_Ax2`: the X direction is where angle 0
   * points, and gp_Ax2 derives its Y as `normal × xDirection`.
   *
   * Passing only a point and a normal — which the arc and circle paths did — lets
   * OCCT choose an arbitrary X, and on the "xz" plane the sketch normal (0,1,0)
   * gives `(0,1,0) × (1,0,0) = (0,0,-1)`: the arc sweeps toward −Z while the DSL
   * says +Z, mirroring every arc about the sketch's X axis. Profiles built from
   * arcs then did not close (MakeWire rejected them, or loft blended an open wire
   * into a ribbon), and "xz" is precisely the plane the spec tells authors to draw
   * profiles on. Hence an explicit frame per plane, chosen so `normal × xDir`
   * equals that plane's sketch +Y in sketchPt():
   *   xy → (x, y, offset)  xz → (x, offset, y)  yz → (offset, x, y)
   */
  private sketchCircleAxes(plane: SketchPlane): {
    normal: [number, number, number];
    xDir: [number, number, number];
  } {
    // xy: n×x = (0,0,1)×(1,0,0) = (0,1,0) = sketch +Y ✓
    if (plane === "xy") return { normal: [0, 0, 1], xDir: [1, 0, 0] };
    // xz: sketch +Y is world +Z. (0,-1,0)×(1,0,0) = (0,0,1) ✓  (the sketch normal
    // (0,1,0) would give (0,0,-1) — the mirror this method exists to prevent)
    if (plane === "xz") return { normal: [0, -1, 0], xDir: [1, 0, 0] };
    // yz: sketch +X is world +Y, sketch +Y is world +Z. (1,0,0)×(0,1,0) = (0,0,1) ✓
    return { normal: [1, 0, 0], xDir: [0, 1, 0] };
  }

  private sketchNormal(plane: SketchPlane): [number, number, number] {
    if (plane === "xy") return [0, 0, 1];
    if (plane === "xz") return [0, 1, 0];
    return [1, 0, 0]; // yz
  }

  /**
   * Map 2D sketch coordinate (x, y) to 3D based on plane, displaced by `offset`
   * along that plane's normal.
   * XY: (x, y, offset) — XZ: (x, offset, y) — YZ: (offset, x, y)
   *
   * The offset is what makes multi-station lofting possible: each section wire
   * can sit on its own parallel plane (sketch("yz", -2400) … sketch("yz", 2290))
   * instead of every sketch collapsing onto the world plane through the origin.
   */
  private sketchPt(
    x: number,
    y: number,
    plane: SketchPlane,
    offset = 0,
  ): [number, number, number] {
    if (plane === "xy") return [x, y, offset];
    if (plane === "xz") return [x, offset, y];
    return [offset, x, y];
  }

  /** Build a closed TopoDS_Wire from a SketchDef. Used by extrude, revolve, and loft. */
  private buildSketchWire(sketchDef: SketchDef): TopoDS_Shape {
    const oc = this.oc as OcAny;
    const { plane } = sketchDef;
    const offset = sketchDef.offset ?? 0;

    if (sketchDef.segments.length === 0) throw new Error("sketch() has no segments.");

    // Measure the chain BEFORE handing it to OCCT.
    //
    // MakeWire needs consecutive edges to meet within ~1e-7, and an arc profile
    // never does on the first try: an arc ends at (cx + r·cos a2, cy + r·sin a2),
    // and even a geometrically perfect one lands ~1e-16 off a round number
    // because cos(270°) is not 0. Those junctions are welded shut here.
    //
    // A gap too large to weld is a real modelling error, and it used to surface
    // either as "segments may not be connected" (naming nothing) or — when the
    // chain connected but never closed — as a silently OPEN wire that loft()
    // blended into a ribbon and reported as "wires may not be compatible".
    // Neither said where the profile broke, so report the junction outright.
    const report = analyzeSketchChain(sketchDef.segments);
    if (report.gaps.length > 0) throw new Error(formatGapError(sketchDef.segments, report));
    const segments = weldSketchChain(sketchDef.segments, report);

    const wireBuilder = this.track(new oc.BRepBuilderAPI_MakeWire_1());

    for (const seg of segments) {
      this.addSegmentToWire(wireBuilder, seg, plane, offset);
    }

    if (!wireBuilder.IsDone()) throw new Error("Wire construction failed — segments may not be connected.");
    const wire = this.track(wireBuilder.Wire());
    // Belt and braces: a chain the analysis passed should always close, but an
    // open wire reaching extrude/loft is the failure this method exists to stop.
    if (!report.selfClosed && (wire as unknown as { Closed_1?: () => boolean }).Closed_1?.() === false) {
      throw new Error(
        "Sketch profile built an OPEN wire — extrude/loft need a closed loop. " +
        "Check that the last segment returns exactly to the first segment's start point.",
      );
    }
    return wire;
  }

  /** Build a planar TopoDS_Face from a SketchDef. */
  private buildSketchFace(sketchDef: SketchDef): TopoDS_Shape {
    const oc = this.oc as OcAny;
    const { plane } = sketchDef;
    const offset = sketchDef.offset ?? 0;

    const wire = this.buildSketchWire(sketchDef);

    // Build a planar face from the plane + wire. The support plane must sit at
    // the sketch's offset, otherwise the wire does not lie on it and MakeFace fails.
    const [nx, ny, nz] = this.sketchNormal(plane);
    const origin = this.track(new oc.gp_Pnt_3(nx * offset, ny * offset, nz * offset));
    const normalDir = this.track(new oc.gp_Dir_4(nx, ny, nz));
    const pln = this.track(new oc.gp_Pln_3(origin, normalDir));

    const make = (w: TopoDS_Shape): TopoDS_Shape => {
      const faceMaker = this.track(new oc.BRepBuilderAPI_MakeFace_3(pln));
      faceMaker.Add(w);
      if (!faceMaker.IsDone()) throw new Error("Face construction failed.");
      return this.track(faceMaker.Face());
    };
    const face = make(wire);
    // A wire wound clockwise about the plane's normal does not bound a region of
    // the plane — it bounds a HOLE in it, and the "face" is everything else. On
    // "xz" (normal +Y, and x × z = −y) that is every profile drawn counter-
    // clockwise in its own sketch coordinates. Whatever is swept from such a face
    // is inside-out, and a subtract() on it adds the tool instead of removing it.
    // The profile's winding carries no meaning, so take the inside either way.
    try {
      const gp = new oc.GProp_GProps_1();
      let area = 0;
      try {
        oc.BRepGProp.SurfaceProperties_1(face, gp, false, false);
        area = gp.Mass() as number;
      } finally {
        gp.delete();
      }
      if (area < 0) return make(this.track(oc.TopoDS.Wire_1(this.track(wire.Reversed()))));
    } catch { /* cannot measure — keep the face as built */ }
    return face;
  }

  private addSegmentToWire(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    wireBuilder: any,
    seg: SketchSegment,
    plane: SketchPlane,
    offset = 0,
  ): void {
    const oc = this.oc as OcAny;

    switch (seg.kind) {
      case "line": {
        const [x1, y1, z1] = this.sketchPt(seg.x1, seg.y1, plane, offset);
        const [x2, y2, z2] = this.sketchPt(seg.x2, seg.y2, plane, offset);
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
          const [ax, ay, az] = this.sketchPt(c1[0], c1[1], plane, offset);
          const [bx, by, bz] = this.sketchPt(c2[0], c2[1], plane, offset);
          const pa = this.track(new oc.gp_Pnt_3(ax, ay, az));
          const pb = this.track(new oc.gp_Pnt_3(bx, by, bz));
          const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_3(pa, pb));
          wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        }
        break;
      }

      case "circle": {
        const [cx, cy, cz] = this.sketchPt(seg.cx, seg.cy, plane, offset);
        // Same frame as arc(): a full circle is shape-identical either way, but
        // its seam and parametrisation should agree with the arcs beside it.
        const { normal: [nx, ny, nz], xDir: [ax, ay, az] } = this.sketchCircleAxes(plane);
        const centre = this.track(new oc.gp_Pnt_3(cx, cy, cz));
        const nDir   = this.track(new oc.gp_Dir_4(nx, ny, nz));
        const xDir   = this.track(new oc.gp_Dir_4(ax, ay, az));
        const ax2    = this.track(new (oc as OcAny).gp_Ax2_2(centre, nDir, xDir));
        const circ   = this.track(new oc.gp_Circ_2(ax2, seg.r));
        const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_8(circ));
        wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        break;
      }

      case "arc": {
        const [cx, cy, cz] = this.sketchPt(seg.cx, seg.cy, plane, offset);
        // Both axes pinned: angle 0 must be the sketch's +X and the sweep must
        // run toward its +Y, or the arc lands somewhere the DSL never described.
        const { normal: [nx, ny, nz], xDir: [ax, ay, az] } = this.sketchCircleAxes(plane);
        const centre = this.track(new oc.gp_Pnt_3(cx, cy, cz));
        const nDir   = this.track(new oc.gp_Dir_4(nx, ny, nz));
        const xDir   = this.track(new oc.gp_Dir_4(ax, ay, az));
        const ax2    = this.track(new (oc as OcAny).gp_Ax2_2(centre, nDir, xDir));
        const circ   = this.track(new oc.gp_Circ_2(ax2, seg.r));
        const a1Rad  = (seg.a1 * Math.PI) / 180;
        const a2Rad  = (seg.a2 * Math.PI) / 180;
        const arcMaker = this.track(new oc.GC_MakeArcOfCircle_1(circ, a1Rad, a2Rad, true));
        // GC_MakeArcOfCircle.Value() returns a Handle_Geom_TrimmedCurve, but
        // BRepBuilderAPI_MakeEdge_24 is bound to Handle_Geom_Curve. embind rejects
        // the subclass handle ("Expected null or instance of Handle_Geom_Curve,
        // got an instance of Handle_Geom_TrimmedCurve"), which surfaced as a STEP
        // export failure. Upcast through the raw Geom_Curve* the handle wraps.
        const trimmed = arcMaker.Value();
        const curve = this.track(new (oc as OcAny).Handle_Geom_Curve_2(trimmed.get()));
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
            const [px, py, pz] = this.sketchPt(sx, sy, plane, offset);
            const pt = this.track(new oc.gp_Pnt_3(px, py, pz));
            arr.SetValue(i + 1, pt);
          }
          const geomAbs = (oc as OcAny).GeomAbs_Shape as Record<string, unknown> | undefined;
          const continuity = geomAbs?.GeomAbs_C2 ?? 3; // GeomAbs_C2 = 3
          const bsplineMaker = this.track(
            new (oc as OcAny).GeomAPI_PointsToBSpline_2(arr, 3, 8, continuity as never, 1e-3),
          );
          if (!bsplineMaker.IsDone()) break;
          // Curve() yields a Handle_Geom_BSplineCurve; upcast to Handle_Geom_Curve
          // so embind accepts it in BRepBuilderAPI_MakeEdge (same fix as the arc path).
          const bspline = this.track(new (oc as OcAny).Handle_Geom_Curve_2(bsplineMaker.Curve().get()));
          const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_24(bspline as never));
          if (edgeMaker.IsDone()) wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        } catch { /* B-spline construction failed — skip segment */ }
        break;
      }

      case "ellipse": {
        const { cx, cy, rx, ry } = seg;
        const [ecx, ecy, ecz] = this.sketchPt(cx, cy, plane, offset);
        const [nx, ny, nz] = this.sketchNormal(plane);
        const centre = this.track(new oc.gp_Pnt_3(ecx, ecy, ecz));
        const nDir   = this.track(new oc.gp_Dir_4(nx, ny, nz));

        // Major axis direction: x-dir of sketch. If ry > rx, swap to sketch y-direction.
        let [xdx, xdy, xdz]: [number, number, number] = plane === "yz" ? [0, 1, 0] : [1, 0, 0];
        if (ry > rx) [xdx, xdy, xdz] = plane === "xy" ? [0, 1, 0] : [0, 0, 1];
        const xDir = this.track(new oc.gp_Dir_4(xdx, xdy, xdz));
        const majorR = Math.max(rx, ry);
        const minorR = Math.min(rx, ry);

        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const oca = oc as any;
          // gp_Ax2_2(P, N, Vx) — 3-arg form; use `as any` to bypass strict overload types
          const ax2 = this.track(new oca.gp_Ax2_2(centre, nDir, xDir));
          const elips = this.track(new oca.gp_Elips_2(ax2, majorR, minorR));
          // MakeEdge overload for full gp_Elips varies by opencascade.js build — try both
          for (const ctorName of ["BRepBuilderAPI_MakeEdge_10", "BRepBuilderAPI_MakeEdge_11"]) {
            if (typeof oca[ctorName] === "function") {
              try {
                const em = this.track(new oca[ctorName](elips));
                if (em.IsDone()) { wireBuilder.Add_1(this.track(em.Edge())); break; }
              } catch { /* try next overload */ }
            }
          }
        } catch { /* ellipse construction failed — segment skipped */ }
        break;
      }

      case "polygon": {
        const { points } = seg;
        if (points.length < 3) break;
        for (let i = 0; i < points.length; i++) {
          const [ax2d, ay2d] = points[i]!;
          const [bx2d, by2d] = points[(i + 1) % points.length]!;
          const [ax, ay, az] = this.sketchPt(ax2d, ay2d, plane, offset);
          const [bx, by, bz] = this.sketchPt(bx2d, by2d, plane, offset);
          const pa = this.track(new oc.gp_Pnt_3(ax, ay, az));
          const pb = this.track(new oc.gp_Pnt_3(bx, by, bz));
          const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_3(pa, pb));
          if (edgeMaker.IsDone()) wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        }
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
    const lin = this.linDeflectionFor(shape);
    let meshed = false;
    try {
      const p = this.track(new (oc as Loose).IMeshTools_Parameters());
      p.Deflection = lin;
      p.Angle = ANG_DEFLECTION;
      p.Relative = false;
      p.InParallel = false;
      p.MinSize = MESH_MIN_FACET;
      this.track(new (oc as Loose).BRepMesh_IncrementalMesh_3(shape, p, this.track(new oc.Message_ProgressRange_1())));
      meshed = true;
    } catch { /* a build without the parameter set: mesh as before */ }
    if (!meshed) {
      this.track(new oc.BRepMesh_IncrementalMesh_2(shape, lin, false, ANG_DEFLECTION, false));
    }
    const meshDebug = !!(globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.ARC_MESH_DEBUG;
    const marks: Array<[string, number]> = [["start", Date.now()]];
    const mark = (what: string) => { if (meshDebug) marks.push([what, Date.now()]); };
    mark("triangulated");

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
      const faceBBox: BBox = this.computeShapeBBox(face, "meshed");

      // (what kind of surface it is: read first, the way its area is measured depends on it)
      const { surfaceType, surfaceParams, uvBounds } = this.extractFaceSurfaceData(face, surfEnum);

      // Area + centroid via OCCT GProp (analytical, not mesh-based)
      let area = 0;
      let centroid: Vec3 = { x: 0, y: 0, z: 0 };
      try {
        const gp: any = new (oc as OcAny).GProp_GProps_1();
        try {
          // Exact for the analytic surfaces. A free-form patch (the corner of a blend) is measured on
          // its own triangles: its exact integral costs a hundred times more, on a part that has
          // hundreds of them once every edge is rounded, and nobody reads its fourth digit.
          (oc as OcAny).BRepGProp.SurfaceProperties_1(face, gp, false, surfaceType === "bspline" || surfaceType === "other");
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
    mark("faces and edges read");
    const vertexRecords = this.extractVertices(shape, vertexHashToEdgeOrds);
    mark("vertices read");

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
          // (the same trade for the whole body once it has free-form faces: its triangles, already made)
          const freeForm = faceRecords.some((f) => f.surfaceType === "bspline" || f.surfaceType === "other");
          (oc as OcAny).BRepGProp.VolumeProperties_1(shape, gp, false, false, freeForm);
          volume = Math.abs(gp.Mass() as number);
        } finally {
          gp.delete();
        }
      } catch { /* volume stays 0 for open shells */ }

      const surfaceArea = faceRecords.reduce((s, f) => s + f.area, 0);
      // Body bbox via OCCT BRepBndLib (analytical, not tessellation-derived)
      const bodyBBox = this.computeShapeBBox(shape, "meshed");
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

    // Which edges are still sharp: measured (face normals along each edge), for the report.
    let sharp: TopologyMap["sharp"];
    try {
      if (edgeRecords.length <= 6000) {
        const s = this.sharpEdgeSummary(shape);
        sharp = { count: s.count, total: s.total, at: s.at.map((m) => ({ x: m[0], y: m[1], z: m[2] })), room: s.room, threadForm: s.threadForm };
      }
    } catch { /* left unsaid rather than guessed */ }

    if (meshDebug) {
      mark("bodies and sharp edges");
      console.warn("toMesh: " + marks.slice(1).map(([what, at], i) => `${what} ${((at - marks[i]![1]) / 1000).toFixed(1)} s`).join(" · "));
    }
    // (only when asked: see TopologyMap.exactBox)
    let exactBox: BBox | undefined;
    if (this.exactBoxNext) {
      try { exactBox = this.computeShapeBBox(shape, "exact"); } catch { /* the report's own measure stands */ }
    }

    const topologyMap: TopologyMap = {
      meshId:            meshIdCounter++,
      faces:             faceRecords,
      edges:             edgeRecords,
      vertices:          vertexRecords,
      bodies:            bodyRecords,
      faceIndexBuffer,
      edgeSegmentBuffer,
      ...(sharp ? { sharp } : {}),
      ...(exactBox ? { exactBox } : {}),
    };

    return { mesh, triangleCount: indices.length / 3, topologyMap };
  }

  /* -------------------- topology extraction helpers ----------------------- */

  /** Exact bounding box via BRepBndLib — no tessellation dependency. */
  private computeShapeBBox(shape: TopoDS_Shape, how: "exact" | "quick" | "meshed" = "exact"): BBox {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ocAny = this.oc as OcAny;
    const box: any = new ocAny.Bnd_Box_1();
    try {
      // "quick": each surface's own bounds (a free-form patch: its control points) - never too
      // small, sometimes too big, and nearly free. "meshed": from the triangles a shape that has
      // just been tessellated carries - true to the chord deflection, and nearly free as well.
      // "exact" (below) searches every face for its extremes: seconds on a part full of blends.
      if (how !== "exact") {
        let done = false;
        try {
          if (how === "quick") ocAny.BRepBndLib.Add(shape, box, false);
          else ocAny.BRepBndLib.AddOptimal(shape, box, true, false);
          done = !box.IsVoid();
        } catch { /* exact, below */ }
        if (done) {
          const lo: any = box.CornerMin();
          const hi: any = box.CornerMax();
          const quick: BBox = {
            xMin: lo.X() as number, yMin: lo.Y() as number, zMin: lo.Z() as number,
            xMax: hi.X() as number, yMax: hi.Y() as number, zMax: hi.Z() as number,
          };
          lo.delete(); hi.delete();
          return quick;
        }
        box.SetVoid();
      }
      // AddOptimal, not Add. Plain Add takes a NURBS surface's control-point
      // hull as its box, which over-states a curved solid badly: a 132 x 78 x 97
      // elbow whose bore is a trimmed torus measured 190 x 136 x 155, inflated by
      // a uniform 29 mm on every side. That is not cosmetic — checkBooleanResult
      // compares these boxes, so the over-statement made every boolean involving
      // a swept or revolved surface look like it had grown, and the guard
      // rejected correct geometry. It blocked smooth pipe bends outright.
      try {
        ocAny.BRepBndLib.AddOptimal(shape, box, false, false);
      } catch {
        ocAny.BRepBndLib.Add(shape, box, false); // older builds: analytical hull
      }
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

  /**
   * Chord deflection sized to the shape. A fixed absolute cannot serve both a
   * 20mm bolt and a 37-metre airliner: at 0.1mm the aircraft tessellated to 982k
   * triangles, a quarter of them in one engine nacelle.
   *
   * Driven by the SMALLEST bbox dimension. The diagonal was tried first and
   * regressed grouped parts — seven pizzas unioned into one color() part span
   * 4.1m, so each 165mm disc was meshed at ~1mm and came out faceted when zoomed
   * in. The smallest dimension is a better proxy for local feature size: on a
   * curved body it tracks the smallest radius, and on a flat plate it costs
   * nothing since a plate meshes to 12 triangles regardless.
   */
  private linDeflectionFor(shape: TopoDS_Shape): number {
    try {
      const b = this.computeShapeBBox(shape);
      const dx = b.xMax - b.xMin, dy = b.yMax - b.yMin, dz = b.zMax - b.zMin;
      // Ignore degenerate axes (a flat plate has one ~zero extent) so a thin
      // part is not forced to the finest mesh by its own thickness.
      const extents = [dx, dy, dz].filter((v) => Number.isFinite(v) && v > 1e-6);
      if (extents.length === 0) return LIN_DEFLECTION_MIN;
      const minDim = Math.min(...extents);
      return Math.min(
        LIN_DEFLECTION_MAX,
        Math.max(LIN_DEFLECTION_MIN, minDim * LIN_DEFLECTION_RATIO),
      );
    } catch {
      return LIN_DEFLECTION_MIN;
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
      new oc.BRepMesh_IncrementalMesh_2(shape, this.linDeflectionFor(shape), false, ANG_DEFLECTION, false),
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

  fromStlToStep(stlBytes: Uint8Array, onProgress?: (p: StepProgress) => void): Uint8Array {
    const oc = this.oc as OcAny;
    const report = (phase: string, frac: number): void => { if (onProgress) onProgress({ phase, frac }); };

    // ── 1. Parse (robust: binary with "solid" header, ASCII >1MB, wrong count) ──
    report("Parsing triangles", 0.02);
    const rawTris = parseMeshStl(stlBytes);
    if (rawTris.length === 0) {
      throw new Error("STL read failed — no triangles found. Ensure the file is a valid ASCII or binary STL.");
    }

    // ── 2. Weld shared vertices, compute per-triangle normals ─────────────
    report("Welding vertices", 0.06);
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
    report("Segmenting planar regions", 0.12);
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

    // Curved/organic meshes (too many faces to sew into a solid or fit
    // analytically) are written as a CAD-openable faceted B-Rep directly in JS:
    // meshopt-decimated to a clean budget and emitted as chunked shells so the
    // downloaded STEP opens (~45s for ~100k faces, near-linear) AND shades in
    // real viewers (imagetostl, BNC CAD — each triangle is a planar
    // ADVANCED_FACE, valid AP214). Full quality is preserved separately: the
    // in-app "View in workspace" renders the raw mesh and the STL holds it.
    const SEWING_FACE_LIMIT = 60_000;
    if (fallbackTris.length > SEWING_FACE_LIMIT) {
      this.lastConversionFaceted = true;
      // Map the writer's 0..1 progress into the remaining 0.15..1.0 band.
      return meshToFacetedStep(mesh, (p) => report(p.phase, 0.15 + p.frac * 0.85));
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
    report("Sewing & building solid", 0.5);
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
    report("Writing STEP", 0.9);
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
    report("Writing STEP", 1);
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

  /* ── Faceted fallback for curved/organic meshes ──────────────────────────
   * Now handled by the pure-JS writer meshToFacetedStep() in mesh-to-step.ts,
   * which serialises every triangle directly to AP214 STEP without OCCT sewing
   * (orders of magnitude faster for multi-million-triangle meshes). The old
   * OCCT chunk-and-sew implementation lived here and has been removed. */

  dispose(): void {
    for (let i = this.garbage.length - 1; i >= 0; i--) {
      try { this.garbage[i]!.delete(); } catch { /* ignore double-free */ }
    }
    this.garbage.length = 0;
  }
}

// STL parsing and mesh helpers live in ./mesh-to-brep.ts
