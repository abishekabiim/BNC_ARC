/**
 * Dump a model's built mesh as a Wavefront OBJ:
 *   npx tsx src/render-cli.ts <dsl-file> <out.obj>
 *
 * Exists because nothing else in this repo lets you LOOK at what the DSL
 * built. --expect, --expect-holes, --faces and --volume all measure the model
 * without seeing it, and every shape defect this project has shipped got past
 * them: a chorded bend, a flattened ribbon, a lug that measured right and was
 * the wrong outline. An OBJ can be rendered offline and compared against the
 * drawing's own isometric, which is the comparison the numbers cannot make.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runScript } from "../../frontend/src/cad/executor";
import { build } from "../../frontend/src/cad/evaluate";
import { OcctOps } from "../../frontend/src/cad/kernel/occt/ops";
import type { CadNode } from "../../frontend/src/cad/dsl";

const [file, out] = process.argv.slice(2);
if (!file || !out) {
  console.error("usage: tsx render-cli.ts <dsl-file> <out.obj>");
  process.exit(2);
}
const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const occtNode = require.resolve("opencascade.js/dist/node.js");
const initOpenCascade = (await import(pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<any>;
const oc = await initOpenCascade({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
const ops = new OcctOps(oc);
const { node } = runScript(fs.readFileSync(file, "utf8"));
if (!node) { console.error("DSL produced no final shape node"); process.exit(1); }
const res = ops.toMesh(build(node as CadNode, ops as unknown as Parameters<typeof build>[1]) as any);
const geom = res.mesh.geometry;
const pos = geom.getAttribute("position").array as ArrayLike<number>;
const idx = geom.index ? (geom.index.array as ArrayLike<number>) : null;

const lines: string[] = [`# ${path.basename(file)} — ${res.triangleCount} triangles`];
for (let i = 0; i < pos.length; i += 3) {
  lines.push(`v ${pos[i]!.toFixed(4)} ${pos[i + 1]!.toFixed(4)} ${pos[i + 2]!.toFixed(4)}`);
}
// OBJ indices are 1-based. A non-indexed geometry stores each triangle as three
// consecutive vertices, so the face list is just the running count.
const n = idx ? idx.length : pos.length / 3;
for (let i = 0; i < n; i += 3) {
  const a = (idx ? idx[i]! : i) + 1;
  const b = (idx ? idx[i + 1]! : i + 1) + 1;
  const c = (idx ? idx[i + 2]! : i + 2) + 1;
  lines.push(`f ${a} ${b} ${c}`);
}
fs.writeFileSync(out, lines.join("\n") + "\n");
console.log(`wrote ${out}: ${pos.length / 3} vertices, ${res.triangleCount} triangles`);
