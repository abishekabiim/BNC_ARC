/**
 * Per-part build timing:  npx tsx src/time-parts.ts <dsl-file>
 *
 * build-cli reports whether a part builds; this reports what it COSTS. A 71-part
 * car that sits on 1% for minutes is dominated by a handful of parts, and there
 * is no way to know which without measuring.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runScript } from "../../frontend/src/cad/executor";
import { build, extractColoredParts } from "../../frontend/src/cad/evaluate";
import { OcctOps } from "../../frontend/src/cad/kernel/occt/ops";

const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const file = process.argv[2];
const occtNode = require.resolve("opencascade.js/dist/node.js");
const occtDir = path.dirname(occtNode);
const initOpenCascade = (await import(pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<any>;
const oc = await initOpenCascade({ mainWasm: path.join(occtDir, "opencascade.full.wasm") });
const kernel = new OcctOps(oc) as unknown as Parameters<typeof build>[1];

const { node } = runScript(fs.readFileSync(file, "utf8"));
const parts = extractColoredParts(node!) ?? [];
console.log(`${parts.length} coloured parts\n`);

const rows: { label: string; ms: number }[] = [];
const t0 = Date.now();
for (const { node: partNode, label } of parts) {
  const t = Date.now();
  try { build(partNode, kernel); } catch { /* build-cli already reports failures */ }
  rows.push({ label: label ?? "?", ms: Date.now() - t });
}
const total = Date.now() - t0;
rows.sort((a, b) => b.ms - a.ms);
console.log("slowest parts:");
for (const r of rows.slice(0, 12)) {
  console.log(`  ${(r.ms / 1000).toFixed(1).padStart(7)}s  ${((r.ms / total) * 100).toFixed(1).padStart(5)}%  ${r.label}`);
}
console.log(`\ntotal ${(total / 1000).toFixed(1)}s across ${parts.length} parts`);
const top = rows.slice(0, 5).reduce((s, r) => s + r.ms, 0);
console.log(`top 5 parts = ${((top / total) * 100).toFixed(0)}% of the build`);
