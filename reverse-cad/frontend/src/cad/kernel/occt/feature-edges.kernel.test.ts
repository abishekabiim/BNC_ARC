/**
 * "Shaded with edges" draws what featureEdges() reads out of the triangles. Against the real
 * kernel: the edges drawn are the edges of the solid - every one of them, tangent ones too, and
 * no seam - and they add up to the solid's own edge lengths.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { build } from "../../evaluate";
import type { CadNode } from "../../dsl";
import { featureEdges } from "../../feature-edges";
import { OcctOps } from "./ops";

let ops: OcctOps;
let kernel: Parameters<typeof build>[1];

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const occtNode = require.resolve("opencascade.js/dist/node.js");
  const init = (await import(/* @vite-ignore */ pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<unknown>;
  const oc = await init({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ops = new OcctOps(oc as any);
  kernel = ops as unknown as Parameters<typeof build>[1];
}, 180_000);

/** The segments drawn for a model, and the edges the kernel says the solid has. */
function read(node: CadNode) {
  const { mesh, topologyMap } = ops.toMesh(build(node, kernel) as never);
  const found = featureEdges(mesh.geometry.getAttribute("position").array as ArrayLike<number>, mesh.geometry.index!.array as ArrayLike<number>)!;
  const segments: Array<[number[], number[]]> = [];
  let drawn = 0;
  for (let i = 0; i < found.length; i += 6) {
    const a = [found[i]!, found[i + 1]!, found[i + 2]!], b = [found[i + 3]!, found[i + 4]!, found[i + 5]!];
    segments.push([a, b]);
    drawn += Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  }
  const real = topologyMap.edges.filter((e) => !e.isSeam && !e.isDegenerate);
  return { segments, drawn, real, solid: real.reduce((s, e) => s + e.length, 0), triangles: mesh.geometry.index!.count / 3 };
}

describe("the edges drawn in \"shaded with edges\" are the edges of the solid", () => {
  it("a drilled cylinder: four circles, no seam down the side or down the bore", () => {
    const node: CadNode = {
      type: "subtract",
      a: { type: "cylinder", h: 20, rBottom: 10, rTop: 10 },
      b: { type: "translate", x: 0, y: 0, z: -5, child: { type: "cylinder", h: 30, rBottom: 3, rTop: 3 } },
    };
    const { segments, drawn, real, solid } = read(node);
    expect(real).toHaveLength(4);
    expect(segments.length).toBeGreaterThan(40);
    for (const [a, b] of segments) {
      expect(Math.abs(a[2]! - b[2]!)).toBeLessThan(1e-6);            // each stays at one height
      expect(Math.min(Math.abs(a[2]!), Math.abs(a[2]! - 20))).toBeLessThan(1e-6);
    }
    // (a chord is shorter than its arc: the drawn length falls short by the mesh's chord error only)
    expect(drawn / solid).toBeGreaterThan(0.995);
    expect(drawn / solid).toBeLessThanOrEqual(1.000001);
  });

  it("a sphere: nothing", () => {
    expect(read({ type: "sphere", r: 12 }).segments).toHaveLength(0);
  });

  it("a box with every edge rounded: the tangent edges where each round ends are drawn", () => {
    const { drawn, real, solid } = read({ type: "fillet", radius: 3, child: { type: "box", w: 40, d: 30, h: 20 } });
    expect(real.length).toBeGreaterThan(40);                          // 24 straight ends of rounds, 24 arcs round the corners, ...
    expect(real.every((e) => e.convexity === "smooth" || e.dihedralAngle < 0.02)).toBe(true);
    expect(drawn / solid).toBeGreaterThan(0.99);
    expect(drawn / solid).toBeLessThanOrEqual(1.000001);
  });

  it("a plate with two parts joined: the edge where they meet at an angle, once", () => {
    const node: CadNode = {
      type: "union",
      a: { type: "box", w: 40, d: 40, h: 5 },
      b: { type: "translate", x: 0, y: 0, z: 5, child: { type: "cylinder", h: 15, rBottom: 8, rTop: 8 } },
    };
    const { segments, drawn, solid } = read(node);
    expect(drawn / solid).toBeGreaterThan(0.995);
    expect(drawn / solid).toBeLessThanOrEqual(1.000001);
    // no segment is drawn twice
    const keys = segments.map(([a, b]) => [a, b].map((p) => p.map((v) => v.toFixed(4)).join(",")).sort().join(" "));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
