/**
 * An imported STEP is made editable by a script the backend writes from its features
 * (backend/tools/parametric/arc_parametric.py, DslWriter). That script is only worth
 * anything if THIS app builds it into the part, and if changing a parameter in it
 * changes the part the way the parameter says.
 *
 * The script below is what the backend writes for its `tray` fixture (a walled tray:
 * 80 x 60 x 25, a 5 mm floor, two bosses, a blind hole in the taller boss), verbatim.
 * Runs against the real OCCT kernel.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { build } from "./evaluate";
import { runScript } from "./executor";
import { OcctOps } from "./kernel/occt/ops";
import { summariseStepScript } from "../api";
import { importedKeys, provideImportedSolid } from "./imported-solids";

const TRAY = `// tray: read from the STEP file. Its dimensions are the parameters below.
h1 = Param.number("Height 25", 25, 5, 75, 0.1)
w1 = Param.number("Length 80", 80, 16, 240, 0.5)
w2 = Param.number("Width 60", 60, 12, 180, 0.5)
w3 = Param.number("Length 70", 70, 14, 210, 0.5)
w4 = Param.number("Width 50", 50, 10, 150, 0.5)
h2 = Param.number("Height 5", 5, 1, 15, 0.1)
h3 = Param.number("Height 18", 18, 3.6, 54, 0.1)
w5 = Param.number("Length 20", 20, 4, 60, 0.1)
w6 = Param.number("Width 20", 20, 4, 60, 0.1)
h4 = Param.number("Height 12", 12, 2.4, 36, 0.1)
w7 = Param.number("Length 16", 16, 3.2, 48, 0.1)
w8 = Param.number("Width 12", 12, 2.4, 36, 0.1)
h5 = Param.number("Depth 8", 8, 1.6, 24, 0.1)
d1 = Param.number("Hole diameter 8", 8, 1.6, 24, 0.1)
sk1 = sketch("xy", 0)
sk1.polygon([[-w1 / 2, -w2 / 2], [w1 / 2, -w2 / 2], [w1 / 2, w2 / 2], [-w1 / 2, w2 / 2]])
pad1 = extrude(sk1, h1)
sk2 = sketch("xy", 0)
sk2.polygon([[w3 / 2, -w4 / 2], [w3 / 2, w4 / 2], [-w3 / 2, w4 / 2], [-w3 / 2, -w4 / 2]])
pad2 = extrude(sk2, h1)
body1 = subtract(pad1, pad2)
sk3 = sketch("xy", 0)
sk3.polygon([[-w1 / 2, w2 / 2], [w1 / 2, w2 / 2], [w1 / 2, -w2 / 2], [-w1 / 2, -w2 / 2]])
pad3 = extrude(sk3, h2)
sk4 = sketch("xy", 0)
sk4.polygon([[5 + w5, w6 / 2], [5 + w5, -w6 / 2], [5, -w6 / 2], [5, w6 / 2]])
pad4 = extrude(sk4, h3)
sk5 = sketch("xy", 0)
sk5.polygon([[-25 + w7, w8 / 2], [-25 + w7, -w8 / 2], [-25, -w8 / 2], [-25, w8 / 2]])
pad5 = extrude(sk5, h4)
body2 = union(body1, pad3)
body3 = union(body2, pad4)
body4 = union(body3, pad5)
sk6 = sketch("xy", h3 - h5)
sk6.circle(15, 0, d1 / 2)
cut1 = extrude(sk6, h5)
body5 = subtract(body4, cut1)
body5
`;

/** The STEP solid's own volume (mm3), as the CAD kernel that read it measured it. */
const TRAY_VOLUME = 56141.9;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let oc: any;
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

const built = (values: Record<string, number> = {}): number => volume(build(runScript(TRAY, values).node, kernel));

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const occtNode = require.resolve("opencascade.js/dist/node.js");
  const init = (await import(/* @vite-ignore */ pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<unknown>;
  oc = await init({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  kernel = new OcctOps(oc as any) as unknown as Parameters<typeof build>[1];
}, 180_000);

describe("the script written for an imported STEP", () => {
  it("declares the part's dimensions as parameters, each with a range round its value", () => {
    const { paramDefs } = runScript(TRAY);
    expect(paramDefs.map((p) => p.label)).toEqual(expect.arrayContaining(["Height 25", "Length 80", "Width 60", "Depth 8", "Hole diameter 8"]));
    expect(paramDefs).toHaveLength(14);
    for (const p of paramDefs) {
      expect(p.min).toBeLessThan(p.defaultVal);
      expect(p.max).toBeGreaterThan(p.defaultVal);
    }
  });

  it("builds into the part it was read from", () => {
    expect(built()).toBeCloseTo(TRAY_VOLUME, 0);
  }, 120_000);

  it("a taller boss takes its blind hole up with it: the hole keeps its depth", () => {
    // 20 x 20 boss, 18 -> 30 high: 12 mm more of it, and nothing else changes
    expect(built({ "Height 18": 30 }) - built()).toBeCloseTo(20 * 20 * 12, 0);
  }, 120_000);

  it("a wider hole takes out what a hole of that diameter takes out", () => {
    expect(built() - built({ "Hole diameter 8": 12 })).toBeCloseTo(Math.PI * (6 ** 2 - 4 ** 2) * 8, 0);
  }, 120_000);
});

/**
 * EVERY imported part is editable (the user's rule, 2026-10-12). What no feature could be read for
 * is neither dropped nor approximated: the script names the piece - box(w, d, h, "imported:<key>") -
 * and the piece's own STEP, kept by the backend, is what the kernel builds there. This is the
 * script the backend writes for a part whose body is free-form and has one round hole.
 */
describe("a piece of an imported part that no feature was read for", () => {
  const KEY = "0a1b2c3d4e5f6071";
  const KEPT = `// bracket: read from the STEP file. Its dimensions are the parameters below.
// 1 piece was not read as features: kept exactly as in the file - the box(..., "imported:...") line. Leave it as it is.
d1 = Param.number("Hole diameter 6", 6, 1.2, 18, 0.1)
solid1 = box(40, 30, 10, "imported:${KEY}")
sk1 = sketch("xy", -1)
sk1.circle(5, 0, d1 / 2)
cut1 = extrude(sk1, 12)
body1 = subtract(solid1, cut1)
body1
`;
  // the piece itself: a block that does NOT sit where box(40, 30, 10) would - from x = -15 to 25
  const giveThePiece = () => {
    const ops = kernel as unknown as OcctOps;
    provideImportedSolid(KEY, ops.toStep(ops.translate(ops.box(40, 30, 10), 5, 0, 0)));
  };
  const size = (shape: unknown) => {
    const box = new oc.Bnd_Box_1();
    try {
      oc.BRepBndLib.AddOptimal(shape, box, false, false);
      const lo = box.CornerMin(), hi = box.CornerMax();
      const out = [lo.X(), hi.X(), lo.Y(), hi.Y(), lo.Z(), hi.Z()].map((v: number) => Math.round(v * 1000) / 1000);
      lo.delete(); hi.delete();
      return out;
    } finally { box.delete(); }
  };

  it("is a word of the script: its key, and its size for a reader that does not know the word", () => {
    const { node, paramDefs } = runScript(KEPT);
    expect(importedKeys(node)).toEqual([KEY]);
    expect(JSON.stringify(node)).toContain(`{"type":"imported","key":"${KEY}","w":40,"d":30,"h":10}`);
    expect(paramDefs.map((q) => q.label)).toEqual(["Hole diameter 6"]);
  });

  it("refuses a fourth argument that is not such a name: a block is never silently something else", () => {
    expect(() => runScript('b = box(10, 10, 10, "steel")\nb')).toThrow(/names a piece kept from an imported file/);
    expect(() => runScript('b = box(10, 10, 10, "imported:../../secret")\nb')).toThrow(/is not such a name/);
  });

  it("cannot be built without its geometry - and says how to get it back", () => {
    expect(() => build(runScript(KEPT.split(KEY).join("ffffffffffffffff")).node, kernel)).toThrow(/imported piece ffffffffffffffff is not at hand.*import the STEP file again/);
  });

  it("builds as the piece it is, where it was in the file - not as a block of its size", () => {
    giveThePiece();
    const shape = build(runScript(KEPT).node, kernel);
    expect(size(shape)).toEqual([-15, 25, -15, 15, 0, 10]);
    expect(volume(shape)).toBeCloseTo(40 * 30 * 10 - Math.PI * 3 ** 2 * 10, 1);
  }, 120_000);

  it("and the features read beside it keep their parameters: a wider hole is a wider hole in the kept piece", () => {
    giveThePiece();
    const wide = build(runScript(KEPT, { "Hole diameter 6": 10 }).node, kernel);
    expect(volume(wide)).toBeCloseTo(40 * 30 * 10 - Math.PI * 5 ** 2 * 10, 1);
    expect(size(wide)).toEqual([-15, 25, -15, 15, 0, 10]);
  }, 120_000);

  it("the status line says what is parametric and what is kept as it is", () => {
    const text = summariseStepScript({
      ok: true, script_checked: true, script_complete: true, script_left_out: [],
      script_fixed: [{ key: KEY, what: "solid", volume_mm3: 12000 }], script_parametric_pct: 0,
      script_params: [{ label: "Hole diameter 6", value: 6 }], script_built: { volume_mm3: 11717.3, deviation_pct: 0.01 },
    }, 1);
    expect(text).toBe("Imported part is editable: 1 parameter in PARAMS, read from its features. The rest of its shape could not be read " +
      "as features and is kept exactly as in the file (fixed geometry). Rebuilt from them to check: volume within 0.010% of the STEP. " +
      "Changing a parameter rebuilds the whole part. " +
      "Where a drawing says the kept shape differs, Report ▸ Correct in the model edits it directly.");
  });

  it("a part nothing at all was read from is still editable - as a whole", () => {
    const text = summariseStepScript({
      ok: true, script_checked: true, script_complete: true, script_left_out: [],
      script_fixed: [{ key: KEY, what: "solid", volume_mm3: 48026.2 }], script_parametric_pct: 0,
      script_params: [{ label: "Size percent", value: 100 }],
    }, 1);
    expect(text).toContain("Imported part is editable: 1 parameter in PARAMS (its size).");
    expect(text).toContain("kept exactly as in the file (fixed geometry)");
    expect(text).toContain("holes, cuts and bosses can be added to it");
    expect(text).toContain("Report ▸ Correct in the model edits it directly");
    expect(text).not.toMatch(/could not be made editable/);
  });

  it("several kept pieces, and how far the parameters reach", () => {
    const text = summariseStepScript({
      ok: true, script_checked: true, script_complete: true, script_left_out: [],
      script_fixed: [{ key: KEY, what: "solid", volume_mm3: 100 }, { key: "ffffffffffffffff", what: "solid", volume_mm3: 50 }],
      script_parametric_pct: 82.5, script_params: [{ label: "Height 20", value: 20 }, { label: "Hole diameter 6", value: 6 }],
    }, 2);
    expect(text).toContain("2 parameters in PARAMS, read from its features (they reach 82.5% of the part's volume).");
    expect(text).toContain("2 pieces of its shape could not be read as features and are kept exactly as in the file");
  });
});

describe("what the status line says about an imported part's parameters", () => {
  it("calls it editable only when nothing of the part is missing from the script", () => {
    expect(summariseStepScript({ ok: true, script_checked: true, script_complete: true, script_left_out: [] }, 14))
      .toBe("Imported part is editable: 14 parameters in PARAMS, read from its features. Changing one rebuilds the part.");
  });

  it("says what the rebuild check came to, and when the curves had to stay as the file's facets", () => {
    const text = summariseStepScript({
      ok: true, script_checked: true, script_complete: true, script_left_out: [],
      script_built: { volume_mm3: 1078662.2, deviation_pct: 0 }, script_outlines: "as drawn",
    }, 17);
    expect(text).toContain("Imported part is editable: 17 parameters in PARAMS");
    expect(text).toContain("Rebuilt from them to check: volume within 0.001% of the STEP.");
    expect(text).toContain("kept as the facets in the file");
  });

  it("names what a rebuild would lose, and how much of the part the parameters cover", () => {
    const text = summariseStepScript({
      ok: true, script_checked: true, script_complete: false, script_volume_pct: 91.25,
      script_left_out: [{ what: "fillet", volume_mm3: null }, { what: "solid", volume_mm3: 120 }, { what: "cut", volume_mm3: 40 }],
    }, 3);
    expect(text).toContain("partly editable: 3 parameters in PARAMS");
    expect(text).toContain("1 fillet, 2 fixed pieces");
    expect(text).toContain("91.3% of the volume");
    expect(text).toContain("rebuilds the part without them");
  });

  it("says so when the features read were not confirmed against the part", () => {
    expect(summariseStepScript({ ok: true, script_checked: false, script_complete: false, script_left_out: [] }, 1))
      .toContain("may not match the part exactly");
  });
});
