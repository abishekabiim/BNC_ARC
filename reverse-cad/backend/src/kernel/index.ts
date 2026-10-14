/**
 * Public API for the BNC ARC geometry kernel.
 *
 * compileAndRender(dslSource, format, paramValues) — one-shot: DSL → geometry → file buffer.
 */

import { compileDsl } from "../dsl/index";
import { loadOcctNode } from "./load-node";
import { OcctNodeOps } from "./occt-node-ops";
import { evalIR } from "./eval-ir";
import { shapeToSTEP } from "./exporters/step";
import { shapeToSTL } from "./exporters/stl";
import { shapeToFCStd } from "./exporters/fcstd";

export type OutputFormat = "step" | "stl" | "fcstd";

export { shapeToSTEP, shapeToSTL, shapeToFCStd };
export { OcctNodeOps } from "./occt-node-ops";
export { loadOcctNode } from "./load-node";
export { evalIR } from "./eval-ir";

/**
 * Compile a DSL source string to an OCCT geometry buffer in one call.
 *
 * @param dslSource   - Raw DSL source code
 * @param format      - Output format: "step" | "stl" | "fcstd" (default: "step")
 * @param paramValues - Optional runtime param value overrides
 * @returns A Node.js Buffer containing the serialized geometry
 */
export async function compileAndRender(
  dslSource: string,
  format: OutputFormat = "step",
  paramValues?: Readonly<Record<string, number>>,
): Promise<Buffer> {
  const result = compileDsl(dslSource);
  if (!result.ok) {
    const firstError = result.errors[0];
    throw new Error(
      `DSL compilation failed: ${firstError ? firstError.message : "unknown error"}`,
    );
  }

  const oc = await loadOcctNode();
  const ops = new OcctNodeOps(oc);

  try {
    const shape = evalIR(result.program, ops, paramValues);

    switch (format) {
      case "step":  return shapeToSTEP(ops, shape);
      case "stl":   return shapeToSTL(ops, shape);
      case "fcstd": return shapeToFCStd(ops, shape);
      default: {
        const exhaustive: never = format;
        throw new Error(`Unknown output format: ${exhaustive as string}`);
      }
    }
  } finally {
    ops.dispose();
  }
}
