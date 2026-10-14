/**
 * Headless STEP export of a DSL file, using the same build() the app uses:
 *   npx tsx src/step-cli.ts <dsl-file> <out.step>
 * An assembly() result is written as one solid per body, named after the body.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runScript } from "../../frontend/src/cad/executor";
import { build, extractColoredParts } from "../../frontend/src/cad/evaluate";
import { OcctOps } from "../../frontend/src/cad/kernel/occt/ops";
import type { CadNode } from "../../frontend/src/cad/dsl";
import type { CadKernel } from "../../frontend/src/cad/kernel/types";

/** The kernel's shape handle, so build() hands back something toStep() accepts. */
type Shape = Parameters<OcctOps["toStep"]>[0];

const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const [file, out] = process.argv.slice(2);
if (!file || !out) {
  console.error("usage: tsx step-cli.ts <dsl-file> <out.step>");
  process.exit(2);
}

const occtNode = require.resolve("opencascade.js/dist/node.js");
const initOpenCascade = (await import(pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<any>;
const oc = await initOpenCascade({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
const ops = new OcctOps(oc);
const kernel = ops as unknown as CadKernel<Shape>;

const { node, multiBody } = runScript(fs.readFileSync(file, "utf8"));
let bytes: Uint8Array;
if (multiBody && multiBody.bodies.length > 0) {
  const shapes = multiBody.bodies.map((b) => build(b.node, kernel));
  bytes = ops.toStepMultiBody(shapes, multiBody.bodies.map((b) => b.name));
  console.log(`bodies: ${multiBody.bodies.map((b) => b.name).join(", ")}`);
} else {
  if (!node) { console.error("DSL produced no shape"); process.exit(1); }
  const parts = extractColoredParts(node as CadNode);
  if (parts && parts.length > 1) {
    bytes = ops.toStepMultiBody(parts.map((p) => build(p.node, kernel)), parts.map((p, i) => p.label ?? `Part${i + 1}`));
  } else {
    bytes = ops.toStep(build(node as CadNode, kernel));
  }
}
fs.writeFileSync(out, bytes);
console.log(`wrote ${out} (${bytes.length} bytes)`);
