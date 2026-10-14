// usage: npx tsx reverse-cad/mcp-server/src/time-ops.mts <dsl-file> [slower-than-seconds]
// Where a script's build time goes: every kernel operation of the build, timed, slowest first - and the mesh.
// (build-cli says how long the whole build took; this says which union, cut or fillet it was.)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runScript } from "../../frontend/src/cad/executor";
import { build } from "../../frontend/src/cad/evaluate";
import { OcctOps } from "../../frontend/src/cad/kernel/occt/ops";
import type { CadNode } from "../../frontend/src/cad/dsl";

const [file, slowerThan] = process.argv.slice(2);
if (!file) { console.error("usage: tsx time-ops.mts <dsl-file> [slower-than-seconds]"); process.exit(2); }
const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const occtNode = require.resolve("opencascade.js/dist/node.js");
const init = (await import(pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<unknown>;
const oc = await init({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ops = new OcctOps(oc as any) as any;

const calls: Array<{ op: string; ms: number; n: number }> = [];
const proto = Object.getPrototypeOf(ops);
let depth = 0;
for (const name of Object.getOwnPropertyNames(proto)) {
  if (name === "constructor" || typeof proto[name] !== "function") continue;
  if (!["union", "subtract", "intersect", "fillet", "filletWithin", "chamfer", "chamferWithin", "breakEdges", "draft", "loft", "revolve", "extrude", "sweep", "shell", "toMesh", "refine", "sharpEdgeSummary", "box", "cylinder", "sphere", "translate", "rotate"].includes(name)) continue;
  const original = proto[name];
  ops[name] = function (...args: unknown[]) {
    const t0 = performance.now();
    depth++;
    try { return original.apply(this, args); }
    finally {
      depth--;
      calls.push({ op: `${"  ".repeat(depth)}${name}`, ms: performance.now() - t0, n: calls.length });
    }
  };
}
const { node } = runScript(fs.readFileSync(file, "utf8"));
if (!node) { console.error("the script produced no shape"); process.exit(1); }
const t0 = performance.now();
const shape = build(node as CadNode, ops);
const built = performance.now() - t0;
const res = ops.toMesh(shape);
const total = performance.now() - t0;
const limit = (Number(slowerThan) || 1) * 1000;
console.log(`build ${(built / 1000).toFixed(1)} s + mesh ${((total - built) / 1000).toFixed(1)} s = ${(total / 1000).toFixed(1)} s · ${res.triangleCount} triangles`);
const byOp = new Map<string, { ms: number; count: number }>();
for (const c of calls) {
  const k = c.op.trim();
  const had = byOp.get(k) ?? { ms: 0, count: 0 };
  byOp.set(k, { ms: had.ms + c.ms, count: had.count + 1 });
}
console.log("by operation (nested calls are counted in their parent too):");
for (const [k, v] of [...byOp.entries()].sort((a, b) => b[1].ms - a[1].ms)) console.log(`  ${k.padEnd(18)} ${(v.ms / 1000).toFixed(1).padStart(7)} s   x${v.count}`);
console.log(`single calls slower than ${limit / 1000} s, in the order they ran:`);
for (const c of calls.filter((x) => x.ms >= limit).sort((a, b) => a.n - b.n)) console.log(`  #${String(c.n).padStart(3)} ${c.op.padEnd(22)} ${(c.ms / 1000).toFixed(1).padStart(7)} s`);
