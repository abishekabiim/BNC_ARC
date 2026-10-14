/**
 * Headless geometry inspector:  npx tsx src/inspect-cli.ts <dsl-file>
 *
 * validate-cli only proves the DSL *evaluates* â€” it never tessellates, so it
 * happily passes a profile that extrudes into an uncapped skin instead of a
 * solid. This actually builds the mesh and reports what came out:
 *
 *   â€¢ overall bounding box + triangle count
 *   â€¢ WATERTIGHT / OPEN â€” an open mesh means missing caps (a hollow shell)
 *   â€¢ one line per colour-tagged part with its own bbox, so you can confirm
 *     every component is present and sitting where you intended
 *
 * Exits non-zero if the solid is not watertight.
 */
import fs from "node:fs";
import * as THREE from "three";
import { runScript } from "../src/cad/executor";
import { evaluate } from "../src/cad/evaluate";
import { ThreeJsKernel } from "../src/cad/kernel/three-kernel";

const file = process.argv[2];
if (!file) {
  console.error("usage: tsx inspect-cli.ts <dsl-file>");
  process.exit(2);
}

const f1 = (n: number) => (n >= 0 ? " " : "") + n.toFixed(0).padStart(6);
const key = (x: number, y: number, z: number) =>
  `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;

function boxOf(o: THREE.Object3D): THREE.Box3 {
  return new THREE.Box3().setFromObject(o);
}

/** Count how many triangles each undirected edge belongs to. */
function manifoldReport(geom: THREE.BufferGeometry) {
  const pos = geom.getAttribute("position");
  const index = geom.getIndex();
  const triCount = index ? index.count / 3 : pos.count / 3;
  const edges = new Map<string, number>();
  const vertKey = (i: number) => key(pos.getX(i), pos.getY(i), pos.getZ(i));

  for (let t = 0; t < triCount; t++) {
    const a = index ? index.getX(t * 3) : t * 3;
    const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const ks = [vertKey(a), vertKey(b), vertKey(c)];
    for (let e = 0; e < 3; e++) {
      const p = ks[e]!;
      const q = ks[(e + 1) % 3]!;
      const ek = p < q ? `${p}|${q}` : `${q}|${p}`;
      edges.set(ek, (edges.get(ek) ?? 0) + 1);
    }
  }
  let boundary = 0;
  let nonManifold = 0;
  for (const n of edges.values()) {
    if (n === 1) boundary++;
    else if (n > 2) nonManifold++;
  }
  return { triCount, edgeCount: edges.size, boundary, nonManifold };
}

try {
  const { node } = runScript(fs.readFileSync(file, "utf8"));
  const kernel = new ThreeJsKernel();
  const result = evaluate(node, kernel);

  const bb = boxOf(result.mesh);
  const size = new THREE.Vector3();
  bb.getSize(size);

  console.log(`triangles : ${result.triangleCount}`);
  console.log(
    `bbox      : X[${f1(bb.min.x)} ..${f1(bb.max.x)}]  ` +
      `Y[${f1(bb.min.y)} ..${f1(bb.max.y)}]  Z[${f1(bb.min.z)} ..${f1(bb.max.z)}]`,
  );
  console.log(`size      : ${size.x.toFixed(0)} x ${size.y.toFixed(0)} x ${size.z.toFixed(0)} mm`);

  const m = manifoldReport(result.mesh.geometry);
  const watertight = m.boundary === 0 && m.nonManifold === 0;
  console.log(
    `topology  : ${watertight ? "WATERTIGHT solid" : "OPEN / NON-MANIFOLD"}` +
      `  (edges=${m.edgeCount} boundary=${m.boundary} nonManifold=${m.nonManifold})`,
  );

  const cg = result.colorGroup;
  if (cg) {
    const parts: THREE.Mesh[] = [];
    cg.traverse((o) => { if (o instanceof THREE.Mesh) parts.push(o); });
    console.log(`parts     : ${parts.length}`);
    parts.forEach((p, i) => {
      const b = boxOf(p);
      const mat = p.material as THREE.MeshPhysicalMaterial;
      const hex = mat?.color ? `#${mat.color.getHexString()}` : "?";
      console.log(
        `  [${String(i).padStart(2)}] ${hex}  ` +
          `X[${f1(b.min.x)} ..${f1(b.max.x)}] Y[${f1(b.min.y)} ..${f1(b.max.y)}] Z[${f1(b.min.z)} ..${f1(b.max.z)}]`,
      );
    });
  } else {
    console.log("parts     : none (no color() parts â€” model is one untagged solid)");
  }

  if (!watertight) process.exit(1);
} catch (err) {
  console.error(`BUILD ERROR: ${(err as Error).message}`);
  process.exit(1);
}
