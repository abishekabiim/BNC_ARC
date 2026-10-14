/**
 * Front silhouette of a model, taken off the built mesh:
 *   npx tsx src/silhouette-cli.ts <dsl-file> [step]
 *
 * Projects every mesh vertex onto the XZ plane and reports, per x bin, the
 * min and max z. That is the outline an orthographic front view draws, so it
 * can be compared directly against a drawing measured in pixels.
 *
 * CAVEAT: it sees VERTICES, not edges. A straight edge is meshed with vertices
 * only at its ends, so bins in between report whatever else happens to be
 * there and understate the outline. On the bearing bracket it read the lug as
 * +/-10.5 at x=60 — that was the bolt hole; the lug's tangent flanks reach
 * +/-27.2 there but carry no intermediate vertices. Trust it on curved
 * profiles (revolves, lofted arcs); for a profile made of straight runs,
 * compare against the DSL's own outline equations instead.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runScript } from "../../frontend/src/cad/executor";
import { build } from "../../frontend/src/cad/evaluate";
import { OcctOps } from "../../frontend/src/cad/kernel/occt/ops";
import type { CadNode } from "../../frontend/src/cad/dsl";

const [file, steps = "5"] = process.argv.slice(2);
if (!file) { console.error("usage: tsx silhouette-cli.ts <dsl> [step]"); process.exit(2); }
const step = Number(steps);
const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const occtNode = require.resolve("opencascade.js/dist/node.js");
const initOpenCascade = (await import(pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<any>;
const oc = await initOpenCascade({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
const ops = new OcctOps(oc);
const { node } = runScript(fs.readFileSync(file, "utf8"));
if (!node) { console.error("DSL produced no final shape node"); process.exit(1); }
const res = ops.toMesh(build(node as CadNode, ops as unknown as Parameters<typeof build>[1]) as any);
const pos = res.mesh.geometry.getAttribute("position").array as ArrayLike<number>;
const bins = new Map<number, { lo: number; hi: number }>();
for (let i = 0; i < pos.length; i += 3) {
  const k = Math.round(pos[i]! / step) * step;
  const z = pos[i + 2]!;
  const e = bins.get(k);
  if (!e) bins.set(k, { lo: z, hi: z });
  else { if (z < e.lo) e.lo = z; if (z > e.hi) e.hi = z; }
}
console.log(`front silhouette, ${res.triangleCount} triangles`);
console.log("       x      zMin     zMax");
for (const k of [...bins.keys()].sort((a, b) => a - b)) {
  const e = bins.get(k)!;
  console.log(`${k.toFixed(1).padStart(8)}  ${e.lo.toFixed(2).padStart(8)}  ${e.hi.toFixed(2).padStart(8)}`);
}
