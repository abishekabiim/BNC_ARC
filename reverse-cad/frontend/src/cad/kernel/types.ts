import type * as THREE from "three";
import type { SketchDef } from "../dsl";
import type { TopologyMap, TopoName } from "../topology/types";

/**
 * CAD kernel abstraction.
 *
 * The IR evaluator talks ONLY to this interface — it never imports a geometry
 * engine directly. Each kernel defines its own opaque solid handle `H`.
 *
 * Optional methods (fillet, chamfer, extrude, revolve) are only implemented by
 * kernels that support them (currently only the OpenCascade kernel). The
 * evaluator will throw a descriptive error if a node type requires an
 * unimplemented method.
 */

export type RotationAxis = "x" | "y" | "z";

export interface MeshResult {
  mesh:          THREE.Mesh;
  colorGroup?:   THREE.Group;
  triangleCount: number;
  topologyMap:   TopologyMap;
}

/**
 * Result of building a multi-body model (assembly() / body() DSL calls).
 * Each entry in `bodies` is independently rendered with its own material.
 * `merged` is the union of all bodies and is used for raycasting and topology
 * picking — the calling code keeps it invisible (opacity 0).
 */
export interface MultiBodyMeshResult {
  bodies: Array<{
    name:    string;
    color?:  string;
    mesh:    MeshResult;
  }>;
  /** Union mesh — invisible, used only for hit-testing. */
  merged: MeshResult;
  totalTriangleCount: number;
}

export interface CadKernel<H = unknown> {
  readonly name: string;

  /**
   * One-time async setup (e.g. compiling the OCCT WASM module). Must be awaited
   * before any geometry call.
   */
  init(): Promise<void>;

  // primitives
  box(width: number, depth: number, height: number): H;
  cylinder(height: number, rBottom: number, rTop: number): H;
  sphere(radius: number): H;
  /** True helical tube: one swept surface, no chorded joints. */
  helix?(coilDia: number, pitch: number, turns: number, wireDia: number): H;

  // booleans
  union(a: H, b: H): H;
  subtract(a: H, b: H): H;

  // transforms
  translate(solid: H, x: number, y: number, z: number): H;
  rotate(solid: H, axis: RotationAxis, deg: number): H;
  /** Uniform scale about the origin. Optional — only kernels that support it. */
  scale?(solid: H, factor: number): H;
  /** A piece kept exactly from an imported file, by its key (cad/imported-solids.ts). Only a B-Rep kernel has it. */
  importedSolid?(key: string): H;

  // render boundary
  toMesh(solid: H): MeshResult;
  /**
   * Free accumulated kernel objects. Optional -- a kernel that owns no native
   * memory can omit it. evaluate() calls this at the HEAD of a build, so any
   * kernel that DOES own native memory must implement it, or nothing is ever
   * freed and the build cache is never invalidated.
   */
  purge?(): void;

  // BNC ARC operations (optional — only OCCT kernel implements these)
  fillet?(solid: H, radius: number): H;
  chamfer?(solid: H, distance: number): H;
  /** Fillet only the specific edges identified by TopoName refs. Falls back to
   *  all-edges fillet when all refs are stale. */
  filletEdges?(solid: H, refs: TopoName[], radius: number): H;
  /** Chamfer only the specific edges identified by TopoName refs. Falls back to
   *  all-edges chamfer when all refs are stale. */
  chamferEdges?(solid: H, refs: TopoName[], distance: number): H;
  /**
   * Round only the sharp edges whose middle lies inside `within` (a region: any solid). `also`:
   * further regions with their own radii, in the same operation (the last region an edge is in decides).
   */
  filletWithin?(solid: H, within: H, radius: number, also?: Array<{ radius: number; within: H }>): H;
  /** Bevel only the sharp edges whose middle lies inside `within`. */
  chamferWithin?(solid: H, within: H, distance: number): H;
  /** No sharp edges: every sharp edge rounded at the minimum radius — less where it does not fit, none where a third does not. */
  breakEdges?(solid: H, radius: number): H;
  extrude?(sketch: SketchDef, depth: number): H;
  revolve?(sketch: SketchDef, angle: number, axis: "x" | "y" | "z"): H;
  loft?(sketches: SketchDef[], guides?: SketchDef[]): H;
  sweep?(profile: SketchDef, path: SketchDef): H;
  shell?(solid: H, thickness: number): H;
  intersect?(a: H, b: H): H;
  draft?(solid: H, angle: number, direction: "x" | "y" | "z", neutral?: number): H;
  offset?(solid: H, distance: number): H;
  /**
   * offset(part, distance, where, at[, carry]) - a direct edit of the solid as it stands: the flat
   * faces at `at` along an axis moved by `distance`; with `carry`, the part cut there and one side
   * moved (stretched or shortened); where "r", every full round face of radius `at` resized.
   */
  offsetAt?(solid: H, distance: number, where: "x" | "y" | "z" | "r", at: number, carry?: "above" | "below"): H;
  rib?(sketch: SketchDef, thickness: number, height: number, draftAngle?: number): H;
  thread?(majorDiameter: number, pitch: number, length: number, threadType: "external" | "internal", leadChamfer?: boolean, runout?: boolean): H;
  surfaceLoft?(sketches: SketchDef[]): H;
  boundarySurface?(boundaries: SketchDef[], continuity?: "G0" | "G1"): H;
  linearPattern?(solid: H, count: number, dx: number, dy: number, dz: number): H;
  circularPattern?(solid: H, count: number, totalAngle: number): H;
  mirror?(solid: H, plane: "xy" | "xz" | "yz"): H;
}
