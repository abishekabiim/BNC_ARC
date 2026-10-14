/**
 * DIRECT EDITS of a solid — offset(part, distance, where, at[, carry]).
 *
 * The user's question (2026-10-13): "can we edit STP directly based on mismatches identified".
 * An imported STEP has no history: where a drawing says it differs, the solid itself is edited —
 * a flat face moved (with the rounds that blend into it), the part stretched or shortened where
 * its cross-section is constant, a round hole or pin given another radius. Each edit is exact
 * where the part's walls run along the axis, says so where they do not, and throws rather than
 * guess when the solid does not have what it names.
 *
 * Runs against the real OCCT kernel.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { build } from "../../evaluate";
import { runScript } from "../../executor";
import type { CadNode } from "../../dsl";
import { modelFacts } from "../../model-facts";
import { provideImportedSolid } from "../../imported-solids";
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
const topo = (shape: any) => ops.toMesh(shape).topologyMap;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const facts = (shape: any) => modelFacts(topo(shape))!;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const size = (shape: any) => {
  const b = topo(shape).bodies[0]!.bbox;
  return { x: [b.xMin, b.xMax], y: [b.yMin, b.yMax], z: [b.zMin, b.zMax] };
};
/** To two decimals (and never -0). */
const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
const near = (a: number, b: number, tol = 1e-3) => expect(Math.abs(a - b)).toBeLessThan(tol);

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const occtNode = require.resolve("opencascade.js/dist/node.js");
  const init = (await import(/* @vite-ignore */ pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<unknown>;
  oc = await init({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ops = new OcctOps(oc as any);
  kernel = ops as unknown as Parameters<typeof build>[1];
}, 180_000);

// (a part read back from a STEP file and edited three ways takes longer than the default five seconds)
vi.setConfig({ testTimeout: 120_000 });

beforeEach(() => { ops.takeNotes(); });

const BLOCK = "b = box(40, 30, 20)\n";
/** A base 40 x 30 x 10 with a 20 x 20 boss on it, to Z 20: a shoulder at Z 10. */
const STEPPED = "base = box(40, 30, 10)\nboss = translate(box(20, 20, 12), 0, 0, 8)\np = union(base, boss)\n";
/** A block with a 20 x 16 pocket 8 deep (floor at Z 12), the floor's edges rounded R2. */
const POCKET =
  "b = box(40, 30, 20)\np = subtract(b, translate(box(20, 16, 10), 0, 0, 12))\n" +
  "p = fillet(p, 2, translate(box(22, 18, 1), 0, 0, 11.5))\n";
/** The stepped part with the boss's top edges rounded R2. */
const ROUNDED_BOSS = STEPPED + "p = fillet(p, 2, translate(box(22, 22, 1), 0, 0, 19.5))\n";

describe("offset(part, d, axis, at): a flat face is moved", () => {
  it("out of the solid adds what it sweeps, into it takes that out — whichever end it is", () => {
    near(volume(make(BLOCK + 'offset(b, 2, "z", 20)')), 40 * 30 * 22);
    near(volume(make(BLOCK + 'offset(b, -2, "z", 20)')), 40 * 30 * 18);
    const wider = make(BLOCK + 'offset(b, 3, "x", 20)');
    expect(size(wider).x.map(r2)).toEqual([-20, 23]);
    // the face at X -20 moved to -17: it faces -X, so +3 is INTO the solid
    const narrower = make(BLOCK + 'offset(b, 3, "x", -20)');
    expect(size(narrower).x.map(r2)).toEqual([-17, 20]);
    near(volume(narrower), 37 * 30 * 20);
    expect(size(make(BLOCK + 'offset(b, -3, "x", -20)')).x.map(r2)).toEqual([-23, 20]);
    expect(ops.takeNotes()).toEqual([]);
  });

  it("only that face moves: a shoulder goes up or down and the boss above it ends where it did", () => {
    const up = make(STEPPED + 'offset(p, 2, "z", 10)');
    near(volume(up), 40 * 30 * 12 + 20 * 20 * 8);
    expect(facts(up).planes.z).toEqual([0, 12, 20]);
    const down = make(STEPPED + 'offset(p, -2, "z", 10)');
    near(volume(down), 40 * 30 * 8 + 20 * 20 * 12);
    expect(facts(down).planes.z).toEqual([0, 8, 20]);
  });

  it("a wall of a slot: the face that looks at the slot moves into its own material, and the slot is wider", () => {
    const slotted = BLOCK + "p = subtract(b, translate(box(10, 40, 12), 0, 0, 8))\n";
    expect(facts(make(slotted + "p")).planes.x).toEqual([-20, -5, 5, 20]);
    const wider = make(slotted + 'offset(p, 1, "x", 5)');
    expect(facts(wider).planes.x).toEqual([-20, -5, 6, 20]);
    near(volume(wider), 40 * 30 * 20 - 11 * 30 * 12);
  });

  it("a pocket floor goes deeper WITH its fillets: the rounds are still R2, and nothing is left where the floor was", () => {
    const before = make(POCKET + "p");
    const rounds = facts(before).cylinders.find((c) => c.radius === 2)!.count;
    expect(rounds).toBe(4);
    const deeper = make(POCKET + 'offset(p, -2, "z", 12)');
    const f = facts(deeper);
    expect(f.planes.z).toEqual([0, 10, 20]);
    expect(f.cylinders.find((c) => c.radius === 2)?.count).toBe(4);
    // the pocket's walls are upright: exactly its footprint times the 2 mm
    near(volume(deeper), volume(before) - 20 * 16 * 2, 0.01);
    expect(f.faceCount).toBe(facts(before).faceCount);
    const shallower = make(POCKET + 'offset(p, 3, "z", 12)');
    expect(facts(shallower).planes.z).toEqual([0, 15, 20]);
    near(volume(shallower), volume(before) + 20 * 16 * 3, 0.01);
    expect(facts(shallower).cylinders.find((c) => c.radius === 2)?.count).toBe(4);
    expect(ops.takeNotes()).toEqual([]);
  });

  it("a boss with a rounded top grows and shrinks with its round-over", () => {
    const before = make(ROUNDED_BOSS + "p");
    const rounds = facts(before).cylinders.find((c) => c.radius === 2)!.count;
    expect(rounds).toBe(4);
    const taller = make(ROUNDED_BOSS + 'offset(p, 3, "z", 20)');
    expect(facts(taller).planes.z).toEqual([0, 10, 23]);
    near(volume(taller), volume(before) + 20 * 20 * 3, 0.01);
    expect(facts(taller).cylinders.find((c) => c.radius === 2)?.count).toBe(4);
    expect(facts(taller).faceCount).toBe(facts(before).faceCount);
    const shorter = make(ROUNDED_BOSS + 'offset(p, -3, "z", 20)');
    expect(facts(shorter).planes.z).toEqual([0, 10, 17]);
    near(volume(shorter), volume(before) - 20 * 20 * 3, 0.01);
    expect(facts(shorter).cylinders.find((c) => c.radius === 2)?.count).toBe(4);
    expect(ops.takeNotes()).toEqual([]);
  });

  it("the top of a drafted block moved down is the block cut there — no sliver left standing outside the old top", () => {
    const drafted = BLOCK + "p = draft(b, { angle: 3 })\n";
    const lower = make(drafted + 'offset(p, -2, "z", 20)');
    const cutAt18 = make(drafted + "intersect(p, box(60, 60, 18))");
    near(volume(lower), volume(cutAt18), 0.01);
    expect(facts(lower).faceCount).toBe(6);
    expect(facts(lower).planes.z).toEqual([0, 18]);
  });

  it("where something stands on the face AND a wall beside it leans away, the face is moved by its own outline - and a note says what that leaves", () => {
    // a drafted base with a boss on it: the shoulder cannot be cut away as a layer (the boss stands on it)
    const part = "b = draft(box(40, 30, 10), { angle: 3 })\nboss = translate(box(10, 10, 12), 0, 0, 8)\np = union(b, boss)\n";
    const lower = make(part + 'offset(p, -2, "z", 10)');
    expect(facts(lower).planes.z).toEqual([0, 8, 20]);
    const notes = ops.takeNotes();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/a wall beside the face at Z 10 leans away from it, and something stands on the face.*leaves a thin collar/s);
    // moved OUT, the same face needs no note: the walls are simply continued
    make(part + 'offset(p, 2, "z", 10)');
    expect(ops.takeNotes()).toEqual([]);
  });

  it("a position the solid has no flat face at is an error that lists the ones it has", () => {
    expect(() => make(BLOCK + 'offset(b, 1, "z", 7)')).toThrow(/no flat face square to Z at 7.*are at 0, 20/s);
    expect(() => make('s = sphere(10)\noffset(s, 1, "z", 10)')).toThrow(/no flat face square to Z at all/);
  });
});

describe('offset(part, d, axis, at, "above" | "below"): the part is stretched, or shortened', () => {
  /** 40 x 30 x 60 with a Ø6 hole across it along X at Z 50. */
  const DRILLED = "b = box(40, 30, 60)\nh = translate(rotateY(cylinder(50, 3, 3), 90), -25, 0, 50)\np = subtract(b, h)\n";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const holeZ = (shape: any) => {
    const f = topo(shape).faces.find((x) => x.surfaceParams?.type === "cylinder")!;
    return Math.round((f.surfaceParams as { axisOrigin: { z: number } }).axisOrigin.z * 1000) / 1000;
  };

  it("longer: everything above the cut moves, and the gap is the cross-section at the cut", () => {
    const before = make(DRILLED + "p");
    expect(holeZ(before)).toBe(50);
    const longer = make(DRILLED + 'offset(p, 5, "z", 30, "above")');
    expect(size(longer).z.map(r2)).toEqual([0, 65]);
    expect(holeZ(longer)).toBe(55);
    near(volume(longer), volume(before) + 40 * 30 * 5, 0.01);
    // one solid with the same faces: no line is left where it was cut
    expect(facts(longer).faceCount).toBe(facts(before).faceCount);
    expect(ops.takeNotes()).toEqual([]);
  });

  it("shorter: what the moved side now covers is taken out", () => {
    const before = make(DRILLED + "p");
    const shorter = make(DRILLED + 'offset(p, -5, "z", 30, "above")');
    expect(size(shorter).z.map(r2)).toEqual([0, 55]);
    expect(holeZ(shorter)).toBe(45);
    near(volume(shorter), volume(before) - 40 * 30 * 5, 0.01);
    expect(facts(shorter).faceCount).toBe(facts(before).faceCount);
    expect(ops.takeNotes()).toEqual([]);
  });

  it('"below" moves the other side: the hole stays where it is and the foot goes down', () => {
    const longer = make(DRILLED + 'offset(p, -5, "z", 30, "below")');
    expect(size(longer).z.map(r2)).toEqual([-5, 60]);
    expect(holeZ(longer)).toBe(50);
    const shorter = make(DRILLED + 'offset(p, 5, "z", 30, "below")');
    expect(size(shorter).z.map(r2)).toEqual([5, 60]);
  });

  it("a part with every edge rounded keeps its rounds: the ends move as they are", () => {
    const rounded = "b = box(40, 30, 60)\np = fillet(b, 3)\n";
    const before = make(rounded + "p");
    const longer = make(rounded + 'offset(p, 4, "z", 30, "above")');
    // the cross-section in the middle: the rectangle less its four rounded corners
    near(volume(longer), volume(before) + (40 * 30 - (4 - Math.PI) * 9) * 4, 0.02);
    expect(facts(longer).faceCount).toBe(facts(before).faceCount);
    expect(facts(longer).sharp?.count).toBe(0);
    expect(ops.takeNotes()).toEqual([]);
  });

  it("shortened where the cross-section changes, the two ends meet with a step — and a note says so", () => {
    const drafted = "b = box(40, 30, 60)\np = draft(b, { angle: 3 })\n";
    const shorter = make(drafted + 'offset(p, -10, "z", 30, "above")');
    expect(size(shorter).z.map(r2)).toEqual([0, 50]);
    const notes = ops.takeNotes();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/cross-section is not the same.*a step is left/s);
    // lengthened, the same part has no step: the gap is filled with the section at the cut
    make(drafted + 'offset(p, 10, "z", 30, "above")');
    expect(ops.takeNotes()).toEqual([]);
  });

  it("a cut outside the solid is an error", () => {
    expect(() => make(BLOCK + 'offset(b, 2, "z", 25, "above")')).toThrow(/no material above Z 25/);
    expect(() => make(BLOCK + 'offset(b, 2, "z", 0, "above")')).toThrow(/nothing on the other side/);
  });
});

describe('offset(part, d, "r", radius): a round hole or pin gets another radius', () => {
  const PLATE = "b = box(40, 30, 8)\n";
  const through = PLATE + "p = subtract(b, translate(cylinder(12, 3, 3), 0, 0, -2))\n";
  const blind = "b = box(40, 30, 12)\np = subtract(b, translate(cylinder(10, 3, 3), 0, 0, 7))\n";
  const pin = PLATE + "p = union(b, translate(cylinder(12, 4, 4), 0, 0, 6))\n";

  it("a through hole: wider is cut wider, narrower is filled and cut again", () => {
    near(volume(make(through + 'offset(p, 0.5, "r", 3)')), 40 * 30 * 8 - Math.PI * 3.5 ** 2 * 8, 0.01);
    const narrower = make(through + 'offset(p, -0.5, "r", 3)');
    near(volume(narrower), 40 * 30 * 8 - Math.PI * 2.5 ** 2 * 8, 0.01);
    expect(facts(narrower).cylinders).toEqual([{ radius: 2.5, count: 1 }]);
    expect(facts(narrower).faceCount).toBe(7);
  });

  it("a blind hole keeps its depth", () => {
    near(volume(make(blind + 'offset(p, 1, "r", 3)')), 40 * 30 * 12 - Math.PI * 16 * 5, 0.01);
    const narrower = make(blind + 'offset(p, -1, "r", 3)');
    near(volume(narrower), 40 * 30 * 12 - Math.PI * 4 * 5, 0.01);
    expect(facts(narrower).planes.z).toEqual([0, 7, 12]);
  });

  it("a pin is clad, or turned down, over its own length", () => {
    const thicker = make(pin + 'offset(p, 1, "r", 4)');
    near(volume(thicker), 40 * 30 * 8 + Math.PI * 25 * 10, 0.01);
    const thinner = make(pin + 'offset(p, -1, "r", 4)');
    near(volume(thinner), 40 * 30 * 8 + Math.PI * 9 * 10, 0.01);
    expect(facts(thinner).cylinders).toEqual([{ radius: 3, count: 1 }]);
    expect(facts(thinner).planes.z).toEqual([0, 8, 18]);
  });

  it("every hole of that radius, and no other", () => {
    const three = PLATE +
      "p = subtract(b, translate(cylinder(12, 3, 3), -10, 0, -2))\n" +
      "p = subtract(p, translate(cylinder(12, 3, 3), 10, 0, -2))\n" +
      "p = subtract(p, translate(cylinder(12, 2, 2), 0, 8, -2))\n";
    const out = make(three + 'offset(p, 0.25, "r", 3)');
    expect(facts(out).cylinders).toEqual([{ radius: 3.25, count: 2 }, { radius: 2, count: 1 }]);
    near(volume(out), 40 * 30 * 8 - 2 * Math.PI * 3.25 ** 2 * 8 - Math.PI * 4 * 8, 0.01);
  });

  it("a round that is not a full turn — a fillet, a slot end — is not a hole: an error says what the solid has", () => {
    expect(() => make(BLOCK + 'p = fillet(b, 3)\noffset(p, 1, "r", 3)')).toThrow(/no full round face.*none going all the way round/s);
    expect(() => make(through + 'offset(p, 1, "r", 5)')).toThrow(/no full round face \(a hole, a pin\) of radius 5.*R3/s);
    expect(() => make(through + 'offset(p, -3, "r", 3)')).toThrow(/leaves no radius/);
  });
});

describe("the solid's size, measured on its surfaces", () => {
  it("is exact where the part ends in a curve - which its triangles fall short of - and is only worked out when asked for", () => {
    const capsule = make(
      "c = translate(rotateY(cylinder(40, 10, 10), 90), -20, 0, 0)\np = union(c, translate(sphere(10), -20, 0, 0))\n" +
      "p = union(p, translate(sphere(10), 20, 0, 0))\np",
    );
    expect(topo(capsule).exactBox).toBeUndefined();
    ops.exactBoxNext = true;
    let exact;
    try { exact = topo(capsule).exactBox!; } finally { ops.exactBoxNext = false; }
    near(exact.xMin, -30, 1e-6); near(exact.xMax, 30, 1e-6);
    near(exact.zMin, -10, 1e-6); near(exact.zMax, 10, 1e-6);
    // the triangles: every corner of them is ON the ball, so between two corners they are inside it
    const pos = ops.toMesh(capsule).mesh.geometry.getAttribute("position").array as ArrayLike<number>;
    let far = -Infinity;
    for (let i = 0; i < pos.length; i += 3) far = Math.max(far, pos[i]!);
    expect(far).toBeLessThan(30);
    expect(far).toBeGreaterThan(29.9);
  });
});

describe("the script's word for it", () => {
  it("offset(part, d) is still every face of the solid; a place makes it a direct edit", () => {
    expect(runScript(BLOCK + "offset(b, 1)").node).toMatchObject({ type: "offset", distance: 1 });
    expect((runScript(BLOCK + "offset(b, 1)").node as { where?: string }).where).toBeUndefined();
    expect(runScript(BLOCK + 'offset(b, 1, "z", 20)').node).toMatchObject({ type: "offset", distance: 1, where: "z", at: 20 });
    expect(runScript(BLOCK + 'offset(b, 1, "z", 10, "above")').node).toMatchObject({ where: "z", at: 10, carry: "above" });
    expect(runScript(BLOCK + 'offset(b, 0.5, "r", 3)').node).toMatchObject({ where: "r", at: 3 });
  });

  it("refuses a place it cannot read, rather than editing somewhere else", () => {
    expect(() => runScript(BLOCK + 'offset(b, 1, "top", 20)')).toThrow(/where is "x", "y" or "z".*or "r"/s);
    expect(() => runScript(BLOCK + 'offset(b, 1, "z")')).toThrow(/at/);
    expect(() => runScript(BLOCK + 'offset(b, 1, "z", 20, "up")')).toThrow(/carry is "above" or "below"/);
    expect(() => runScript(BLOCK + 'offset(b, 1, "r", 3, "above")')).toThrow(/takes no fifth argument/);
  });
});

describe("a piece kept from an imported STEP is edited as it is", () => {
  it("its faces move, it is stretched, its holes are resized — the file's geometry is what the edit starts from", () => {
    // a part as a STEP file would hold it: no script behind it
    const source = make(
      "b = box(40, 30, 20)\np = fillet(b, 2)\np = subtract(p, translate(cylinder(30, 3, 3), 8, 0, -5))\np",
    );
    const key = "d1ec7ed17ab1e000";
    provideImportedSolid(key, ops.toStep(source));
    const kept = `solid1 = box(40, 30, 20, "imported:${key}")\n`;
    const asImported = make(kept + "solid1");
    near(volume(asImported), volume(source), 0.01);
    const before = facts(asImported);

    const taller = make(kept + 'offset(solid1, 1.5, "z", 20)');
    near(volume(taller), volume(source) + (40 * 30 - (4 - Math.PI) * 4 - Math.PI * 9) * 1.5, 0.05);
    expect(size(taller).z.map(r2)).toEqual([0, 21.5]);
    expect(facts(taller).sharp?.count).toBe(before.sharp?.count);

    const longer = make(kept + 'offset(solid1, -5, "x", -8, "below")');
    expect(size(longer).x.map(r2)).toEqual([-25, 20]);
    near(volume(longer), volume(source) + (30 * 20 - (4 - Math.PI) * 4) * 5, 0.05);

    const bored = make(kept + 'offset(solid1, 0.5, "r", 3)');
    near(volume(bored), volume(source) - Math.PI * (3.5 ** 2 - 9) * 20, 0.05);
    expect(facts(bored).cylinders.some((c) => c.radius === 3.5)).toBe(true);
    expect(ops.takeNotes()).toEqual([]);
  });
});
