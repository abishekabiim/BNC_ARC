/**
 * Headless verification of the REAL OpenCascade geometry + mesh-conversion
 * pipeline in Node. Loads the WASM via the package's Node entry (not the
 * browser `?url` loader) and exercises OcctOps through the same DSL evaluator
 * the browser uses. This proves the OCCT logic independently of Vite bundling.
 *
 *   npx tsx verify-occt.ts
 */
import initOpenCascade from "opencascade.js/dist/node.js";
import type { OpenCascadeInstance, TopoDS_Shape } from "opencascade.js";
import { runScript } from "./src/cad/executor";
import { evaluate } from "./src/cad/evaluate";
import { OcctOps } from "./src/cad/kernel/occt/ops";
import type { CadKernel } from "./src/cad/kernel/types";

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
  box: "return box(80,50,30);",
  cylinder: "return cylinder(60,20);",
  cone: "return cylinder(60,25,10);",
  sphere: "return sphere(40);",
  union: "return union(box(40,40,40), sphere(25).translate(0,0,40));",
  subtract: "return subtract(box(50,50,50), cylinder(60,15));",
  mug: MUG,
};

function makeKernel(oc: OpenCascadeInstance): CadKernel<TopoDS_Shape> {
  const ops = new OcctOps(oc);
  return {
    name: "opencascade-node",
    async init() {},
    box: (w, d, h) => ops.box(w, d, h),
    cylinder: (h, rb, rt) => ops.cylinder(h, rb, rt),
    sphere: (r) => ops.sphere(r),
    union: (a, b) => ops.union(a, b),
    subtract: (a, b) => ops.subtract(a, b),
    translate: (s, x, y, z) => ops.translate(s, x, y, z),
    rotate: (s, ax, d) => ops.rotate(s, ax, d),
    toMesh: (s) => {
      const r = ops.toMesh(s);
      ops.dispose();
      return r;
    },
  };
}

async function main() {
  console.log("loading OCCT wasm (node)…");
  const oc = await initOpenCascade();
  console.log("OCCT ready.");

  // Probe the mesh-purpose enum availability (informational).
  const mp = (oc as unknown as { Poly_MeshPurpose?: Record<string, unknown> }).Poly_MeshPurpose;
  console.log(
    "Poly_MeshPurpose bound:",
    mp ? Object.keys(mp).slice(0, 6).join(",") || "(empty)" : "NO (using fallback 0)",
  );

  const kernel = makeKernel(oc);
  for (const [name, code] of Object.entries(cases)) {
    try {
      const node = runScript(code);
      const { mesh, triangleCount } = evaluate(node, kernel);
      const bb = mesh.geometry.boundingBox!;
      const size = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z].map((n) =>
        n.toFixed(1),
      );
      const ok = triangleCount > 0;
      console.log(
        `${ok ? "OK " : "ERR"} ${name.padEnd(12)} tris=${String(triangleCount).padStart(5)}  size=${size.join(" x ")}`,
      );
      if (!ok) process.exitCode = 1;
    } catch (e) {
      console.log(`ERR ${name.padEnd(12)} ${(e as Error).message}`);
      process.exitCode = 1;
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
