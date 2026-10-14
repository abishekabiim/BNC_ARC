/**
 * What the built solid has, read off the kernel's topology — the "3D details" of the dimension
 * report and the --measure block of build-cli. Runs against the real OCCT kernel: the point of
 * these figures is that they come from the solid, not from the script.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { build } from "./evaluate";
import { runScript } from "./executor";
import type { CadNode } from "./dsl";
import { OcctOps } from "./kernel/occt/ops";
import { modelFacts, radiusEvidence, formatFacts } from "./model-facts";

let ops: OcctOps;
let kernel: Parameters<typeof build>[1];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const facts = (script: string) => modelFacts(ops.toMesh(build(runScript(script).node as CadNode, kernel) as any).topologyMap)!;

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const occtNode = require.resolve("opencascade.js/dist/node.js");
  const init = (await import(/* @vite-ignore */ pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<unknown>;
  const oc = await init({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ops = new OcctOps(oc as any);
  kernel = ops as unknown as Parameters<typeof build>[1];
}, 180_000);

describe("what a built solid has", () => {
  // a 60 x 40 x 10 plate with a 6 high step on it and two Ø8 holes through the plate
  const PLATE = [
    "p = box(60, 40, 10)",
    "s = translate(box(20, 40, 6), -20, 0, 10)",
    "p = union(p, s)",
    "h = translate(cylinder(30, 4), 10, 10, -10)",
    "p = subtract(p, h)",
    "p = subtract(p, translate(cylinder(30, 4), 10, -10, -10))",
    "p",
  ].join("\n");

  it("its holes, as cylindrical faces and as the circles at their ends", () => {
    const f = facts(PLATE);
    expect(f.cylinders).toEqual([{ radius: 4, count: 2 }]);
    expect(f.circles).toEqual([{ radius: 4, count: 4 }]);               // top and bottom rim of each hole
    expect(radiusEvidence(f, 4)).toEqual({ cylinders: 2, spheres: 0, cones: 0, circles: 4 });
    expect(radiusEvidence(f, 5)).toEqual({ cylinders: 0, spheres: 0, cones: 0, circles: 0 });   // an Ø10 hole is not there
  });

  it("where its flat faces lie, so a step height or a thickness can be measured between two of them", () => {
    const f = facts(PLATE);
    expect(f.planes.z).toEqual([0, 10, 16]);                              // base, plate top, step top: the step is 6 high
    expect(f.planes.x).toEqual([-30, -10, 30]);
    expect(f.planes.y).toEqual([-20, 20]);
  });

  it("a ball end and a taper", () => {
    const f = facts("s = sphere(12)\ns");
    expect(f.spheres).toEqual([{ radius: 12, count: 1 }]);
    const cone = facts("c = cylinder(20, 10, 4)\nc");
    expect(cone.cones).toHaveLength(1);
    expect(cone.cones[0]).toMatchObject({ baseRadius: 10, topRadius: 4, count: 1 });
    expect(radiusEvidence(cone, 4).cones).toBe(1);
    expect(cone.circles.map((c) => c.radius)).toEqual([10, 4]);
  });

  it("a round on an edge shows as a cylindrical face of its radius", () => {
    const f = facts("b = box(40, 30, 20)\ntop = translate(box(50, 40, 2), 0, 0, 19)\nb = fillet(b, 3, top)\nb");
    expect(radiusEvidence(f, 3).cylinders).toBe(4);
  });

  it("is printed for the engine as radius x how many", () => {
    const text = formatFacts(facts(PLATE));
    expect(text).toContain("cylindrical faces   R4x2");
    expect(text).toContain("circular edges      R4x4");
    expect(text).toContain("flat faces at Z     0, 10, 16");
  });

  it("is nothing when there is no topology to read", () => {
    expect(modelFacts(null)).toBeNull();
    expect(modelFacts({ meshId: -1, faces: [], edges: [], vertices: [], bodies: [], faceIndexBuffer: new Uint32Array(), edgeSegmentBuffer: new Uint32Array() })).toBeNull();
  });
});
