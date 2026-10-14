/**
 * Pure OpenCascade geometry operations for Node.js.
 * Ported from reverse-cad/frontend/src/cad/kernel/occt/ops.ts.
 * No Three.js, no mesh extraction. Geometry operations only.
 *
 * Conventions: mm, Z up.
 *   box:      centred X/Y, base at z=0
 *   cylinder: axis +Z, base at z=0
 *   sphere:   centred at origin
 */

import type { SketchDef, SketchSegment, SketchPlane } from "./ir-types";

const LIN_DEFLECTION = 0.1;
const ANG_DEFLECTION = 0.4;

interface Deletable {
  delete(): void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OcAny = Record<string, any>;

export class OcctNodeOps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private garbage: Deletable[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(readonly oc: any) {}

  private track<T extends Deletable>(o: T): T {
    this.garbage.push(o);
    return o;
  }

  dispose(): void {
    // Dispose in reverse order (most recently allocated first)
    for (let i = this.garbage.length - 1; i >= 0; i--) {
      try {
        this.garbage[i]!.delete();
      } catch {
        // Ignore double-free errors — WASM objects may already be freed
      }
    }
    this.garbage = [];
  }

  /* ─────────────────────────────── primitives ─────────────────────────────── */

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  box(width: number, depth: number, height: number): any {
    const oc = this.oc;
    const maker = this.track(new oc.BRepPrimAPI_MakeBox_2(width, depth, height));
    const shape = this.track(maker.Shape());
    return this.applyTrsf(shape, this.translation(-width / 2, -depth / 2, 0));
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cylinder(height: number, rBottom: number, rTop: number): any {
    const oc = this.oc;
    if (Math.abs(rBottom - rTop) < 1e-9) {
      const maker = this.track(new oc.BRepPrimAPI_MakeCylinder_1(rBottom, height));
      return this.track(maker.Shape());
    }
    const maker = this.track(new oc.BRepPrimAPI_MakeCone_1(rBottom, rTop, height));
    return this.track(maker.Shape());
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sphere(radius: number): any {
    const maker = this.track(new this.oc.BRepPrimAPI_MakeSphere_1(radius));
    return this.track(maker.Shape());
  }

  /* ─────────────────────────────── booleans ───────────────────────────────── */

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  union(a: any, b: any): any {
    const oc = this.oc;
    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Fuse_3(a, b, range));
      op.Build(this.track(new oc.Message_ProgressRange_1()));
      if (op.IsDone()) return this.track(op.Shape());
    } catch { /* fall through to fuzzy retry */ }

    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Fuse_3(a, b, range));
      const opAny = op as OcAny;
      if (typeof opAny.SetFuzzyValue === "function") {
        opAny.SetFuzzyValue(1e-4);
        op.Build(this.track(new oc.Message_ProgressRange_1()));
        if (op.IsDone()) return this.track(op.Shape());
      }
    } catch { /* fall through to identity fallback */ }

    console.warn("[occt] union() failed — shapes may be non-manifold or degenerate. Returning first operand.");
    return a;
  }

  /**
   * Bundle shapes into a single TopoDS_Compound WITHOUT boolean-fusing them —
   * each stays an independent solid, just packaged as one shape for export.
   * Unlike union()/subtract(), this does no BRepAlgoAPI boolean solve at all,
   * so it can't fail on overlapping/touching/near-coincident geometry (a real
   * risk when parts come from real-world measurements that legitimately touch
   * at their real joints) and costs O(N), not the O(N) *expensive* fuse ops
   * union() needs.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  group(shapes: any[]): any {
    const oc = this.oc;
    const compound = this.track(new oc.TopoDS_Compound());
    const builder = this.track(new oc.BRep_Builder());
    builder.MakeCompound(compound);
    for (const shape of shapes) builder.Add(compound, shape);
    return compound;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  subtract(a: any, b: any): any {
    const oc = this.oc;
    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Cut_3(a, b, range));
      op.Build(this.track(new oc.Message_ProgressRange_1()));
      if (op.IsDone()) return this.track(op.Shape());
    } catch { /* fall through to fuzzy retry */ }

    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Cut_3(a, b, range));
      const opAny = op as OcAny;
      if (typeof opAny.SetFuzzyValue === "function") {
        opAny.SetFuzzyValue(1e-4);
        op.Build(this.track(new oc.Message_ProgressRange_1()));
        if (op.IsDone()) return this.track(op.Shape());
      }
    } catch { /* fall through to identity fallback */ }

    console.warn("[occt] subtract() failed — tool may not intersect target. Returning uncut target.");
    return a;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  intersect(a: any, b: any): any {
    const oc = this.oc;
    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Common_3(a, b, range));
      op.Build(this.track(new oc.Message_ProgressRange_1()));
      if (op.IsDone()) return this.track(op.Shape());
    } catch { /* fall through to fuzzy retry */ }

    try {
      const range = this.track(new oc.Message_ProgressRange_1());
      const op = this.track(new oc.BRepAlgoAPI_Common_3(a, b, range));
      const opAny = op as OcAny;
      if (typeof opAny.SetFuzzyValue === "function") {
        opAny.SetFuzzyValue(1e-4);
        op.Build(this.track(new oc.Message_ProgressRange_1()));
        if (op.IsDone()) return this.track(op.Shape());
      }
    } catch { /* fall through */ }

    console.warn("[occt] intersect() failed — shapes may not overlap. Returning first operand.");
    return a;
  }

  /* ─────────────────────────────── transforms ─────────────────────────────── */

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  translate(shape: any, x: number, y: number, z: number): any {
    return this.applyTrsf(shape, this.translation(x, y, z));
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rotateX(shape: any, deg: number): any {
    return this.rotate(shape, "x", deg);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rotateY(shape: any, deg: number): any {
    return this.rotate(shape, "y", deg);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rotateZ(shape: any, deg: number): any {
    return this.rotate(shape, "z", deg);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private rotate(shape: any, axis: "x" | "y" | "z", deg: number): any {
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

  /**
   * Circular array around Z, evenly spaced across totalAngle (360 = full
   * circle) — the original copy plus (count - 1) rotated copies, unioned
   * together. No new OCCT primitive needed: this is exactly rotateZ + union
   * applied in a loop, the same technique the frontend evaluator uses for
   * gear teeth / pulley teeth. Was previously an unimplemented stub in
   * eval-ir.ts, so any DSL using it (e.g. generateTimingPulleyDsl) always
   * fell through to the frontend's browser-side evaluator instead — correct
   * geometry, but with a spurious "compilation failed" warning surfaced to
   * the user even though the model rendered fine.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  circularPattern(shape: any, count: number, totalAngle: number): any {
    if (count <= 1) return shape;
    const step = totalAngle / count;
    let result = shape;
    for (let i = 1; i < count; i++) {
      result = this.union(result, this.rotateZ(shape, i * step));
    }
    return result;
  }

  /* ──────────────────────────── fillet / chamfer ──────────────────────────── */

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private tryFillet(shape: any, radius: number): any | null {
    const oc = this.oc as OcAny;
    try {
      const maker = this.track(
        new oc.BRepFilletAPI_MakeFillet(shape, oc.ChFi3d_FilletShape.ChFi3d_Rational),
      );
      const explorer = this.track(
        new oc.TopExp_Explorer_2(
          shape,
          oc.TopAbs_ShapeEnum.TopAbs_EDGE,
          oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fillet(shape: any, r: number): any {
    for (const radius of [r, r * 0.5, r * 0.25]) {
      const result = this.tryFillet(shape, radius);
      if (result) return result;
    }
    console.warn(`[occt] fillet r=${r} failed at all fallback radii — returning unfilleted solid.`);
    return shape;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private tryChamfer(shape: any, distance: number): any | null {
    const oc = this.oc as OcAny;
    try {
      const maker = this.track(new oc.BRepFilletAPI_MakeChamfer(shape));
      const explorer = this.track(
        new oc.TopExp_Explorer_2(
          shape,
          oc.TopAbs_ShapeEnum.TopAbs_EDGE,
          oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  chamfer(shape: any, d: number): any {
    for (const dist of [d, d * 0.5, d * 0.25]) {
      const result = this.tryChamfer(shape, dist);
      if (result) return result;
    }
    console.warn(`[occt] chamfer d=${d} failed at all fallback distances — returning unchamfered solid.`);
    return shape;
  }

  /* ───────────────────────────── extrude / revolve ────────────────────────── */

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  extrude(sketch: SketchDef, depth: number): any {
    const oc = this.oc as OcAny;
    const face = this.buildSketchFace(sketch);
    const extDir = this.sketchNormal(sketch.plane);
    const vec = this.track(new oc.gp_Vec_4(extDir[0] * depth, extDir[1] * depth, extDir[2] * depth));
    const prism = this.track(new oc.BRepPrimAPI_MakePrism_1(face, vec, false, true));
    prism.Build(this.track(new oc.Message_ProgressRange_1()));
    return this.track(prism.Shape());
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  revolve(sketch: SketchDef, angleDeg: number): any {
    const oc = this.oc as OcAny;
    const face = this.buildSketchFace(sketch);
    const origin = this.track(new oc.gp_Pnt_3(0, 0, 0));
    // Default revolve axis is Z
    const dir = this.track(new oc.gp_Dir_4(0, 0, 1));
    const ax1 = this.track(new oc.gp_Ax1_2(origin, dir));
    const angleRad = (angleDeg * Math.PI) / 180;
    const revol = this.track(new oc.BRepPrimAPI_MakeRevol_1(face, ax1, angleRad, false));
    revol.Build(this.track(new oc.Message_ProgressRange_1()));
    return this.track(revol.Shape());
  }

  /* ─────────────────────────── import methods ─────────────────────────────── */

  /**
   * Read a STEP file's bytes into a single merged TopoDS_Shape (all roots
   * combined). Used to analyze reference geometry — see analyzeSolids below.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readSTEP(bytes: Buffer): any {
    const oc = this.oc as OcAny;
    const vpath = "reference-import.step";

    try {
      oc.FS.writeFile(vpath, new Uint8Array(bytes));
      const reader = this.track(new oc.STEPControl_Reader_1());
      reader.ReadFile(vpath);
      oc.FS.unlink(vpath);
      const progress = this.track(new oc.Message_ProgressRange_1());
      reader.TransferRoots(progress);
      return this.track(reader.OneShape());
    } catch (err) {
      try { oc.FS.unlink(vpath); } catch { /* ignore */ }
      throw err;
    }
  }

  /** Overall bounding box of a shape, in mm. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  boundingBoxOf(shape: any): { w: number; d: number; h: number } {
    const oc = this.oc as OcAny;
    const bbox = this.track(new oc.Bnd_Box_1());
    oc.BRepBndLib.Add(shape, bbox, false);
    const min = this.track(bbox.CornerMin());
    const max = this.track(bbox.CornerMax());
    return {
      w: Math.round((max.X() - min.X()) * 10) / 10,
      d: Math.round((max.Y() - min.Y()) * 10) / 10,
      h: Math.round((max.Z() - min.Z()) * 10) / 10,
    };
  }

  /**
   * Walk a shape's top-level solid bodies and compute each one's bounding box
   * and center — the real sub-part sizes/layout of a reference model, used to
   * ground AI generation instead of a single overall bounding box guess.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  analyzeSolids(shape: any): Array<{
    size: { w: number; d: number; h: number };
    center: { x: number; y: number; z: number };
    volume: number;
  }> {
    const oc = this.oc as OcAny;
    const SOLID = (oc.TopAbs_ShapeEnum as Record<string, unknown>).TopAbs_SOLID;
    const SHAPE_ENUM = (oc.TopAbs_ShapeEnum as Record<string, unknown>).TopAbs_SHAPE;

    const results: Array<{
      size: { w: number; d: number; h: number };
      center: { x: number; y: number; z: number };
      volume: number;
    }> = [];

    const explorer = this.track(new oc.TopExp_Explorer_2(shape, SOLID, SHAPE_ENUM));
    for (; explorer.More(); explorer.Next()) {
      const solid = this.track(oc.TopoDS.Solid_1(explorer.Current()));
      const bbox = this.track(new oc.Bnd_Box_1());
      oc.BRepBndLib.Add(solid, bbox, false);
      if (bbox.IsVoid()) continue;

      const min = this.track(bbox.CornerMin());
      const max = this.track(bbox.CornerMax());
      const w = max.X() - min.X(), d = max.Y() - min.Y(), h = max.Z() - min.Z();
      if (w <= 0 || d <= 0 || h <= 0) continue;

      const round1 = (v: number) => Math.round(v * 10) / 10;
      results.push({
        size: { w: round1(w), d: round1(d), h: round1(h) },
        center: {
          x: round1((min.X() + max.X()) / 2),
          y: round1((min.Y() + max.Y()) / 2),
          z: round1((min.Z() + max.Z()) / 2),
        },
        volume: Math.round(w * d * h),
      });
    }
    return results;
  }

  /* ─────────────────────────── export methods ─────────────────────────────── */

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  toSTEP(shape: any): Buffer {
    const oc = this.oc as OcAny;
    const fileName = "shape.step";

    try {
      // Transfer requires 4 args: (shape, mode, asSmallAsPossible, progressRange)
      // mode 0 = STEPControl_AsIs (raw number — enum value varies by build)
      const progress = this.track(new oc.Message_ProgressRange_1());
      const writer = new oc.STEPControl_Writer_1();
      writer.Transfer(shape, 0, true, progress);
      writer.Write(fileName);
      const stepData: Uint8Array = oc.FS.readFile(fileName);
      oc.FS.unlink(fileName);
      return Buffer.from(stepData);
    } catch (err) {
      try { oc.FS.unlink(fileName); } catch { /* ignore */ }
      throw err;
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  toSTL(shape: any): Buffer {
    const oc = this.oc as OcAny;
    const fileName = "shape.stl";

    try {
      // Tessellate first
      this.track(new oc.BRepMesh_IncrementalMesh_2(shape, LIN_DEFLECTION, false, ANG_DEFLECTION, false));

      const writer = new oc.StlAPI_Writer();
      writer.Write(shape, fileName, this.track(new oc.Message_ProgressRange_1()));
      const stlData: Uint8Array = oc.FS.readFile(fileName);
      oc.FS.unlink(fileName);
      return Buffer.from(stlData);
    } catch (err) {
      try { oc.FS.unlink(fileName); } catch { /* ignore */ }
      throw err;
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  toBREP(shape: any): Buffer {
    const oc = this.oc as OcAny;
    const fileName = "shape.brp";

    try {
      // BRepTools.Write_3(shape, filename, progressRange) — Write_1/Write_2 are unbound
      const progress = this.track(new oc.Message_ProgressRange_1());
      oc.BRepTools.Write_3(shape, fileName, progress);
      const brepData: Uint8Array = oc.FS.readFile(fileName);
      oc.FS.unlink(fileName);
      return Buffer.from(brepData);
    } catch (err) {
      try { oc.FS.unlink(fileName); } catch { /* ignore */ }
      throw err;
    }
  }

  /* ────────────────────── sketch → planar OCCT face ──────────────────────── */

  private sketchNormal(plane: SketchPlane): [number, number, number] {
    if (plane === "xy") return [0, 0, 1];
    if (plane === "xz") return [0, 1, 0];
    return [1, 0, 0]; // yz
  }

  private sketchPt(x: number, y: number, plane: SketchPlane): [number, number, number] {
    if (plane === "xy") return [x, y, 0];
    if (plane === "xz") return [x, 0, y];
    return [0, x, y]; // yz
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private buildSketchWire(sketchDef: SketchDef): any {
    const oc = this.oc as OcAny;
    const { plane, segments } = sketchDef;

    if (segments.length === 0) throw new Error("sketch() has no segments.");

    const wireBuilder = this.track(new oc.BRepBuilderAPI_MakeWire_1());

    for (const seg of segments) {
      this.addSegmentToWire(wireBuilder, seg, plane);
    }

    if (!wireBuilder.IsDone()) {
      throw new Error("Wire construction failed — segments may not be connected.");
    }
    return this.track(wireBuilder.Wire());
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private buildSketchFace(sketchDef: SketchDef): any {
    const oc = this.oc as OcAny;
    const { plane } = sketchDef;

    const wire = this.buildSketchWire(sketchDef);

    const [nx, ny, nz] = this.sketchNormal(plane);
    const origin = this.track(new oc.gp_Pnt_3(0, 0, 0));
    const normalDir = this.track(new oc.gp_Dir_4(nx, ny, nz));
    const pln = this.track(new oc.gp_Pln_3(origin, normalDir));

    const faceMaker = this.track(new oc.BRepBuilderAPI_MakeFace_3(pln));
    faceMaker.Add(wire);
    if (!faceMaker.IsDone()) throw new Error("Face construction failed.");
    return this.track(faceMaker.Face());
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private addSegmentToWire(wireBuilder: any, seg: SketchSegment, plane: SketchPlane): void {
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
        // GC_MakeArcOfCircle.Value() returns Handle_Geom_TrimmedCurve.
        // Must upcast to Handle_Geom_Curve via Handle_Geom_Curve_2(x.get()) —
        // embind rejects the subclass handle directly.
        const trimmed = arcMaker.Value();
        const curve = this.track(new oc.Handle_Geom_Curve_2(trimmed.get()));
        const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_24(curve));
        wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        break;
      }

      case "spline": {
        const pts = seg.points;
        if (pts.length < 2) break;
        try {
          const n = pts.length;
          const arr = this.track(new oc.TColgp_Array1OfPnt_2(1, n));
          for (let i = 0; i < n; i++) {
            const [sx, sy] = pts[i]!;
            const [px, py, pz] = this.sketchPt(sx, sy, plane);
            const pt = this.track(new oc.gp_Pnt_3(px, py, pz));
            arr.SetValue(i + 1, pt);
          }
          const geomAbs = (oc.GeomAbs_Shape ?? {}) as OcAny;
          const continuity = geomAbs.GeomAbs_C2 ?? 3; // GeomAbs_C2 = 3
          const bsplineMaker = this.track(
            new oc.GeomAPI_PointsToBSpline_2(arr, 3, 8, continuity, 1e-3),
          );
          if (!bsplineMaker.IsDone()) break;
          // Upcast Handle_Geom_BSplineCurve → Handle_Geom_Curve
          const bspline = this.track(new oc.Handle_Geom_Curve_2(bsplineMaker.Curve().get()));
          const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_24(bspline));
          if (edgeMaker.IsDone()) wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        } catch { /* B-spline construction failed — skip segment */ }
        break;
      }

      case "ellipse": {
        const { cx, cy, rx, ry } = seg;
        const [ecx, ecy, ecz] = this.sketchPt(cx, cy, plane);
        const [nx, ny, nz] = this.sketchNormal(plane);
        const centre = this.track(new oc.gp_Pnt_3(ecx, ecy, ecz));
        const nDir   = this.track(new oc.gp_Dir_4(nx, ny, nz));
        let [xdx, xdy, xdz]: [number, number, number] = plane === "yz" ? [0, 1, 0] : [1, 0, 0];
        if (ry > rx) [xdx, xdy, xdz] = plane === "xy" ? [0, 1, 0] : [0, 0, 1];
        const xDir   = this.track(new oc.gp_Dir_4(xdx, xdy, xdz));
        const majorR = Math.max(rx, ry);
        const minorR = Math.min(rx, ry);
        try {
          const ax2   = this.track(new oc.gp_Ax2_2(centre, nDir, xDir));
          const elips = this.track(new oc.gp_Elips_2(ax2, majorR, minorR));
          for (const ctorName of ["BRepBuilderAPI_MakeEdge_10", "BRepBuilderAPI_MakeEdge_11"]) {
            if (typeof oc[ctorName] === "function") {
              try {
                const em = this.track(new oc[ctorName](elips));
                if (em.IsDone()) { wireBuilder.Add_1(this.track(em.Edge())); break; }
              } catch { /* try next overload */ }
            }
          }
        } catch { /* ellipse construction failed — skip */ }
        break;
      }

      case "polygon": {
        const { points } = seg;
        if (points.length < 3) break;
        for (let i = 0; i < points.length; i++) {
          const [ax2d, ay2d] = points[i]!;
          const [bx2d, by2d] = points[(i + 1) % points.length]!;
          const [ax, ay, az] = this.sketchPt(ax2d, ay2d, plane);
          const [bx, by, bz] = this.sketchPt(bx2d, by2d, plane);
          const pa = this.track(new oc.gp_Pnt_3(ax, ay, az));
          const pb = this.track(new oc.gp_Pnt_3(bx, by, bz));
          const edgeMaker = this.track(new oc.BRepBuilderAPI_MakeEdge_3(pa, pb));
          if (edgeMaker.IsDone()) wireBuilder.Add_1(this.track(edgeMaker.Edge()));
        }
        break;
      }
    }
  }

  /* ─────────────────────────── private helpers ────────────────────────────── */

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private translation(x: number, y: number, z: number): any {
    const oc = this.oc;
    const vec = this.track(new oc.gp_Vec_4(x, y, z));
    const trsf = this.track(new oc.gp_Trsf_1());
    trsf.SetTranslation_1(vec);
    return trsf;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private applyTrsf(shape: any, trsf: any): any {
    const oc = this.oc;
    const xf = this.track(new oc.BRepBuilderAPI_Transform_2(shape, trsf, true));
    return this.track(xf.Shape());
  }
}
