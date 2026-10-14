/**
 * A swept solid must not depend on which way its profile was wound.
 *
 * A profile wound clockwise about its plane's normal bounds a hole, not a region: the
 * face is "the rest of the plane" and whatever is swept from it is inside-out. On "xz"
 * that is every profile drawn counter-clockwise in its own sketch coordinates. The
 * inside-out solid rendered and measured normally, but a subtract() on it ADDED the tool
 * — a drilled hole shipped as a solid plug (finned-heat-sink-sleeve, a 270° revolve).
 *
 * Runs against the real OCCT kernel: the mock kernel cannot see this.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { build } from "../../evaluate";
import type { CadNode, SketchDef } from "../../dsl";
import { OcctOps } from "./ops";

type Seg = SketchDef["segments"][number];
const line = (x1: number, y1: number, x2: number, y2: number): Seg => ({ kind: "line", x1, y1, x2, y2 });

// The same 20 x 20 ring section, 10 mm off the axis, drawn both ways round.
const CCW: Seg[] = [line(10, 0, 30, 0), line(30, 0, 30, 20), line(30, 20, 10, 20), line(10, 20, 10, 0)];
const CW: Seg[] = [line(10, 0, 10, 20), line(10, 20, 30, 20), line(30, 20, 30, 0), line(30, 0, 10, 0)];

const RING = Math.PI * (30 ** 2 - 10 ** 2) * 20;
const HOLE = Math.PI * 4 ** 2 * 20; // the part of the Ø8 drill that is inside the 20 mm ring

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let oc: any;
let ops: OcctOps;
let kernel: Parameters<typeof build>[1];

const volume = (shape: unknown): number => {
  const gp = new oc.GProp_GProps_1();
  try {
    oc.BRepGProp.VolumeProperties_1(shape, gp, false, false, false);
    return gp.Mass() as number; // signed: an inside-out solid is negative
  } finally {
    gp.delete();
  }
};

const drill = (x: number, y: number): CadNode => ({
  type: "translate", x, y, z: -10, child: { type: "cylinder", h: 40, rBottom: 4, rTop: 4 },
});

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const occtNode = require.resolve("opencascade.js/dist/node.js");
  const init = (await import(/* @vite-ignore */ pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<unknown>;
  oc = await init({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ops = new OcctOps(oc as any);
  kernel = ops as unknown as Parameters<typeof build>[1];
}, 180_000);

describe("swept solids are built the right way out, whichever way the profile is wound", () => {
  for (const [winding, segments] of [["counter-clockwise", CCW], ["clockwise", CW]] as const) {
    for (const plane of ["xz", "xy", "yz"] as const) {
      it(`extrude of a ${winding} "${plane}" profile has positive volume`, () => {
        const solid = build({ type: "extrude", sketch: { plane, offset: 0, segments }, depth: 5 }, kernel);
        expect(volume(solid)).toBeCloseTo(20 * 20 * 5, 3);
      });
    }

    for (const angle of [360, 270, 90]) {
      const sketch: SketchDef = { plane: "xz", offset: 0, segments };
      const revolved: CadNode = { type: "revolve", sketch, angle, axis: "z" };

      it(`revolve ${angle}° of a ${winding} profile has positive volume`, () => {
        expect(volume(build(revolved, kernel))).toBeCloseTo((RING * angle) / 360, 1);
      });

      it(`subtract() drills a hole in a ${angle}° revolve of a ${winding} profile`, () => {
        // (14, 14) is inside the material for every angle here.
        const cut = build({ type: "subtract", a: revolved, b: drill(14, 14) }, kernel);
        expect(volume(cut)).toBeCloseTo((RING * angle) / 360 - HOLE, 1);
      });
    }

    it(`a drill half inside the start face of a 270° revolve (${winding}) removes half a hole`, () => {
      const revolved: CadNode = { type: "revolve", sketch: { plane: "xz", offset: 0, segments }, angle: 270, axis: "z" };
      const cut = build({ type: "subtract", a: revolved, b: drill(20, 0) }, kernel);
      expect(volume(cut)).toBeCloseTo(RING * 0.75 - HOLE / 2, 1);
    });
  }
});
