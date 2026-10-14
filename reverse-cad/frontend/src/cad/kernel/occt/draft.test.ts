/**
 * draft() — the mould draft angle of a drawing.
 *
 * Until 2026-10-12 this operation did NOTHING: it asked the library for a constructor that
 * this build does not have, caught the failure, and returned the shape unchanged with a
 * console warning. A relay enclosure whose sheet says (1.5°) was delivered with vertical
 * walls, and no script could have made them otherwise. These tests hold what it does now:
 * the faces that run along the pull direction are tilted about a neutral plane that can be
 * placed, a positive angle narrows the shape towards +direction, the result can be read off
 * the solid, and what cannot be drafted is said.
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
import { angleEvidence, modelFacts } from "../../model-facts";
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
const mesh = (shape: any) => ops.toMesh(shape);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const facts = (shape: any) => modelFacts(mesh(shape).topologyMap)!;
/** The extent of the solid along x at the height z (from the mesh's vertices at that height). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const widthAt = (shape: any, z: number): number => {
  const pos = mesh(shape).mesh.geometry.getAttribute("position").array as ArrayLike<number>;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    if (Math.abs(pos[i + 2]! - z) < 1e-6) { lo = Math.min(lo, pos[i]!); hi = Math.max(hi, pos[i]!); }
  }
  return hi - lo;
};
const TAN = Math.tan((1.5 * Math.PI) / 180);
/** A frustum of a rectangle a x b shrinking by 2d on each side over the height h. */
const frustum = (a: number, b: number, d: number, h: number): number => {
  const a2 = a - 2 * d, b2 = b - 2 * d;
  return (h / 6) * (a * b + a2 * b2 + (a + a2) * (b + b2));
};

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

describe("draft() tilts the walls", () => {
  it("a positive angle narrows the block towards +z, about the plane it stands on", () => {
    const part = make('b = box(52, 100, 18)\nb = draft(b, { angle: 1.5, direction: "z" })\nb');
    expect(ops.takeNotes()).toEqual([]);
    expect(widthAt(part, 0)).toBeCloseTo(52, 4);                       // the neutral plane: as built
    expect(widthAt(part, 18)).toBeCloseTo(52 - 2 * 18 * TAN, 4);       // 51.057 at the top
    expect(volume(part)).toBeCloseTo(frustum(52, 100, 18 * TAN, 18), 3);
    expect(facts(part).tilted).toEqual([{ from: "z", angleDeg: 1.5, count: 4 }]);
    expect(facts(part).planes.x).toEqual([]);                          // no wall is square to X any more
  });

  it("a negative angle widens it", () => {
    const part = make('b = box(52, 100, 18)\nb = draft(b, { angle: -1.5, direction: "z" })\nb');
    expect(ops.takeNotes()).toEqual([]);
    expect(widthAt(part, 18)).toBeCloseTo(52 + 2 * 18 * TAN, 4);
    expect(volume(part)).toBeCloseTo(frustum(52, 100, -18 * TAN, 18), 3);
  });

  it("the neutral plane is where the size holds: a shoulder 2 above the base", () => {
    const part = make('b = translate(box(46, 94, 18), 0, 0, -1)\nb = draft(b, { angle: 1.5, direction: "z", neutral: 2 })\nb');
    expect(ops.takeNotes()).toEqual([]);
    expect(widthAt(part, 17)).toBeCloseTo(46 - 2 * 15 * TAN, 4);       // narrower above the plane
    expect(widthAt(part, -1)).toBeCloseTo(46 + 2 * 3 * TAN, 4);        // wider below it: one flat wall right through
    expect(facts(part).tilted).toEqual([{ from: "z", angleDeg: 1.5, count: 4 }]);
  });

  it("a hollow drafted like its outside keeps one wall thickness", () => {
    const part = make([
      "o = translate(box(52, 100, 18), 0, 0, 2)",
      'o = draft(o, { angle: 1.5, direction: "z", neutral: 2 })',
      "c = translate(box(46, 94, 16), 0, 0, -1)",
      'c = draft(c, { angle: 1.5, direction: "z", neutral: 2 })',
      "p = subtract(o, c)",
      "p",
    ].join("\n"));
    expect(ops.takeNotes()).toEqual([]);
    // outside at the top (z = 20) and hollow at its ceiling (z = 15): both have moved in by the same slope,
    // so the wall between them is the 3 it is at the shoulder
    const outerTop = widthAt(part, 20) / 2, innerCeil = widthAt(part, 15) / 2;
    expect(outerTop).toBeCloseTo(26 - 18 * TAN, 4);
    expect(innerCeil).toBeCloseTo(23 - 13 * TAN, 4);
    expect(outerTop + 5 * TAN - innerCeil).toBeCloseTo(3, 4);          // outside at z = 15, less the hollow there
    expect(facts(part).tilted).toEqual([{ from: "z", angleDeg: 1.5, count: 8 }]);
  });

  it("a corner rounded in plan becomes a cone of that half-angle, and a top fillet still goes on after", () => {
    const part = make([
      "b = box(52, 100, 18)",
      "mid = translate(box(70, 120, 6), 0, 0, 6)",
      "b = fillet(b, 3, mid)",
      'b = draft(b, { angle: 1.5, direction: "z" })',
      "top = translate(box(70, 120, 2), 0, 0, 17)",
      "b = fillet(b, 3.5, top)",
      "b",
    ].join("\n"));
    expect(ops.takeNotes()).toEqual([]);
    const f = facts(part);
    expect(f.cones.map((c) => [c.baseRadius, c.halfAngleDeg, c.count])).toEqual([[3, 1.5, 4]]);
    expect(f.tilted).toEqual([{ from: "z", angleDeg: 1.5, count: 4 }]);
    expect(f.cylinders).toEqual([{ radius: 3.5, count: 4 }]);            // the top edge, rounded after the draft
    expect(angleEvidence(f, 1.5)).toEqual({ tilted: [{ from: "z", angleDeg: 1.5, count: 4 }], cones: 4 });
    expect(widthAt(part, 0)).toBeCloseTo(52, 4);
  });

  it("along another axis: the pull direction decides which faces are walls", () => {
    const part = make('b = box(20, 30, 40)\nb = translate(rotateY(b, 90), 0, 0, 0)\nb = draft(b, { angle: 2, direction: "x" })\nb');
    expect(ops.takeNotes()).toEqual([]);
    expect(facts(part).tilted).toEqual([{ from: "x", angleDeg: 2, count: 4 }]);
  });
});

describe("what cannot be drafted is said, not passed over", () => {
  it("a shape with no wall along the pull direction", () => {
    const before = make("s = sphere(10)\ns");
    const part = make('s = sphere(10)\ns = draft(s, { angle: 1.5, direction: "z" })\ns');
    expect(ops.takeNotes()).toEqual(["draft 1.5° along z: the shape has no face that runs along z — nothing was tilted"]);
    expect(volume(part)).toBeCloseTo(volume(before), 6);
  });

  it("an angle of nothing is nothing, and says nothing", () => {
    const part = make('b = box(10, 10, 10)\nb = draft(b, { angle: 0, direction: "z" })\nb');
    expect(ops.takeNotes()).toEqual([]);
    expect(volume(part)).toBeCloseTo(1000, 6);
  });
});

describe("tilted faces are read off any solid", () => {
  it("a 45° chamfer leans 45° from both axes it joins", () => {
    const part = make("b = box(40, 30, 20)\ntop = translate(box(50, 40, 2), 0, 0, 19)\nb = chamfer(b, 2, top)\nb");
    const t = facts(part).tilted;
    expect(t).toEqual([{ from: "x", angleDeg: 45, count: 2 }, { from: "y", angleDeg: 45, count: 2 }, { from: "z", angleDeg: 45, count: 4 }]);
  });

  it("a plain block has none", () => {
    expect(facts(make("b = box(10, 20, 30)\nb")).tilted).toEqual([]);
  });
});
