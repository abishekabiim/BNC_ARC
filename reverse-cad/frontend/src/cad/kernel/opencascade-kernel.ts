import type { TopoDS_Shape } from "opencascade.js";
import type { CadKernel, MeshResult, MultiBodyMeshResult, RotationAxis } from "./types";
import type { SketchDef } from "../dsl";
import type { TopoName } from "../topology/types";
import { OcctOps } from "./occt/ops";
import { loadOcctBrowser } from "./occt/load-browser";
import type { CadNode } from "../dsl";
import { build, buildMultiBody, extractColoredParts } from "../evaluate";
import type { MultiBodyResult } from "../executor";
import { reconstruct, type ReconstructResult } from "../../reconstruct";
import { readStepBytes } from "../../reconstruct/step-reader";

/**
 * OpenCascade (OCCT) kernel. Handle type = TopoDS_Shape.
 *
 * Geometry is built with the real OCCT B-Rep API and tessellated to a Three.js
 * mesh in `toMesh`. `init()` compiles the WASM once; all geometry calls are
 * synchronous afterwards.
 *
 * BNC ARC operations (fillet, chamfer, extrude, revolve) delegate to the
 * OcctOps implementation which uses the real OCCT APIs.
 */
export class OpenCascadeKernel implements CadKernel<TopoDS_Shape> {
  readonly name = "opencascade";
  private ops: OcctOps | null = null;

  async init(): Promise<void> {
    if (this.ops) return;
    const oc = await loadOcctBrowser();
    this.ops = new OcctOps(oc);
  }

  private get k(): OcctOps {
    if (!this.ops) throw new Error("OpenCascadeKernel.init() must be awaited before use.");
    return this.ops;
  }

  /* ─── CadKernel interface ────────────────────────────────────────────────── */

  box(width: number, depth: number, height: number): TopoDS_Shape {
    return this.k.box(width, depth, height);
  }
  cylinder(height: number, rBottom: number, rTop: number): TopoDS_Shape {
    return this.k.cylinder(height, rBottom, rTop);
  }
  sphere(radius: number): TopoDS_Shape {
    return this.k.sphere(radius);
  }

  helix(coilDia: number, pitch: number, turns: number, wireDia: number): TopoDS_Shape {
    return this.k.helix(coilDia, pitch, turns, wireDia);
  }
  union(a: TopoDS_Shape, b: TopoDS_Shape): TopoDS_Shape {
    return this.k.union(a, b);
  }
  subtract(a: TopoDS_Shape, b: TopoDS_Shape): TopoDS_Shape {
    return this.k.subtract(a, b);
  }
  translate(solid: TopoDS_Shape, x: number, y: number, z: number): TopoDS_Shape {
    return this.k.translate(solid, x, y, z);
  }
  rotate(solid: TopoDS_Shape, axis: RotationAxis, deg: number): TopoDS_Shape {
    return this.k.rotate(solid, axis, deg);
  }
  scale(solid: TopoDS_Shape, factor: number): TopoDS_Shape {
    return this.k.scale(solid, factor);
  }
  importedSolid(key: string): TopoDS_Shape {
    return this.k.importedSolid(key);
  }

  toMesh(solid: TopoDS_Shape): MeshResult {
    return this.k.toMesh(solid);
    // Disposal is handled by the caller via purge() to allow multi-pass builds
    // without paying the cost of rebuilding primitives from scratch each pass.
  }

  /** Free all accumulated OCCT geometry objects. Call once after all toMesh() calls. */
  purge(): void {
    this.k.dispose();
  }

  /* ─── BNC ARC operations ─────────────────────────────────────────────────── */

  fillet(solid: TopoDS_Shape, radius: number): TopoDS_Shape {
    return this.k.fillet(solid, radius);
  }

  chamfer(solid: TopoDS_Shape, distance: number): TopoDS_Shape {
    return this.k.chamfer(solid, distance);
  }

  filletEdges(solid: TopoDS_Shape, refs: TopoName[], radius: number): TopoDS_Shape {
    return this.k.filletEdges(solid, refs, radius);
  }

  chamferEdges(solid: TopoDS_Shape, refs: TopoName[], distance: number): TopoDS_Shape {
    return this.k.chamferEdges(solid, refs, distance);
  }

  filletWithin(solid: TopoDS_Shape, within: TopoDS_Shape, radius: number, also?: Array<{ radius: number; within: TopoDS_Shape }>): TopoDS_Shape {
    return this.k.filletWithin(solid, within, radius, also);
  }

  chamferWithin(solid: TopoDS_Shape, within: TopoDS_Shape, distance: number): TopoDS_Shape {
    return this.k.chamferWithin(solid, within, distance);
  }

  breakEdges(solid: TopoDS_Shape, radius: number): TopoDS_Shape {
    return this.k.breakEdges(solid, radius);
  }

  extrude(sketch: SketchDef, depth: number): TopoDS_Shape {
    return this.k.extrude(sketch, depth);
  }

  revolve(sketch: SketchDef, angle: number, axis: "x" | "y" | "z"): TopoDS_Shape {
    return this.k.revolve(sketch, angle, axis);
  }

  loft(sketches: SketchDef[], guides?: SketchDef[]): TopoDS_Shape {
    return this.k.loft(sketches, guides);
  }

  shell(solid: TopoDS_Shape, thickness: number): TopoDS_Shape {
    return this.k.shell(solid, thickness);
  }

  intersect(a: TopoDS_Shape, b: TopoDS_Shape): TopoDS_Shape {
    return this.k.intersect(a, b);
  }

  draft(solid: TopoDS_Shape, angle: number, direction: "x" | "y" | "z", neutral?: number): TopoDS_Shape {
    return this.k.draft(solid, angle, direction, neutral);
  }

  offset(solid: TopoDS_Shape, distance: number): TopoDS_Shape {
    return this.k.offset(solid, distance);
  }

  offsetAt(solid: TopoDS_Shape, distance: number, where: "x" | "y" | "z" | "r", at: number, carry?: "above" | "below"): TopoDS_Shape {
    return this.k.offsetAt(solid, distance, where, at, carry);
  }

  rib(sketch: SketchDef, thickness: number, height: number, draftAngle?: number): TopoDS_Shape {
    return this.k.rib(sketch, thickness, height, draftAngle);
  }

  thread(majorDiameter: number, pitch: number, length: number, threadType: "external" | "internal", leadChamfer?: boolean, runout?: boolean): TopoDS_Shape {
    return this.k.thread(majorDiameter, pitch, length, threadType, leadChamfer, runout);
  }

  surfaceLoft(sketches: SketchDef[]): TopoDS_Shape {
    return this.k.surfaceLoft(sketches);
  }

  boundarySurface(boundaries: SketchDef[], continuity?: "G0" | "G1"): TopoDS_Shape {
    return this.k.boundarySurface(boundaries, continuity);
  }

  sweep(profile: SketchDef, path: SketchDef): TopoDS_Shape {
    return this.k.sweep(profile, path);
  }

  linearPattern(solid: TopoDS_Shape, count: number, dx: number, dy: number, dz: number): TopoDS_Shape {
    return this.k.linearPattern(solid, count, dx, dy, dz);
  }

  circularPattern(solid: TopoDS_Shape, count: number, totalAngle: number): TopoDS_Shape {
    return this.k.circularPattern(solid, count, totalAngle);
  }

  mirror(solid: TopoDS_Shape, plane: "xy" | "xz" | "yz"): TopoDS_Shape {
    return this.k.mirror(solid, plane);
  }

  /* ─── Multi-body ─────────────────────────────────────────────────────────── */

  /**
   * Build and tessellate a multi-body result from runScript().
   * Called by the app when RunResult.multiBody is non-null.
   */
  evaluateMultiBody(multiBody: MultiBodyResult): MultiBodyMeshResult {
    return buildMultiBody(multiBody, this);
  }

  /**
   * Export a multi-body result as a multi-product STEP file.
   * Each body becomes a separate STEP product (AP214).
   */
  exportStepMultiBody(multiBody: MultiBodyResult): Uint8Array {
    if (!this.ops) throw new Error("OpenCascadeKernel.init() must be awaited before use.");
    const exportOps  = new OcctOps(this.ops.oc);
    const tempKernel = this.makeTempKernel(exportOps);
    try {
      const shapes = multiBody.bodies.map(({ node }) => build(node, tempKernel));
      const labels = multiBody.bodies.map((b) => b.name);
      return exportOps.toStepMultiBody(shapes, labels);
    } finally {
      exportOps.dispose();
    }
  }

  /* ─── CAD export ─────────────────────────────────────────────────────────── */

  private buildForExport(node: CadNode): { ops: OcctOps; solid: TopoDS_Shape } {
    if (!this.ops) throw new Error("OpenCascadeKernel.init() must be awaited before use.");
    const exportOps = new OcctOps(this.ops.oc);
    return { ops: exportOps, solid: build(node, this.makeTempKernel(exportOps)) };
  }

  exportStep(node: CadNode): Uint8Array {
    if (!this.ops) throw new Error("OpenCascadeKernel.init() must be awaited before use.");

    // Multi-body export: each colored part becomes a separate editable body.
    const coloredParts = extractColoredParts(node);
    if (coloredParts && coloredParts.length > 1) {
      const exportOps = new OcctOps(this.ops.oc);
      const tempKernel = this.makeTempKernel(exportOps);
      try {
        const shapes = coloredParts.map(({ node: pn }) => build(pn, tempKernel));
        const labels = coloredParts.map((p, i) => p.label ?? `Part${i + 1}`);
        return exportOps.toStepMultiBody(shapes, labels);
      } finally {
        exportOps.dispose();
      }
    }

    // Single-body export (no colored parts or only one).
    const { ops, solid } = this.buildForExport(node);
    try { return ops.toStep(solid); } finally { ops.dispose(); }
  }

  /** Shared helper — creates a temp kernel wired to exportOps. */
  private makeTempKernel(exportOps: OcctOps): CadKernel<TopoDS_Shape> {
    return {
      name: "opencascade-export",
      init: async () => {},
      box:            (w, d, h)    => exportOps.box(w, d, h),
      cylinder:       (h, rb, rt)  => exportOps.cylinder(h, rb, rt),
      sphere:         (r)          => exportOps.sphere(r),
      helix:          (c, p, t, w) => exportOps.helix(c, p, t, w),
      union:          (a, b)       => exportOps.union(a, b),
      subtract:       (a, b)       => exportOps.subtract(a, b),
      translate:      (s, x, y, z) => exportOps.translate(s, x, y, z),
      scale:          (s, factor)  => exportOps.scale(s, factor),
      importedSolid:  (key)        => exportOps.importedSolid(key),
      rotate:         (s, ax, deg) => exportOps.rotate(s, ax, deg),
      toMesh:         (s)          => exportOps.toMesh(s),
      fillet:         (s, r)       => exportOps.fillet(s, r),
      chamfer:        (s, d)       => exportOps.chamfer(s, d),
      filletEdges:    (s, refs, r) => exportOps.filletEdges(s, refs, r),
      chamferEdges:   (s, refs, d) => exportOps.chamferEdges(s, refs, d),
      filletWithin:   (s, w, r, a) => exportOps.filletWithin(s, w, r, a),
      chamferWithin:  (s, w, d)    => exportOps.chamferWithin(s, w, d),
      breakEdges:     (s, r)       => exportOps.breakEdges(s, r),
      extrude:        (sk, dep)       => exportOps.extrude(sk, dep),
      revolve:        (sk, ang, ax)  => exportOps.revolve(sk, ang, ax),
      loft:           (sks, gs)      => exportOps.loft(sks, gs),
      sweep:          (p, pa)        => exportOps.sweep(p, pa),
      shell:          (s, t)         => exportOps.shell(s, t),
      intersect:      (a, b)         => exportOps.intersect(a, b),
      draft:          (s, a, d, n)   => exportOps.draft(s, a, d, n),
      offset:         (s, dist)      => exportOps.offset(s, dist),
      offsetAt:       (s, dist, w, at, c) => exportOps.offsetAt(s, dist, w, at, c),
      rib:            (sk, t, h, da) => exportOps.rib(sk, t, h, da),
      thread:         (md, p, l, tt, lc, ro) => exportOps.thread(md, p, l, tt, lc, ro),
      surfaceLoft:    (sks)                  => exportOps.surfaceLoft(sks),
      boundarySurface:(bs, cont)             => exportOps.boundarySurface(bs, cont),
      linearPattern:  (s, n, dx, dy, dz) => exportOps.linearPattern(s, n, dx, dy, dz),
      circularPattern:(s, n, a)    => exportOps.circularPattern(s, n, a),
      mirror:         (s, pl)      => exportOps.mirror(s, pl),
    };
  }

  /**
   * Project the model to 2D vector drawing views (FRONT/TOP/RIGHT/ISO) via OCCT
   * hidden-line removal. Returns per-view visible/hidden polylines in mm, or an
   * empty array if HLR is unavailable so the caller can fall back to raster.
   */
  exportDrawingViews(node: CadNode): Array<{ name: string; visible: number[][][]; hidden: number[][][] }> {
    if (!this.ops) throw new Error("OpenCascadeKernel.init() must be awaited before use.");
    const { ops, solid } = this.buildForExport(node);
    try { return ops.projectDrawingViews(solid); } finally { ops.dispose(); }
  }

  exportStl(node: CadNode): Uint8Array {
    const { ops, solid } = this.buildForExport(node);
    try { return ops.toStl(solid); } finally { ops.dispose(); }
  }

  exportBrep(node: CadNode): Uint8Array {
    const { ops, solid } = this.buildForExport(node);
    try { return ops.toBrep(solid); } finally { ops.dispose(); }
  }

  exportIges(node: CadNode): Uint8Array {
    const { ops, solid } = this.buildForExport(node);
    try { return ops.toIges(solid); } finally { ops.dispose(); }
  }

  exportFcstd(node: CadNode): Uint8Array {
    const { ops, solid } = this.buildForExport(node);
    try { return ops.toFcstd(solid); } finally { ops.dispose(); }
  }

  parseStlInfo(stlBytes: Uint8Array): { triangleCount: number } {
    if (stlBytes.byteLength < 84) return { triangleCount: 0 };
    const head = String.fromCharCode(...stlBytes.slice(0, 80).filter((b) => b < 128));
    if (/^\s*solid\s/i.test(head) && stlBytes.byteLength < 1_000_000) {
      const text = new TextDecoder().decode(stlBytes);
      return { triangleCount: (text.match(/\bfacet\b/gi) ?? []).length };
    }
    const view = new DataView(stlBytes.buffer, stlBytes.byteOffset, stlBytes.byteLength);
    return { triangleCount: view.getUint32(80, true) };
  }

  convertStlToStep(stlBytes: Uint8Array): Uint8Array {
    if (!this.ops) throw new Error("OpenCascadeKernel.init() must be awaited before use.");
    const converterOps = new OcctOps(this.ops.oc);
    try { return converterOps.fromStlToStep(stlBytes); }
    finally { converterOps.dispose(); }
  }

  /* ─── STEP import + reconstruction ───────────────────────────────────────── */

  reconstructStep(bytes: Uint8Array): ReconstructResult {
    if (!this.ops) throw new Error("OpenCascadeKernel.init() must be awaited before use.");
    return reconstruct(bytes, this.ops.oc);
  }

  /**
   * Import a STEP file and tessellate the ACTUAL B-Rep solid into a Three.js
   * mesh — faithful display (shells, pockets, fillets and all), unlike
   * reconstructStep() which reverse-engineers an approximate box/cylinder DSL.
   * Returns a full MeshResult so face/edge/vertex picking works on the import.
   */
  importStepMesh(bytes: Uint8Array): MeshResult {
    if (!this.ops) throw new Error("OpenCascadeKernel.init() must be awaited before use.");
    const shape = readStepBytes(this.ops.oc, bytes);
    try {
      return this.ops.toMesh(shape);
    } finally {
      shape.delete();
    }
  }

  /**
   * Cut a cylindrical hole into an imported STEP shape and return both the
   * re-serialized STEP bytes and a re-tessellated mesh — the Edit tab's Add
   * Hole tool for CadQuery/STEP-imported models, which have no parametric
   * CadNode tree to regenerate through (see modelEdits.ts's holeNode() for
   * the DSL-tree equivalent). The cylinder is centered on the clicked point
   * and extends symmetrically along the snapped axis, matching holeNode()'s
   * approach of not needing to resolve which way the face normal pointed.
   *
   * Uses a scoped temp OcctOps instance (the same pattern exportStep() uses)
   * so the cylinder/boolean working shapes are cleaned up via dispose()
   * without touching the main kernel instance's shape lifetime.
   */
  addHoleToStep(
    bytes: Uint8Array,
    point: [number, number, number],
    axis: "x" | "y" | "z",
    diameter: number,
    depth: number,
  ): { stepBytes: Uint8Array; meshResult: MeshResult } {
    if (!this.ops) throw new Error("OpenCascadeKernel.init() must be awaited before use.");
    const tempOps = new OcctOps(this.ops.oc);
    const shape = readStepBytes(tempOps.oc, bytes);
    try {
      const r = diameter / 2;
      const len = depth * 2;
      let tool = tempOps.cylinder(len, r, r);
      tool = tempOps.translate(tool, 0, 0, -len / 2);
      if (axis === "x") tool = tempOps.rotate(tool, "y", 90);
      else if (axis === "y") tool = tempOps.rotate(tool, "x", -90);
      tool = tempOps.translate(tool, point[0], point[1], point[2]);
      const result = tempOps.subtract(shape, tool);
      const stepBytes = tempOps.toStep(result);
      // Tessellate on the main ops instance — the returned MeshResult must
      // outlive tempOps.dispose() below.
      const meshResult = this.ops.toMesh(result);
      return { stepBytes, meshResult };
    } finally {
      shape.delete();
      tempOps.dispose();
    }
  }

  /**
   * Import a STEP file and split it into one mesh per top-level solid, for
   * "Separate into parts" in the Edit tab — turns a plain (non-PARTS-dict)
   * CadQuery/STEP result that happens to contain several physically disjoint
   * solids into independently selectable/movable/rotatable parts, the same
   * as a PARTS-dict multi-part result already gets. Returns null when the
   * shape has fewer than 2 solids (nothing to separate).
   */
  importStepMeshParts(bytes: Uint8Array): MeshResult[] | null {
    if (!this.ops) throw new Error("OpenCascadeKernel.init() must be awaited before use.");
    const oc = this.ops.oc;
    const shape = readStepBytes(oc, bytes);
    try {
      const solids: TopoDS_Shape[] = [];
      const explorer = new oc.TopExp_Explorer_2(
        shape,
        oc.TopAbs_ShapeEnum.TopAbs_SOLID as never,
        oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never,
      );
      try {
        for (; explorer.More(); explorer.Next()) {
          solids.push(oc.TopoDS.Solid_1(explorer.Current()));
        }
      } finally {
        explorer.delete();
      }
      if (solids.length < 2) return null;
      return solids.map((solid) => {
        try {
          return this.ops!.toMesh(solid);
        } finally {
          solid.delete();
        }
      });
    } finally {
      shape.delete();
    }
  }
}
