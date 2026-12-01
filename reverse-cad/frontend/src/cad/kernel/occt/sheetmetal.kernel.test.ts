/**
 * Sheet-metal parts against the real kernel: the folded part is one solid of the right volume (its
 * cross-section is straight runs plus ring sectors, times the width), its flat blank is the flat
 * pattern's area times the thickness, and a formed feature adds metal without opening the sheet.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { build } from "../../evaluate";
import { runScript } from "../../executor";
import { OcctOps } from "./ops";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let oc: any;
let kernel: Parameters<typeof build>[1];

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const occtNode = require.resolve("opencascade.js/dist/node.js");
  const init = (await import(/* @vite-ignore */ pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<unknown>;
  oc = await init({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  kernel = new OcctOps(oc as any) as unknown as Parameters<typeof build>[1];
}, 180_000);

const volume = (shape: unknown): number => {
  const gp = new oc.GProp_GProps_1();
  try { oc.BRepGProp.VolumeProperties_1(shape, gp, false, false, false); return gp.Mass() as number; } finally { gp.delete(); }
};
const solids = (shape: unknown): number => {
  let n = 0;
  const ex = new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_SOLID, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  for (; ex.More(); ex.Next()) n++;
  ex.delete();
  return n;
};

const T = 2, R = 2, W = 40, K = 0.38;
// L bracket, outside 50 x 60: straight runs 46 and 56, one 90 degree bend between radii R and R + T
const L_AREA = T * (46 + 56) + (Math.PI / 2) * (((R + T) ** 2 - R ** 2) / 2);

describe("sheet-metal parts in the kernel", () => {
  it("a bent profile is one solid of the right volume", () => {
    const { node } = runScript(`sm = sheet(${T}, ${R}, ${K})\nsm.profile([[0, 50], [0, 0], [60, 0]], ${W})\nsm.solid()`);
    const shape = build(node, kernel);
    expect(solids(shape)).toBe(1);
    expect(volume(shape)).toBeCloseTo(L_AREA * W, 3);
  });

  it("a corner with its own radius bends at that radius", () => {
    const { node } = runScript(`sm = sheet(${T}, ${R}, ${K})
sm.profile([[0, 50], [0, 0, 10], [60, 0]], ${W})
sm.solid()`);
    const area = T * (38 + 48) + (Math.PI / 4) * ((10 + T) ** 2 - 10 ** 2);
    expect(volume(build(node, kernel))).toBeCloseTo(area * W, 3);
  });

  it("its holes and slots go through the face they are on", () => {
    const { node } = runScript(`sm = sheet(${T}, ${R}, ${K})\nsm.profile([[0, 50], [0, 0], [60, 0]], ${W})
sm.hole(1, 30, 0, 8)
sm.slot(0, 25, 0, 20, 6, 90)
sm.cutout(1, 48, 10, 10, 6)
sm.solid()`);
    const slotArea = 14 * 6 + Math.PI * 9;
    const expected = L_AREA * W - T * (Math.PI * 16 + slotArea + 60);
    expect(volume(build(node, kernel))).toBeCloseTo(expected, 2);
  });

  it("with the metal on the other side the same polyline is the inside of the part", () => {
    const { node } = runScript(`sm = sheet(${T}, ${R}, ${K})\nsm.profile([[0, 50], [0, 0], [60, 0]], ${W}, "right")\nsm.hole(1, 30, 0, 8)\nsm.solid()`);
    const area = T * (48 + 58) + (Math.PI / 2) * (((R + T) ** 2 - R ** 2) / 2);
    expect(volume(build(node, kernel))).toBeCloseTo(area * W - T * Math.PI * 16, 2);
  });

  it("the flat blank holds the same metal at K = 0.5, less the scored bend line", () => {
    const { sheets } = runScript(`sm = sheet(${T}, ${R}, 0.5)\nsm.profile([[0, 50], [0, 0], [60, 0]], ${W})\nsm.hole(1, 30, 0, 8)\nsm.solid()`);
    const flat = build(sheets[0]!.flatNode!, kernel);
    expect(solids(flat)).toBe(1);
    const scored = 0.6 * Math.min(0.2, T * 0.12) * W;          // the light bend-line groove
    expect(volume(flat)).toBeCloseTo(L_AREA * W - T * Math.PI * 16 - scored, 0);
  });

  it("a Z section with a hole on each face", () => {
    const { node, sheets } = runScript(`sm = sheet(1.5, 1.5, 0.4)\nsm.profile([[0, 0], [30, 0], [30, 40], [60, 40]], 50)
sm.hole(0, 12, 10, 5)
sm.hole(1, 20, 0, 6)
sm.hole(2, 18, -10, 5)
sm.solid()`);
    const shape = build(node, kernel);
    expect(solids(shape)).toBe(1);
    expect(volume(shape)).toBeGreaterThan(0);
    expect(sheets[0]!.flat!.circles).toHaveLength(3);
  });

  it("an emboss moves metal out of the face (none is added) and keeps the sheet one solid", () => {
    const plain = runScript(`sm = sheet(${T}, ${R}, ${K})\nsm.profile([[0, 50], [0, 0], [60, 0]], ${W})\nsm.solid()`);
    const embossed = runScript(`sm = sheet(${T}, ${R}, ${K})\nsm.profile([[0, 50], [0, 0], [60, 0]], ${W})\nsm.emboss(1, 35, 0, 16, 4)\nsm.solid()`);
    const a = build(plain.node, kernel), b = build(embossed.node, kernel);
    expect(solids(b)).toBe(1);
    // pressed, not added: the wall keeps its thickness, so the metal is the same
    expect(volume(b)).toBeCloseTo(volume(a), 3);
    // and it stands 4 out of the bottom leg's outer face (z = 0, the metal above it)
    const box = new oc.Bnd_Box_1();
    oc.BRepBndLib.Add(b, box, false);
    expect(box.CornerMin().Z()).toBeCloseTo(-4, 1);
    box.delete();
    expect(embossed.sheets[0]!.unfoldable).toBe(false);
  });

  it("the tray builds as before", () => {
    const { node, sheets } = runScript(`sm = sheet(1.5)\nsm.base(120, 80)\nsm.flange("x+", 20)\nsm.flange("y-", 15)\nsm.hole(0, 0, 6)\nsm.solid()`);
    expect(solids(build(node, kernel))).toBe(1);
    expect(solids(build(sheets[0]!.flatNode!, kernel))).toBe(1);
  });
});
