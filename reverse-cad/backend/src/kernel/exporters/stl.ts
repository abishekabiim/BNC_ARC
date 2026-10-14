/**
 * STL binary exporter.
 * Tessellates the shape with BRepMesh_IncrementalMesh_2 then writes STL.
 */

import type { OcctNodeOps } from "../occt-node-ops";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function shapeToSTL(ops: OcctNodeOps, shape: any): Buffer {
  return ops.toSTL(shape);
}
