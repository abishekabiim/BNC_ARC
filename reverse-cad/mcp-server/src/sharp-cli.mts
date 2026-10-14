// usage: npx tsx reverse-cad/mcp-server/src/sharp-cli.mts <dsl-file> [x0,x1,y0,y1,z0,z1 ...]
// WHERE the edges of a built script are still sharp. build-cli --measure says how many; this says where, so
// that "the only sharp edges left are on the 0.2 deep grooves" is something checked and not something hoped:
// it prints the sharp edges' middles by height band, and - given boxes (x0,x1,y0,y1,z0,z1) - how many lie in
// each box and the middles of those that lie in none.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runScript } from "../../frontend/src/cad/executor";
import { build } from "../../frontend/src/cad/evaluate";
import { OcctOps } from "../../frontend/src/cad/kernel/occt/ops";
import type { CadNode } from "../../frontend/src/cad/dsl";

const [file, ...boxArgs] = process.argv.slice(2);
if (!file) { console.error("usage: tsx sharp-cli.mts <dsl-file> [x0,x1,y0,y1,z0,z1 ...]"); process.exit(2); }
const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const occtNode = require.resolve("opencascade.js/dist/node.js");
const init = (await import(pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<unknown>;
const oc = await init({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ops = new OcctOps(oc as any);
const { node } = runScript(fs.readFileSync(file, "utf8"));
if (!node) { console.error("the script produced no shape"); process.exit(1); }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const shape = build(node as CadNode, ops as any) as any;
const s = ops.sharpEdgeSummary(shape, 1_000_000);
console.log(`sharp edges: ${s.count} of ${s.total}`);
const bands = new Map<number, number>();
for (const p of s.at) bands.set(Math.floor(p[2]), (bands.get(Math.floor(p[2])) ?? 0) + 1);
console.log("by height (z of the edge's middle, 1 mm bands): " + [...bands.entries()].sort((a, b) => a[0] - b[0]).map(([z, n]) => `z ${z}..${z + 1}: ${n}`).join(" · "));
const boxes = boxArgs.map((b) => b.split(",").map(Number)).filter((b) => b.length === 6 && b.every(Number.isFinite));
if (boxes.length) {
  const inBox = (p: number[], b: number[]) => p[0]! >= b[0]! && p[0]! <= b[1]! && p[1]! >= b[2]! && p[1]! <= b[3]! && p[2]! >= b[4]! && p[2]! <= b[5]!;
  const counts = boxes.map(() => 0);
  const outside: number[][] = [];
  for (const p of s.at) {
    const i = boxes.findIndex((b) => inBox(p, b));
    if (i >= 0) counts[i]!++; else outside.push(p);
  }
  boxes.forEach((b, i) => console.log(`in box x[${b[0]}, ${b[1]}] y[${b[2]}, ${b[3]}] z[${b[4]}, ${b[5]}]: ${counts[i]}`));
  console.log(`in none of the boxes: ${outside.length}${outside.length ? " — " + outside.slice(0, 12).map((p) => `(${p.join(", ")})`).join(" ") : ""}`);
}
