// Smoke test: exercises the exact import graph + logic the MCP server uses,
// without the MCP transport. Builds the coffee-mug example and writes an FCStd.
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import { runScript } from "../../frontend/src/cad/executor";
import {
  exportFcstdParametric,
  exportFcstdParametricMultiBody,
} from "../../frontend/src/cad/export/fcstdParametric";
import { DSL_SPEC } from "../../backend/src/dsl-spec";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "../../exports");

console.log("DSL_SPEC loaded:", DSL_SPEC.length, "chars");

const mug = `outer = cylinder(95, 48)
inner = cylinder(88, 41)
inner = translate(inner, 0, 0, 7)
body = subtract(outer, inner)
body = color(body, "#d8d8d8")
ringO = cylinder(14, 28)
ringI = cylinder(20, 18)
ring = subtract(ringO, ringI)
ring = rotateX(ring, 90)
handle = translate(ring, 55, 0, 52)
handle = color(handle, "#d8d8d8")
union(body, handle)`;

const { node, multiBody } = runScript(mug);
console.log("runScript OK. multiBody:", multiBody ? multiBody.bodies.map((b) => b.name) : "single");

const res =
  multiBody && multiBody.bodies.length > 0
    ? exportFcstdParametricMultiBody(multiBody.bodies, "smoke_mug")
    : exportFcstdParametric(node, "smoke_mug");

fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, "smoke_mug.FCStd");
fs.writeFileSync(outPath, Buffer.from(res.bytes));
console.log("Wrote:", outPath, `(${res.bytes.length} bytes)`);
console.log("supported:", res.supported, "warnings:", res.warnings);
