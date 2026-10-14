/**
 * Times the N-way boolean union that produces the merged selection mesh:
 *   npx tsx src/fold-cli.ts <dsl-file>
 *
 * The evaluate worker builds this merged solid on every normal (non-drag)
 * build, and its own comment says it "costs MORE than building every coloured
 * part combined". When a model that used to render suddenly shows nothing, it
 * is usually not a broken part — it is one newly-added part whose faces sit
 * exactly on, or partly inside, existing geometry, turning one fold step into a
 * pathological boolean.
 *
 * Folding the coloured parts left-to-right and timing each step names that part
 * directly instead of bisecting the file by hand.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runScript } from "../../frontend/src/cad/executor";
import { build, extractColoredParts } from "../../frontend/src/cad/evaluate";
import { OcctOps } from "../../frontend/src/cad/kernel/occt/ops";
import type { CadNode } from "../../frontend/src/cad/dsl";

const require = createRequire(
  new URL("../../frontend/package.json", import.meta.url),
);

const file = process.argv[2];
const slowMs = Number(process.argv[3] ?? "3000"); // report steps over this
if (!file) {
  console.error("usage: tsx fold-cli.ts <dsl-file> [slow-ms]");
  process.exit(2);
}

const occtNode = require.resolve("opencascade.js/dist/node.js");
const initOpenCascade = (await import(pathToFileURL(occtNode).href)).default as (
  o?: unknown,
) => Promise<any>;
const oc = await initOpenCascade({
  mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm"),
});
const ops = new OcctOps(oc);
const kernel = ops as unknown as Parameters<typeof build>[1];

const { node } = runScript(fs.readFileSync(file, "utf8"));
const parts = extractColoredParts(node as CadNode) ?? [];
console.log(`folding ${parts.length} parts\n`);

const t0 = Date.now();
let acc: any = null;
let worst = { ms: 0, label: "" };
for (let i = 0; i < parts.length; i++) {
  const p = parts[i]!;
  const label = p.label ?? `(part ${i})`;
  const s = Date.now();
  try {
    const shape = build(p.node, kernel) as any;
    acc = acc === null ? shape : ops.union(acc, shape);
  } catch (err) {
    console.log(`  FAILED at ${label} :: ${(err as Error).message}`);
    break;
  }
  const ms = Date.now() - s;
  if (ms > worst.ms) worst = { ms, label };
  if (ms >= slowMs) {
    console.log(`  ${String(ms).padStart(7)} ms  step ${String(i).padStart(3)}  ${label}`);
  }
}
console.log(
  `\ntotal ${((Date.now() - t0) / 1000).toFixed(1)}s   slowest step: ${worst.ms} ms (${worst.label})`,
);
