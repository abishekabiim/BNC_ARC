/**
 * STEP AP203 exporter.
 * Writes shape to the OCCT virtual FS and reads back the bytes.
 */

import type { OcctNodeOps } from "../occt-node-ops";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function shapeToSTEP(ops: OcctNodeOps, shape: any): Buffer {
  return ops.toSTEP(shape);
}
