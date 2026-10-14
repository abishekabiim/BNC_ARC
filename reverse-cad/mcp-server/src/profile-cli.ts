/**
 * Axial profile of a revolved model, taken straight off the built mesh:
 *   npx tsx src/profile-cli.ts <dsl-file> <axis:x|y|z> <c1> <c2> [step]
 *
 * `--expect` and `--expect-holes` are blind to a profile: a revolved part can
 * measure the right overall size and hole count with the wrong silhouette
 * between the ends. Intersecting slabs would show it, but booleans fail on
 * exactly the complicated shapes worth checking. The mesh is already there, so
 * bin its vertices by axial position and report the max radius in each bin.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runScript } from "../../frontend/src/cad/executor";
import { build } from "../../frontend/src/cad/evaluate";
import { OcctOps } from "../../frontend/src/cad/kernel/occt/ops";
import type { CadNode } from "../../frontend/src/cad/dsl";

const [file, axis = "x", c1s = "0", c2s = "0", steps = "2"] = process.argv.slice(2);
if (!file) { console.error("usage: tsx profile-cli.ts <dsl> <x|y|z> <c1> <c2> [step]"); process.exit(2); }
const c1 = Number(c1s), c2 = Number(c2s), step = Number(steps);

const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const occtNode = require.resolve("opencascade.js/dist/node.js");
const occtDir = path.dirname(occtNode);
const initOpenCascade = (await import(pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<any>;
const oc = await initOpenCascade({ mainWasm: path.join(occtDir, "opencascade.full.wasm") });
const ops = new OcctOps(oc);
const kernel = ops as unknown as Parameters<typeof build>[1];

const { node } = runScript(fs.readFileSync(file, "utf8"));
if (!node) { console.error("DSL produced no final shape node"); process.exit(1); }
const res = ops.toMesh(build(node as CadNode, kernel) as any);
const pos = res.mesh.geometry.getAttribute("position").array as ArrayLike<number>;

// axial index, and the two cross-axis indices whose centre is (c1, c2)
const ai = axis === "x" ? 0 : axis === "y" ? 1 : 2;
const [bi, ci] = ai === 0 ? [1, 2] : ai === 1 ? [0, 2] : [0, 1];
const bins = new Map<number, { rMax: number; rMin: number }>();
for (let i = 0; i < pos.length; i += 3) {
  const t = pos[i + ai]!;
  const r = Math.hypot(pos[i + bi]! - c1, pos[i + ci]! - c2);
  const k = Math.round(t / step) * step;
  const e = bins.get(k);
  if (!e) bins.set(k, { rMax: r, rMin: r });
  else { if (r > e.rMax) e.rMax = r; if (r < e.rMin) e.rMin = r; }
}
console.log(`profile along ${axis}, axis at (${c1}, ${c2}), ${res.triangleCount} triangles`);
console.log(`${axis.padStart(8)}   rMax     rMin`);
for (const k of [...bins.keys()].sort((a, b) => a - b)) {
  const e = bins.get(k)!;
  console.log(`${k.toFixed(1).padStart(8)}  ${e.rMax.toFixed(2).padStart(7)}  ${e.rMin.toFixed(2).padStart(7)}`);
}
