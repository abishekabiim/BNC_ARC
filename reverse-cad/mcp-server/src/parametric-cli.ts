/**
 * Parametric FCStd export from the command line — the same payload the app sends,
 * run straight through the backend's converter (no HTTP):
 *
 *   npx tsx src/parametric-cli.ts <model.dsl | model.step> <out.FCStd> [--report=report.json] [--keep-payload=payload.json]
 *
 * A .dsl goes through the feature-tree converter; a .step goes through feature recognition.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runScript } from "../../frontend/src/cad/executor";
import { build } from "../../frontend/src/cad/evaluate";
import { OcctOps } from "../../frontend/src/cad/kernel/occt/ops";
import type { CadNode } from "../../frontend/src/cad/dsl";
import type { CadKernel } from "../../frontend/src/cad/kernel/types";
import { buildParametricBodies, bytesToBase64, summariseParametricReport, type ParametricPayload, type ParametricReport } from "../../frontend/src/cad/export/parametricPayload";
import { runParametricExport } from "../../backend/src/parametric-export";

/** The kernel's shape handle, so build() hands back something toStep() accepts. */
type Shape = Parameters<OcctOps["toStep"]>[0];

const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const args = process.argv.slice(2);
const [file, out] = args.filter((a) => !a.startsWith("--"));
const opt = (n: string) => args.find((a) => a.startsWith(`--${n}=`))?.split("=").slice(1).join("=");
if (!file || !out) {
  console.error("usage: tsx parametric-cli.ts <model.dsl | model.step> <out.FCStd> [--report=report.json] [--keep-payload=payload.json]");
  process.exit(2);
}

let payload: ParametricPayload;
const name = path.basename(file).replace(/\.[^.]+$/, "");
if (/\.(step|stp)$/i.test(file)) {
  payload = { name, bodies: null, raws: {}, step: bytesToBase64(fs.readFileSync(file)) };
} else {
  const occtNode = require.resolve("opencascade.js/dist/node.js");
  const initOpenCascade = (await import(pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<unknown>;
  const oc = await initOpenCascade({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ops = new OcctOps(oc as any);
  const kernel = ops as unknown as CadKernel<Shape>;
  const { node, multiBody } = runScript(fs.readFileSync(file, "utf8"));
  const bodies = multiBody?.bodies.length
    ? multiBody.bodies.map((b) => ({ name: b.name, color: b.color, node: b.node }))
    : node ? [{ name, node: node as CadNode }] : [];
  if (bodies.length === 0) { console.error("DSL produced no shape"); process.exit(1); }
  const built = buildParametricBodies(bodies, (n) => ops.toStep(build(n, kernel)));
  const step = multiBody?.bodies.length
    ? ops.toStepMultiBody(multiBody.bodies.map((b) => build(b.node, kernel)), multiBody.bodies.map((b) => b.name))
    : ops.toStep(build(node as CadNode, kernel));
  payload = { name, bodies: built.bodies, raws: built.raws, step: bytesToBase64(step) };
  console.log(`bodies: ${bodies.length}, sub-trees sent as exact geometry: ${built.rawCount}`);
}
const keep = opt("keep-payload");
if (keep) fs.writeFileSync(keep, JSON.stringify(payload));

const t0 = Date.now();
const { fcstd, report } = await runParametricExport(payload);
const r = report as unknown as ParametricReport & { trace?: string };
const rp = opt("report");
if (rp) fs.writeFileSync(rp, JSON.stringify(report, null, 1));
if (!fcstd) {
  console.error(`FAILED: ${r.error ?? "no file produced"}`);
  if (r.trace) console.error(r.trace);
  process.exit(1);
}
fs.writeFileSync(out, fcstd);
console.log(summariseParametricReport(r));
console.log(`source: ${r.source}  kernel: ${r.kernel}  valid: ${r.valid}  centre shift: ${(r as unknown as { centre_of_mass_shift_mm?: number }).centre_of_mass_shift_mm ?? "n/a"} mm  bbox diff: ${(r as unknown as { bbox_max_diff_mm?: number }).bbox_max_diff_mm ?? "n/a"} mm  area dev: ${(r as unknown as { area_deviation_pct?: number }).area_deviation_pct ?? "n/a"}%  time: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const s = r.stats;
if (s) console.log(`features: ${s.extrusions} extrusions, ${s.revolutions} revolutions, ${s.lofts} lofts, ${s.booleans} booleans; coaxial steps merged: ${s.merged_coaxial}; constraints: ${s.constraints}`);
for (const w of r.warnings ?? []) console.log(`warning: ${w}`);
console.log(`wrote ${out} (${fcstd.length} bytes)`);
