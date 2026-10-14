/**
 * NO SHARP EDGES — fillet(part, r, "break").
 *
 * The user's rule (2026-10-12): "don't maintain sharp edges, add minimum radius for all the
 * parts." A part straight from booleans has every edge at a knife's angle; nothing made is
 * like that. The pass rounds every sharp edge at the minimum radius r — r/2 where the faces
 * beside an edge are too narrow for r, nothing where r/2 does not fit (the step of a 0.2 deep
 * groove) — in one operation where the kernel can, and never fails a build. How many edges are
 * still sharp is read off every built solid.
 *
 * Runs against the real OCCT kernel.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { build } from "../../evaluate";
import { runScript } from "../../executor";
import type { CadNode } from "../../dsl";
import { describeSharp, formatFacts, modelFacts, sharpEdgeCheck } from "../../model-facts";
import { OcctOps } from "./ops";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let oc: any;
let ops: OcctOps;
let kernel: Parameters<typeof build>[1];

const make = (script: string) => build(runScript(script).node as CadNode, kernel);
const volume = (shape: unknown): number => {
  const gp = new oc.GProp_GProps_1();
  try { oc.BRepGProp.VolumeProperties_1(shape, gp, false, false, false); return gp.Mass() as number; }
  finally { gp.delete(); }
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const facts = (shape: any) => modelFacts(ops.toMesh(shape).topologyMap)!;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sharp = (shape: any) => ops.sharpEdgeSummary(shape, 10_000);

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const occtNode = require.resolve("opencascade.js/dist/node.js");
  const init = (await import(/* @vite-ignore */ pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<unknown>;
  oc = await init({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ops = new OcctOps(oc as any);
  kernel = ops as unknown as Parameters<typeof build>[1];
}, 180_000);

beforeEach(() => { ops.takeNotes(); });

describe("a part's sharp edges are counted", () => {
  it("a block has twelve; a ball has none", () => {
    expect(sharp(make("b = box(40, 30, 20)\nb"))).toMatchObject({ count: 12, total: 12 });
    expect(sharp(make("s = sphere(10)\ns")).count).toBe(0);
  });

  it("and how much face the roomiest of them has beside it: that tells a missed edge from a step too small to round", () => {
    // a block's upright edges lie between a 30 wide face and a 40 wide one
    expect(sharp(make("b = box(40, 30, 20)\nb")).room).toBe(30);
    expect(sharp(make("s = sphere(10)\ns")).room).toBe(0);
    // a rounded block with a 0.2 deep groove cut afterwards: every sharp edge is the groove's, none has room
    const grooved = sharp(make('p = box(40, 30, 10)\np = fillet(p, 0.5, "break")\np = subtract(p, translate(box(2, 3, 12), 20.8, 0, -1))\np'));
    expect(grooved.count).toBeGreaterThan(0);
    expect(grooved.room).toBeLessThan(0.5);
    // the same groove cut BEFORE the pass: the block's own edges that end at the step stay sharp, with a whole face beside them
    const late = sharp(make('p = box(40, 30, 10)\np = subtract(p, translate(box(2, 3, 12), 20.8, 0, -1))\np = fillet(p, 0.5, "break")\np'));
    expect(late.room).toBeGreaterThan(5);
    expect(late.at[0]![0]).toBeGreaterThan(19.5);          // listed roomiest first: the first one named is on the grooved side
  });

  it("the count is part of what is measured on every built solid", () => {
    const f = facts(make("b = box(40, 30, 20)\nb"));
    expect(f.sharp).toMatchObject({ count: 12, total: 12, room: 30 });
    expect(formatFacts(f)).toMatch(/sharp edges {9}12 of 12 {3}— the roomiest has 30 mm of face beside it, at \(/);
    expect(describeSharp(f.sharp)).toBe("12 of 12 — the roomiest has 30 mm of face beside it");
    const round = facts(make('b = box(40, 30, 20)\nb = fillet(b, 0.5, "break")\nb'));
    expect(round.sharp?.count).toBe(0);
    expect(formatFacts(round)).toContain("— no edge of this solid is sharp");
    expect(describeSharp(round.sharp)).toBe(`none — all ${round.sharp!.total} edges are rounded or smooth`);
    expect(describeSharp(null)).toBe("not counted");
  });
});

describe('fillet(part, r, "break") leaves no edge sharp', () => {
  it("a block: twelve edges and eight corners, in one operation", () => {
    const part = make('b = box(40, 30, 20)\nb = fillet(b, 0.5, "break")\nb');
    expect(ops.takeNotes()).toEqual([]);
    const f = facts(part);
    expect(f.sharp?.count).toBe(0);
    expect(f.cylinders).toEqual([{ radius: 0.5, count: 12 }]);
    expect(f.spheres).toEqual([{ radius: 0.5, count: 8 }]);
    expect(f.planes).toEqual({ x: [-20, 20], y: [-15, 15], z: [0, 20] });      // the faces are where they were
    // twelve edge slivers r²(1 - π/4)·L, less what the eight corners share
    expect(volume(part)).toBeGreaterThan(40 * 30 * 20 - 0.25 * (1 - Math.PI / 4) * 4 * (40 + 30 + 20));
    expect(volume(part)).toBeLessThan(40 * 30 * 20 - 15);
  });

  it("a stepped plate with two holes: outside, step, hole mouths - every one", () => {
    const part = make([
      "p = box(60, 40, 10)",
      "p = union(p, translate(box(20, 40, 6), -20, 0, 10))",
      "p = subtract(p, translate(cylinder(30, 4), 10, 10, -10))",
      "p = subtract(p, translate(cylinder(30, 4), 10, -10, -10))",
      'p = fillet(p, 0.5, "break")',
      "p",
    ].join("\n"));
    expect(ops.takeNotes()).toEqual([]);
    const f = facts(part);
    expect(f.sharp?.count).toBe(0);
    expect(f.cylinders.find((c) => c.radius === 4)?.count).toBe(2);          // the holes are still Ø8
    expect(f.planes.z).toEqual([0, 10, 16]);
  });

  it("a rib thinner than two radii gets half the radius - a round from each side, and a flat left between", () => {
    const part = make('p = box(40, 30, 6)\np = union(p, translate(box(0.8, 30, 8), 0, 0, 6))\np = fillet(p, 0.5, "break")\np');
    expect(ops.takeNotes()).toEqual([]);
    const f = facts(part);
    expect(f.sharp?.count).toBe(0);
    expect(f.cylinders.map((c) => c.radius)).toEqual([0.5, 0.25]);            // the plate's own edges at 0.5, the rib's top at 0.25
  });

  it("what is smaller than half the radius is left as it is, and that is not a failure", () => {
    // a groove 0.2 deep in one side, cut BEFORE the pass
    const part = make('p = box(40, 30, 10)\np = subtract(p, translate(box(2, 3, 12), 20.8, 0, -1))\np = fillet(p, 0.5, "break")\np');
    expect(ops.takeNotes()).toEqual([]);                                   // nothing is "not as written"
    const s = sharp(part);
    expect(s.count).toBeGreaterThan(0);
    expect(s.count).toBeLessThan(s.total);
    // every edge still sharp is on the grooved side (x = 20): the other eleven edges of the block are round
    expect(s.at.every((p) => p[0] > 19.5)).toBe(true);
  });

  it("so small features are cut AFTER the pass: then only they are sharp", () => {
    const part = make('p = box(40, 30, 10)\np = fillet(p, 0.5, "break")\np = subtract(p, translate(box(2, 3, 12), 20.8, 0, -1))\np');
    const s = sharp(part);
    expect(s.at.every((p) => p[0] > 19.5 && Math.abs(p[1]) < 1.6)).toBe(true);   // the groove's own edges, nothing else
  });

  it("a radius the script made is not touched", () => {
    const part = make([
      "b = box(40, 30, 20)",
      "top = translate(box(50, 40, 2), 0, 0, 19)",
      "b = fillet(b, 3, top)",
      'b = fillet(b, 0.5, "break")',
      "b",
    ].join("\n"));
    expect(ops.takeNotes()).toEqual([]);
    const f = facts(part);
    expect(f.sharp?.count).toBe(0);
    expect(f.cylinders.find((c) => c.radius === 3)?.count).toBe(4);
  });
});

describe("the gate: build-cli --min-radius", () => {
  it("fails a block nobody rounded, and says where", () => {
    const check = sharpEdgeCheck(facts(make("b = box(40, 30, 20)\nb")).sharp, 0.5);
    expect(check.ok).toBe(false);
    expect(check.text).toContain("SHARP EDGE CHECK FAILED (minimum radius R0.5)");
    expect(check.text).toContain("FAIL 12 of 12 edges are sharp, and there is room for a round: 30 mm of face beside the roomiest");
    expect(check.text).toMatch(/the roomiest first: \(-?20, -?15, 10\)/);
    expect(check.text).toContain('fillet(part, 0.5, "break")');
  });

  it("passes the same block rounded", () => {
    const check = sharpEdgeCheck(facts(make('b = box(40, 30, 20)\nb = fillet(b, 0.5, "break")\nb')).sharp, 0.5);
    expect(check.ok).toBe(true);
    expect(check.text).toMatch(/^SHARP EDGE CHECK PASSED \(minimum radius R0\.5\)\n {2}ok {3}no edge of this solid is sharp \(\d+ edges\)$/);
  });

  it("passes a part whose only sharp edges are a 0.2 deep groove's: too small for a round is not a failure", () => {
    const check = sharpEdgeCheck(facts(make('p = box(40, 30, 10)\np = fillet(p, 0.5, "break")\np = subtract(p, translate(box(2, 3, 12), 20.8, 0, -1))\np')).sharp, 0.5);
    expect(check.ok).toBe(true);
    expect(check.text).toMatch(/ok {3}\d+ of \d+ edges are sharp, every one a step too small for a round: the roomiest has 0\.\d+ mm of face beside it/);
  });

  it("fails that groove cut into a block whose own edges were not rounded first", () => {
    const check = sharpEdgeCheck(facts(make('p = box(40, 30, 10)\np = subtract(p, translate(box(2, 3, 12), 20.8, 0, -1))\np = fillet(p, 0.5, "break")\np')).sharp, 0.5);
    expect(check.ok).toBe(false);
    expect(check.text).toContain("BEFORE features smaller than the radius are cut into it");
  });

  it("does not fail what it could not measure", () => {
    expect(sharpEdgeCheck(null, 0.5).ok).toBe(true);
    expect(sharpEdgeCheck(null, 0.5).text).toContain("SHARP EDGE CHECK NOT DONE");
    expect(sharpEdgeCheck({ count: 9000, total: 9000, at: [], room: null }, 0.5).text).toContain("was not measured");
  });
});

describe("how it is written", () => {
  it('is a form of fillet: any other word in that place is refused', () => {
    expect(() => runScript('b = box(10, 10, 10)\nb = fillet(b, 0.5, "all")\nb')).toThrow(/the only word understood here is "break"/);
  });

  it("an edge round this small does not cost a mesh of thousands of facets", () => {
    const part = make('b = box(40, 30, 20)\nb = fillet(b, 0.5, "break")\nb');
    const tris = ops.toMesh(part).triangleCount;
    expect(tris).toBeGreaterThan(200);
    expect(tris).toBeLessThan(2500);          // (it was 6 000 before facets shorter than 0.15 mm stopped being made)
  });
});
