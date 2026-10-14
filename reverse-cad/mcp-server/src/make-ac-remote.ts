// Build an AC remote through the SAME engine the MCP server uses
// (runScript + exportFcstdParametric) → validate + export to exports/.
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import { runScript } from "../../frontend/src/cad/executor";
import { exportFcstdParametric, exportFcstdParametricMultiBody } from "../../frontend/src/cad/export/fcstdParametric";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "../../exports");

export const AC_REMOTE_DSL = `W = Param.number("Width", 56, 40, 80)
H = Param.number("Height", 160, 110, 220)
T = Param.number("Thickness", 15, 10, 24)
fil = Param.number("Body Fillet", 6, 3, 7)
body = box(W, H, T)
body = fillet(body, fil)
body = color(body, "#edeff2")
dispFrame = box(W - 10, 54, 2.4)
dispFrame = translate(dispFrame, 0, H * 0.30, T - 2.4)
dispFrame = color(dispFrame, "#cfd3d8")
disp = box(W - 16, 46, 2)
disp = translate(disp, 0, H * 0.30, T - 1.6)
disp = color(disp, "#a7dccb")
power = cylinder(3, 6)
power = translate(power, W * 0.26, H * 0.06, T)
power = color(power, "#e5484d")
tempUp = cylinder(3, 8)
tempUp = translate(tempUp, -W * 0.20, H * 0.06, T)
tempUp = color(tempUp, "#3a4350")
tempDown = cylinder(3, 8)
tempDown = translate(tempDown, -W * 0.20, -H * 0.10, T)
tempDown = color(tempDown, "#3a4350")
mode = box(16, 9, 2.5)
mode = translate(mode, W * 0.20, -H * 0.10, T - 0.4)
mode = color(mode, "#556070")
fan = box(16, 9, 2.5)
fan = translate(fan, W * 0.20, -H * 0.22, T - 0.4)
fan = color(fan, "#556070")
swing = box(16, 9, 2.5)
swing = translate(swing, -W * 0.20, -H * 0.22, T - 0.4)
swing = color(swing, "#556070")
timer = box(14, 8, 2.5)
timer = translate(timer, -W * 0.20, -H * 0.34, T - 0.4)
timer = color(timer, "#6b7280")
sleep = box(14, 8, 2.5)
sleep = translate(sleep, W * 0.20, -H * 0.34, T - 0.4)
sleep = color(sleep, "#6b7280")
ir = cylinder(2, 3)
ir = translate(ir, 0, H * 0.43, T - 0.5)
ir = color(ir, "#2b2b2b")
asm = union(body, dispFrame)
asm = union(asm, disp)
asm = union(asm, power)
asm = union(asm, tempUp)
asm = union(asm, tempDown)
asm = union(asm, mode)
asm = union(asm, fan)
asm = union(asm, swing)
asm = union(asm, timer)
asm = union(asm, sleep)
union(asm, ir)`;

const { node, multiBody } = runScript(AC_REMOTE_DSL);
console.log("runScript OK. multiBody:", multiBody ? multiBody.bodies.map((b) => b.name).join(", ") : "single");

const res =
  multiBody && multiBody.bodies.length > 0
    ? exportFcstdParametricMultiBody(multiBody.bodies, "ac_remote")
    : exportFcstdParametric(node, "ac_remote");

fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, "ac_remote.FCStd");
fs.writeFileSync(outPath, Buffer.from(res.bytes));
console.log("Wrote:", outPath, `(${(res.bytes.length / 1024).toFixed(1)} KB)`);
console.log("supported:", res.supported);
console.log("warnings:", res.warnings.length ? res.warnings : "none");
