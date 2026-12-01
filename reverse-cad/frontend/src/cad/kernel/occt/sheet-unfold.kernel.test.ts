/**
 * Sheet metal read from the solid (sheet-unfold.ts) against the real kernel: every class is told apart,
 * and the flat pattern unrolled from the faces is the one the bend table gives for the same part.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { build } from "../../evaluate";
import { runScript } from "../../executor";
import { flatSolidOf, placedFlatSolid, readSheetMetal } from "../../sheet-unfold";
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

const read = (script: string, k = 0.44) => {
  const run = runScript(script);
  const { topologyMap } = ops.toMesh(build(run.node, kernel) as never);
  return { geo: readSheetMetal(topologyMap, { kFactor: k }), table: run.sheets[0]?.flat ?? null };
};
const ends = (v: number[], L: number) => v.map((x) => Math.min(x, L - x)).sort((a, b) => a - b);

describe("sheet metal read from the solid", () => {
  it("an L bracket: bent, and unrolled to the bend table's flat pattern", () => {
    const { geo, table } = read(`sm = sheet(2, 2, 0.44)\nsm.profile([[0, 50], [0, 0], [60, 0]], 40)\nsm.hole(1, 30, 0, 8)\nsm.hole(0, 25, 0, 6)\nsm.solid()`);
    expect(geo.class).toBe("bent");
    expect(geo.thickness).toBeCloseTo(2, 3);
    const f = geo.flat!;
    expect(Math.max(f.length, f.width)).toBeCloseTo(table!.length, 2);
    expect(Math.min(f.length, f.width)).toBeCloseTo(40, 2);
    expect(f.bends).toHaveLength(1);
    expect(f.bends[0]!.angle).toBeCloseTo(90, 1);
    expect(f.bends[0]!.radius).toBeCloseTo(2, 3);
    expect(f.bends[0]!.ba).toBeCloseTo(table!.bends[0]!.ba, 3);
    expect(f.circles).toHaveLength(2);
    // the holes and the bend line sit where the bend table puts them (from either end)
    expect(ends(f.circles.map((c) => c.x), f.length)).toEqual(ends(table!.circles.map((c) => c.x), table!.length).map((v) => expect.closeTo(v, 2)));
    expect(Math.min(f.bends[0]!.x1, f.length - f.bends[0]!.x1)).toBeCloseTo(Math.min(table!.bends[0]!.x1, table!.length - table!.bends[0]!.x1), 2);
  });

  it("an omega band with an R30 loop and R2 ears unrolls to the bend table's length", () => {
    const { geo, table } = read(`sm = sheet(2, 2, 0.44)\nsm.profile([[-60, 0], [-32, 0, 2], [-32, 40, 30], [32, 40, 30], [32, 0, 2], [60, 0]], 45, "right")\nsm.hole(0, 12, 0, 7)\nband = sm.solid()\nsubtract(band, translate(box(10, 20, 20), 0, 0, 30))`);
    expect(geo.class).toBe("bent");
    expect(Math.max(geo.flat!.length, geo.flat!.width)).toBeCloseTo(table!.length, 1);
    // the two quarter turns of the loop are one face in the solid: one 180 degree bend
    expect(geo.flat!.bends.map((b) => `${Math.round(b.angle)} R${Math.round(b.radius)}`).sort()).toEqual(["180 R30", "90 R2", "90 R2"]);
    expect(geo.flat!.cutouts).toHaveLength(1);                     // the window cut through the loop after it was bent
  });

  it("a hinge knuckle curled 300° from three 100° arcs about one centre is ONE 300° bend per knuckle", () => {
    // the stored steel hinge (BNC Motors drawing): its curl is three RK corners round one centre, and a gap cut
    // through it after bending leaves two knuckles; the drawing calls each out as one "∠300°"
    const { geo } = read([
      "sm = sheet(2.5, 2.5, 0.32)",
      "sm.profile([[35, 63], [45, 63, 2.5], [45, 18.5, 2.5], [31, 18.5, 2], [31, 7.5, 2], [22.5, 7.5, 2], [22.5, 0, 2], [-5.970, 0, 2.5], [-3.897, 11.760, 2.5], [7.324, 7.676, 2.5], [4.339, 2.505]], 75, \"right\")",
      "part = sm.solid()",
      "subtract(part, translate(box(23, 27, 14), 3.5, 0, -1))",
    ].join("\n"), 0.32);
    // the curl is built as ONE arc: no sliver of flat between its corners (they were 0.02 mm wide, and drew three
    // lines across the knuckle), one inside and one outside face per knuckle
    {
      const run = runScript([
        "sm = sheet(2.5, 2.5, 0.32)",
        "sm.profile([[35, 63], [45, 63, 2.5], [45, 18.5, 2.5], [31, 18.5, 2], [31, 7.5, 2], [22.5, 7.5, 2], [22.5, 0, 2], [-5.970, 0, 2.5], [-3.897, 11.760, 2.5], [7.324, 7.676, 2.5], [4.339, 2.505]], 75, \"right\")",
        "sm.solid()",
      ].join("\n"));
      const { topologyMap } = ops.toMesh(build(run.node, kernel) as never);
      const curl = topologyMap.faces.filter((f) => f.bbox.xMax < 6 && f.bbox.zMax < 11);
      expect(curl.filter((f) => f.surfaceType === "plane" && f.area < 5)).toEqual([]);
      expect(curl.filter((f) => f.surfaceType === "cylinder").map((f) => Math.round((f.surfaceParams as { radius: number }).radius * 10) / 10).sort())
        .toEqual([2.5, 5]);
      expect(run.sheets[0]!.flat!.bends.map((b) => Math.round(b.angle)).sort((a, b) => a - b)).toEqual([90, 90, 90, 90, 90, 90, 300]);
    }
    expect(geo.class).toBe("bent");
    const angles = geo.flat!.bends.map((b) => Math.round(b.angle)).sort((a, b) => a - b);
    expect(angles).toEqual([90, 90, 90, 90, 90, 90, 300, 300]);
    // each knuckle's one bend line spans that knuckle only, and its allowance is the whole curl's
    const knuckles = geo.flat!.bends.filter((b) => Math.round(b.angle) === 300);
    for (const k of knuckles) {
      expect(Math.hypot(k.x2 - k.x1, k.y2 - k.y1)).toBeCloseTo((75 - 27) / 2, 1);
      expect(k.ba).toBeCloseTo((300 * Math.PI / 180) * (2.5 + 0.32 * 2.5), 1);
      expect(k.radius).toBeCloseTo(2.5, 3);
    }
  });

  it("a tray bent two ways unrolls to the bend table's blank", () => {
    const { geo, table } = read(`sm = sheet(1.5, 1.5, 0.44)\nsm.base(120, 80)\nsm.flange("x+", 20)\nsm.flange("x-", 20)\nsm.flange("y+", 15)\nsm.hole(0, 0, 10)\nsm.solid()`);
    expect(geo.class).toBe("bent");
    expect(geo.flat!.bends).toHaveLength(3);
    expect(geo.flat!.bends.every((b) => b.direction === "up")).toBe(true);   // read from the inside, as the bend table is
    const dims = [geo.flat!.length, geo.flat!.width].sort((a, b) => a - b);
    const want = [table!.length, table!.width].sort((a, b) => a - b);
    expect(dims[0]).toBeCloseTo(want[0]!, 1);
    expect(dims[1]).toBeCloseTo(want[1]!, 1);
  });

  it("the same L built from plain solids, not sheet(): still bent sheet metal, same flat", () => {
    const fromSheet = read(`sm = sheet(2, 2, 0.44)\nsm.profile([[0, 50], [0, 0], [60, 0]], 40)\nsm.solid()`);
    // base 56 long (x 4..60), upright 46 high (z 4..50), a quarter tube R2-R4 round (4, 4)
    const plain = read(`base = translate(box(56, 40, 2), 32, 0, 0)
up = translate(box(2, 40, 46), 1, 0, 4)
tube = subtract(cylinder(40, 4), translate(cylinder(44, 2), 0, 0, -2))
tube = translate(rotateX(tube, 90), 4, 20, 4)
tube = subtract(tube, translate(box(20, 50, 20), 14, 0, -10))
tube = subtract(tube, translate(box(20, 50, 20), 4, 0, 4))
union(union(base, up), tube)`);
    expect(plain.geo.class).toBe("bent");
    expect(Math.max(plain.geo.flat!.length, plain.geo.flat!.width)).toBeCloseTo(Math.max(fromSheet.geo.flat!.length, fromSheet.geo.flat!.width), 2);
  });

  it("an embossed part is FORMED sheet metal: no flat pattern", () => {
    const { geo } = read(`sm = sheet(1.5, 1.5, 0.44)\nsm.profile([[0, 40], [0, 0], [70, 0]], 50)\nsm.emboss(1, 40, 0, 20, 3)\nsm.solid()`);
    expect(geo.class).toBe("formed");
    expect(geo.flat).toBeNull();
    expect(geo.reason).toMatch(/formed sheet metal/);
  });

  it("a flat blank is its own flat pattern; a machined block is not sheet metal", () => {
    const plate = read(`p = box(100, 60, 3)\np = subtract(p, translate(cylinder(10, 5), 20, 0, -2))\np`);
    expect(plate.geo.class).toBe("flat");
    expect(plate.geo.flat!.circles).toHaveLength(1);
    const block = read(`b = box(60, 40, 30)\nb = subtract(b, translate(box(30, 20, 20), 0, 0, 15))\nb`);
    expect(block.geo.class).toBe("none");
  });

  it("the blank is smooth: a rounded corner is ONE arc and one face, straight runs across a bend are one line", () => {
    // a 2 mm plate, its corners rounded R8 in plan, with a hole
    const plate = read(`sk = sketch("xy", 0)
sk.line(8, 0, 92, 0)
sk.arc(92, 8, 8, 270, 360)
sk.line(100, 8, 100, 52)
sk.arc(92, 52, 8, 0, 90)
sk.line(92, 60, 8, 60)
sk.arc(8, 52, 8, 90, 180)
sk.line(0, 52, 0, 8)
sk.arc(8, 8, 8, 180, 270)
p = extrude(sk, 2)
subtract(p, translate(cylinder(10, 5), 50, 30, -2))`);
    expect(plate.geo.class).toBe("flat");
    const o = plate.geo.flat!.outline;
    expect(o.filter((e) => e.kind === "arc").map((e) => Math.round((e as { r: number }).r))).toEqual([8, 8, 8, 8]);
    expect(o.filter((e) => e.kind === "line")).toHaveLength(4);
    expect(plate.geo.flat!.length).toBeCloseTo(100, 6);
    expect(plate.geo.flat!.width).toBeCloseTo(60, 6);
    // the blank built from it: top, bottom, 4 straight sides, 4 round corners, the hole — no fan of facets
    const { topologyMap } = ops.toMesh(build(flatSolidOf(plate.geo)!, kernel) as never);
    expect(topologyMap.faces.filter((f) => f.surfaceType === "cylinder")).toHaveLength(5);
    expect(topologyMap.faces.length).toBeLessThanOrEqual(11);
    // an L from sheet(): each long side of the blank runs over wall, bend and wall — one line each
    const L = read(`sm = sheet(2, 2, 0.44)\nsm.profile([[0, 50], [0, 0], [60, 0]], 40)\nsm.solid()`);
    expect(L.geo.flat!.outline).toHaveLength(4);
  });

  it("unfolds from the face picked: that face stays where it is, its side is read, an edge face is refused", () => {
    const script = `sm = sheet(2, 2, 0.44)\nsm.profile([[0, 50], [0, 0], [60, 0]], 40)\nsm.hole(0, 25, 0, 6)\nsm.solid()`;
    const { topologyMap: topo } = ops.toMesh(build(runScript(script).node, kernel) as never);
    const planes = topo.faces.filter((f) => f.surfaceType === "plane");
    const n = (f: (typeof planes)[number]) => (f.surfaceParams as { normal: { x: number; y: number; z: number } }).normal;
    // the upright (normal along x), the larger of its two faces — not the largest wall of the part
    const upright = planes.filter((f) => Math.abs(n(f).x) > 0.99).sort((a, b) => b.area - a.area)[0]!;
    const edgeFace = planes.sort((a, b) => a.area - b.area)[0]!;   // a 2 mm cut edge
    const byDefault = readSheetMetal(topo, { kFactor: 0.44 });
    const picked = readSheetMetal(topo, { kFactor: 0.44, baseFace: upright.ordinal });
    expect(picked.fixedFace).toBe(upright.ordinal);
    expect(picked.fixedFaceRefused).toBeNull();
    expect(Math.max(picked.flat!.length, picked.flat!.width)).toBeCloseTo(Math.max(byDefault.flat!.length, byDefault.flat!.width), 6);
    // the placed blank has a face in the picked face's plane that covers it
    const placed = ops.toMesh(build(placedFlatSolid(picked)!, kernel) as never).topologyMap;
    const nu = n(upright);
    const onIt = placed.faces.filter((f) => f.surfaceType === "plane" && Math.abs(Math.abs(n(f).x * nu.x + n(f).y * nu.y + n(f).z * nu.z) - 1) < 1e-6
      && Math.abs((f.centroid.x - upright.centroid.x) * nu.x + (f.centroid.y - upright.centroid.y) * nu.y + (f.centroid.z - upright.centroid.z) * nu.z) < 1e-6);
    expect(onIt.length).toBeGreaterThan(0);
    const big = onIt.sort((a, b) => b.area - a.area)[0]!;
    for (const k of ["x", "y", "z"] as const) {
      expect(big.bbox[`${k}Min`]).toBeLessThanOrEqual(upright.bbox[`${k}Min`] + 1e-6);
      expect(big.bbox[`${k}Max`]).toBeGreaterThanOrEqual(upright.bbox[`${k}Max`] - 1e-6);
    }
    // a face of the other side: the same blank seen from the other face, its bend the other way
    const otherSide = planes.filter((f) => Math.abs(n(f).x) > 0.99).sort((a, b) => b.area - a.area)[1]!;
    const flipped = readSheetMetal(topo, { kFactor: 0.44, baseFace: otherSide.ordinal });
    expect(flipped.flat!.bends[0]!.direction).not.toBe(picked.flat!.bends[0]!.direction);
    // a cut edge cannot be the fixed face
    const refused = readSheetMetal(topo, { kFactor: 0.44, baseFace: edgeFace.ordinal });
    expect(refused.fixedFaceRefused).toMatch(/cut edge/);
    expect(refused.fixedFace).toBe(byDefault.fixedFace);
  });

  it("the stored omega clamp bracket (band + four ears joined, slots and corners cut afterwards) unfolds as ONE part with every cut", () => {
    const file = path.resolve(__dirname, "../../../../../backend/assets/references/steel-omega-clamp-bracket-r30-71x53x102/cad/steel-omega-clamp-bracket-r30-71x53x102.dsl");
    if (!fs.existsSync(file)) return;                      // (the library is not in every checkout)
    const { geo } = read(fs.readFileSync(file, "utf8"));
    expect(geo.class).toBe("bent");
    expect(geo.warning).toBeNull();
    // two reverse bends, the loop (one 255 degree bend), and one bend per ear
    expect(geo.flat!.bends.map((b) => `${Math.round(b.angle)} R${Math.round(b.radius)}`).sort())
      .toEqual(["255 R30", "38 R28", "38 R28", "90 R2", "90 R2", "90 R2", "90 R2"]);
    expect(geo.flat!.circles.length).toBe(4);                   // the four ear holes
    expect(geo.flat!.cutouts.length).toBeGreaterThanOrEqual(3); // leg slots, the top slot, the cross arm
  }, 120_000);
});
