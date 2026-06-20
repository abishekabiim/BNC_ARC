import { runScript } from "./src/cad/executor";
import { evaluate } from "./src/cad/evaluate";
// Import the concrete kernel directly (NOT the index, which transitively pulls
// the browser-only OCCT loader with a Vite `?url` import).
import { ThreeJsKernel } from "./src/cad/kernel/three-kernel";

const kernel = new ThreeJsKernel();

const MUG = `
const outer = cylinder(95, 42);
const inner = cylinder(88, 36).translate(0, 0, 8);
const body = outer.subtract(inner);
const ringOuter = cylinder(14, 26).rotateX(90);
const ringInner = cylinder(20, 17).rotateX(90);
const handle = ringOuter.subtract(ringInner).translate(54, 0, 52);
return body.union(handle);
`;

const cases: Record<string, string> = {
  mug: MUG,
  box: "return box(80,50,30);",
  sphere: "return sphere(40).translate(0,0,40);",
  "union+subtract": "return union(box(40,40,40), sphere(25).translate(0,0,40)).subtract(cylinder(60,10));",
};

for (const [name, code] of Object.entries(cases)) {
  try {
    const node = runScript(code);
    const { mesh, triangleCount } = evaluate(node, kernel);
    const bb = mesh.geometry.boundingBox!;
    const size = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z].map((n) =>
      n.toFixed(1),
    );
    console.log(`OK  ${name.padEnd(16)} tris=${triangleCount}  size=${size.join(" x ")}`);
  } catch (e) {
    console.log(`ERR ${name.padEnd(16)} ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
