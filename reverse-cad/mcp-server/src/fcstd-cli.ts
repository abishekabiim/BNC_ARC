/**
 * Write a parametric .FCStd from a DSL file, in a FRESH process:
 *   npx tsx src/fcstd-cli.ts <dsl-file> <out.FCStd> [outDir]
 *
 * Same path as the `export_fcstd` MCP tool. It exists because the MCP server is
 * a long-lived process: after a change to the DSL scope or validator, that
 * process keeps running the old code until the host restarts it, and there is no
 * way to restart it from inside a session. A one-shot CLI always picks up the
 * current source.
 */
import fs from "node:fs";
import path from "node:path";
import { runScript } from "../../frontend/src/cad/executor";
import {
  exportFcstdParametric,
  exportFcstdParametricMultiBody,
} from "../../frontend/src/cad/export/fcstdParametric";

const file = process.argv[2];
const outName = process.argv[3] ?? "BNC_ARC_Model.FCStd";
const outDir = process.argv[4] ?? path.resolve("../exports");
if (!file) {
  console.error("usage: tsx fcstd-cli.ts <dsl-file> <out.FCStd> [outDir]");
  process.exit(2);
}

const code = fs.readFileSync(file, "utf8");
const { node, multiBody } = runScript(code);
if (!node && !multiBody) {
  console.error("DSL produced no shape");
  process.exit(1);
}
const modelName = outName.replace(/\.FCStd$/i, "");
const result =
  multiBody && multiBody.bodies.length > 0
    ? exportFcstdParametricMultiBody(multiBody.bodies, modelName)
    : exportFcstdParametric(node!, modelName);

fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, outName);
fs.writeFileSync(outPath, Buffer.from(result.bytes));
console.log(`OK ${outPath}`);
console.log(`size ${(result.bytes.length / 1024).toFixed(1)} KB`);
if (result.supported === false) console.log("WARNING: some features were approximated on export");
if (Array.isArray((result as { warnings?: string[] }).warnings)) {
  for (const w of (result as { warnings?: string[] }).warnings ?? []) console.log(`warn: ${w}`);
}
