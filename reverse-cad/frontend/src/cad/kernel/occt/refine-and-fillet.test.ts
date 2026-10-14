/**
 * Two things a model built from a drawing kept getting wrong, and what the kernel now does about them.
 *
 * 1. LINES THAT ARE NOT EDGES. A boolean keeps every face of both operands apart, also where two
 *    of them are one surface: a rib fused into a wall up to its outer skin left the rib's outline
 *    drawn on the outside of the part (the Model Mania knob, 2026-10-09: its hub and three ribs,
 *    traced on the dome). Every boolean's result now has faces on one surface merged.
 *
 * 2. FILLETS. fillet(shape, r) meant "every edge", so it failed on any shape that already had a
 *    blend (the seam beside a fillet is an edge of the topology, not of the part) — and then came
 *    back at half the radius, or not rounded at all, without a word. A drawing's "2X R4" on two
 *    particular edges, or "all edges on the inside R1", could not be said at all. Now: sharp edges
 *    only; optionally only those inside a region; several radii in one operation; and what could
 *    not be rounded is noted (takeNotes), not passed over.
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
import { OcctOps } from "./ops";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let oc: any;
let ops: OcctOps;
let kernel: Parameters<typeof build>[1];

const volume = (shape: unknown): number => {
  const gp = new oc.GProp_GProps_1();
  try {
    oc.BRepGProp.VolumeProperties_1(shape, gp, false, false, false);
    return gp.Mass() as number;
  } finally {
    gp.delete();
  }
};
const make = (script: string) => build(runScript(script).node as CadNode, kernel);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const faces = (shape: any): number => ops.toMesh(shape).topologyMap.faces.length;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sharpEdges = (shape: any): number => (ops as any).edgesWithSharpness(shape).filter((e: { sharp: boolean }) => e.sharp).length;

/** What rounding a straight edge of length `len` at radius r takes off. */
const sliver = (r: number, len: number): number => r * r * (1 - Math.PI / 4) * len;
/** ...and what two such slivers at right angles share where they cross. */
const crossing = (r: number): number => r ** 3 * (2 - Math.PI / 2 - 1 / 3);
/** What rounding the circular end edge of a cylinder of radius R takes off, at radius r. */
const ring = (R: number, r: number): number => 2 * Math.PI * (r * r * (R - r / 2) - (Math.PI * r * r / 4) * (R - r) - r ** 3 / 3);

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

describe("faces that lie on one surface are one face", () => {
  it("pieces stacked on each other leave no line at the join", () => {
    const tower = make("a = box(20, 20, 5)\nb = translate(box(20, 20, 5), 0, 0, 5)\nt = union(a, b)\nt");
    expect(faces(tower)).toBe(6);                                       // a 20 x 20 x 10 block, not two with a seam round them
    expect(volume(tower)).toBeCloseTo(20 * 20 * 10, 6);
  });

  it("a rib fused into a wall up to its outer face leaves no outline on the outside", () => {
    // the wall's top face is the outside; the rib comes up through it from below and ends flush
    const part = make("wall = box(40, 40, 4)\nrib = translate(box(20, 4, 10), 0, 0, -6)\np = union(wall, rib)\np");
    expect(faces(part)).toBe(11);                                       // top 1, sides 4, underside 1, rib 4 + its end: no patch on the top
    expect(volume(part)).toBeCloseTo(40 * 40 * 4 + 20 * 4 * 6, 6);
  });

  it("a cut that ends level with a face next to it leaves one face there", () => {
    const part = make("a = box(30, 20, 10)\nstep = translate(box(10, 20, 5), 10, 0, 5)\np = subtract(a, step)\nfill = translate(box(10, 20, 5), 10, 0, 5)\np = union(p, fill)\np");
    expect(faces(part)).toBe(6);                                        // cut out and put back: the block again
  });
});

describe("fillet() rounds the SHARP edges", () => {
  it("leaves a blend that is already there alone, instead of failing on its seam", () => {
    // the top edge first; then "all edges": only the bottom one is still sharp
    const part = make("c = cylinder(20, 10)\ntop = translate(box(30, 30, 4), 0, 0, 18)\nc = fillet(c, 2, top)\nc = fillet(c, 1)\nc");
    expect(ops.takeNotes()).toEqual([]);
    expect(volume(part)).toBeCloseTo(Math.PI * 100 * 20 - ring(10, 2) - ring(10, 1), 1);
    expect(sharpEdges(part)).toBe(0);
  });

  it("with a region, only the edges inside it: a block's four top edges", () => {
    const part = make("b = box(40, 30, 20)\ntop = translate(box(50, 40, 2), 0, 0, 19)\nb = fillet(b, 3, top)\nb");
    expect(ops.takeNotes()).toEqual([]);
    expect(volume(part)).toBeCloseTo(40 * 30 * 20 - sliver(3, 2 * 40 + 2 * 30) + 4 * crossing(3), 1);
    expect(sharpEdges(part)).toBe(4 + 4 + 4);                           // the four uprights, the base, and the crease where two rounds meet over each upright
  });

  it("several radii in ONE operation: an edge inside a later region takes that region's radius", () => {
    const all3 = volume(make("b = box(40, 30, 20)\ntop = translate(box(50, 40, 2), 0, 0, 19)\nb = fillet(b, 3, top)\nb"));
    const all1 = volume(make("b = box(40, 30, 20)\ntop = translate(box(50, 40, 2), 0, 0, 19)\nb = fillet(b, 1, top)\nb"));
    const mixed = make("b = box(40, 30, 20)\ntop = translate(box(50, 40, 2), 0, 0, 19)\nfront = translate(box(50, 4, 4), 0, -15, 18)\nb = fillet(b, 3, top, 1, front)\nb");
    expect(ops.takeNotes()).toEqual([]);
    // the front edge (40 long) is R1, the other three R3
    expect(volume(mixed)).toBeGreaterThan(all3);
    expect(volume(mixed)).toBeLessThan(all1);
    // (the two back corners are where two R3 rounds cross; at the front an R3 crosses the R1, which is under 1 mm3)
    const expected = 40 * 30 * 20 - sliver(3, 40 + 2 * 30) - sliver(1, 40) + 2 * crossing(3);
    expect(volume(mixed) - expected).toBeGreaterThan(0);
    expect(volume(mixed) - expected).toBeLessThan(1.5);
  });

  it("says so when a region holds no sharp edge", () => {
    const part = make("b = box(10, 10, 10)\nnowhere = translate(box(2, 2, 2), 50, 50, 50)\nb = fillet(b, 1, nowhere)\nb");
    expect(volume(part)).toBeCloseTo(1000, 6);
    expect(ops.takeNotes()).toEqual(["fillet R1: no sharp edge inside the region given — nothing was done"]);
  });

  it("never rounds at another radius in silence: what did not fit is noted", () => {
    // R6 on every edge of a 10 mm cube cannot be (two of them would need 12)
    const part = make("b = box(10, 10, 10)\nb = fillet(b, 6)\nb");
    const notes = ops.takeNotes();
    expect(notes.length).toBe(1);
    expect(notes[0]).toMatch(/^fillet R6: /);
    expect(notes[0]).toBe("fillet R6: not possible on every edge of this shape — all its edges were rounded at R3 instead");
    expect(sharpEdges(part)).toBe(0);                                   // the last resort rounds every edge alike, never four of twelve
    expect(volume(part)).toBeGreaterThan(0);
    expect(ops.takeNotes()).toEqual([]);                                // handed over once
  }, 30_000);
});

describe("the language", () => {
  it("fillet(shape, r, region, r2, region2): the regions are part of the feature", () => {
    const { node } = runScript("b = box(10, 10, 10)\nr1 = box(20, 20, 2)\nr2 = box(2, 20, 2)\nb = fillet(b, 2, r1, 1, r2)\nb");
    const f = node as Extract<CadNode, { type: "fillet" }>;
    expect(f.type).toBe("fillet");
    expect(f.radius).toBe(2);
    expect(f.within?.type).toBe("box");
    expect(f.also?.map((a) => a.radius)).toEqual([1]);
    expect(f.also?.[0]?.within.type).toBe("box");
  });

  it("a radius without its region is a mistake, and is called one", () => {
    expect(() => runScript("b = box(10, 10, 10)\nr1 = box(20, 20, 2)\nb = fillet(b, 2, r1, 1)\nb")).toThrow(/every further radius needs its region/);
  });
});
