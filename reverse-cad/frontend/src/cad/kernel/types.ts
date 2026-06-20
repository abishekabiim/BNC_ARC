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

  // booleans
  union(a: H, b: H): H;
  subtract(a: H, b: H): H;

  // transforms
  translate(solid: H, x: number, y: number, z: number): H;
  rotate(solid: H, axis: RotationAxis, deg: number): H;

  // render boundary
  toMesh(solid: H): MeshResult;

  // ForgeCAD operations (optional — only OCCT kernel implements these)
  fillet?(solid: H, radius: number): H;
  chamfer?(solid: H, distance: number): H;
  /** Fillet only the specific edges identified by TopoName refs. Falls back to
   *  all-edges fillet when all refs are stale. */
  filletEdges?(solid: H, refs: TopoName[], radius: number): H;
  /** Chamfer only the specific edges identified by TopoName refs. Falls back to
   *  all-edges chamfer when all refs are stale. */
  chamferEdges?(solid: H, refs: TopoName[], distance: number): H;
  extrude?(sketch: SketchDef, depth: number): H;
  revolve?(sketch: SketchDef, angle: number): H;
  loft?(sketches: SketchDef[]): H;
  sweep?(profile: SketchDef, path: SketchDef): H;
  linearPattern?(solid: H, count: number, dx: number, dy: number, dz: number): H;
  circularPattern?(solid: H, count: number, totalAngle: number): H;
  mirror?(solid: H, plane: "xy" | "xz" | "yz"): H;
}
