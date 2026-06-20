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

/**
 * OpenCascade (OCCT) kernel. Handle type = TopoDS_Shape.
 *
 * Geometry is built with the real OCCT B-Rep API and tessellated to a Three.js
 * mesh in `toMesh`. `init()` compiles the WASM once; all geometry calls are
 * synchronous afterwards.
 *
 * ForgeCAD operations (fillet, chamfer, extrude, revolve) delegate to the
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

  toMesh(solid: TopoDS_Shape): MeshResult {
    return this.k.toMesh(solid);
    // Disposal is handled by the caller via purge() to allow multi-pass builds
    // without paying the cost of rebuilding primitives from scratch each pass.
  }

  /** Free all accumulated OCCT geometry objects. Call once after all toMesh() calls. */
  purge(): void {
    this.k.dispose();
  }

  /* ─── ForgeCAD operations ─────────────────────────────────────────────────── */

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

  extrude(sketch: SketchDef, depth: number): TopoDS_Shape {
    return this.k.extrude(sketch, depth);
  }

  revolve(sketch: SketchDef, angle: number): TopoDS_Shape {
    return this.k.revolve(sketch, angle);
  }

  loft(sketches: SketchDef[]): TopoDS_Shape {
    return this.k.loft(sketches);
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
      union:          (a, b)       => exportOps.union(a, b),
      subtract:       (a, b)       => exportOps.subtract(a, b),
      translate:      (s, x, y, z) => exportOps.translate(s, x, y, z),
      rotate:         (s, ax, deg) => exportOps.rotate(s, ax, deg),
      toMesh:         (s)          => exportOps.toMesh(s),
      fillet:         (s, r)       => exportOps.fillet(s, r),
      chamfer:        (s, d)       => exportOps.chamfer(s, d),
      filletEdges:    (s, refs, r) => exportOps.filletEdges(s, refs, r),
      chamferEdges:   (s, refs, d) => exportOps.chamferEdges(s, refs, d),
      extrude:        (sk, dep)    => exportOps.extrude(sk, dep),
      revolve:        (sk, ang)    => exportOps.revolve(sk, ang),
      loft:           (sks)        => exportOps.loft(sks),
      sweep:          (p, pa)      => exportOps.sweep(p, pa),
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
}
