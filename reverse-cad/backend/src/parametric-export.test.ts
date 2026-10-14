/**
 * Parametric FCStd export (PartDesign bodies), end to end through the real CAD kernel.
 *
 * The converter runs inside BNC CAD / FreeCAD, so these only run on a machine that
 * has it installed (they are skipped elsewhere rather than failing).
 */
import * as fs from "fs";
import * as path from "path";
import * as zlib from "zlib";
import { describe, expect, it } from "vitest";
import { findCadKernel, runParametricExport } from "./parametric-export";
import { STANDARDS_DIR, parseStandards, type StandardsJob } from "./standards";

/** A STEP file with no history: its features are read back out of the solid. (Large ones are kept gzipped.) */
const stepFixture = (name: string): string => {
  const file = path.resolve(__dirname, "..", "tools", "parametric", "fixtures", `${name}.step`);
  return (fs.existsSync(file) ? fs.readFileSync(file) : zlib.gunzipSync(fs.readFileSync(`${file}.gz`))).toString("base64");
};

const kernel = findCadKernel();

/** A standards (skill) file shipped with the app, as a conversion is given it. */
const standard = (file: string): StandardsJob => {
  const s = parseStandards(fs.readFileSync(path.join(STANDARDS_DIR, file), "utf8"), file);
  return { name: s.name, version: s.version, rules: s.rules };
};

interface Stats {
  sketches: number;
  fully_constrained: number;
  all_fully_constrained: boolean;
  dimensions: number;
  raw_leaves: number;
  patterned_circles: number;
  merged_coaxial: number;
  revolutions: number;
  extrusions: number;
  blends: number;
  step_solids: number;
  step_solids_parametric: number;
  under_constrained: Array<{ sketch: string; dof: number }>;
  // the PartDesign features the file is written with
  bodies: number;
  helper_bodies: number;
  pads: number;
  pockets: number;
  pd_revolutions: number;
  pd_fillets: number;
  pd_chamfers: number;
  pd_booleans: number;
  pd_patterns: number;
  // one free-form body minus another, joined by a Part Cut; blends of sizes that meet, each one Part Fillet
  part_cuts: number;
  mixed_blends: Array<Array<string | number>>;
  pd_lofts: number;
  // free-form pieces of a STEP solid: lofts through their sections, the sections as closed splines
  section_lofts: number;
  spline_sketches: number;
  // cracks inside a STEP solid (faces lying on each other) that its outline was drawn without
  cracks_closed: number;
  crack_area: number;
  // values in the file's parameter table (a standard's "parameter_table")
  table_values: number;
  grooves: number;
  part_workbench_bodies: number;
  merged_profiles: number;
  // how the sketches read: dimensions with a name, marks moved out of the way
  named_dimensions: number;
  marks_in_virtual_space: number;
  labels_placed: number;
  label_overlaps: number;
}

const cylinder = (h: number, r: number, r2 = r) => ({ type: "cylinder", h, rBottom: r, rTop: r2 });
const at = (child: unknown, x: number, y: number, z: number) => ({ type: "translate", x, y, z, child });
const cut = (a: unknown, b: unknown) => ({ type: "subtract", a, b });
const fuse = (a: unknown, b: unknown) => ({ type: "union", a, b });

describe.skipIf(!kernel)("parametric FCStd export (BNC CAD / FreeCAD kernel)", () => {
  it("builds a drilled plate from fully constrained sketches, the two holes in ONE sketch", async () => {
    const plate = { type: "box", w: 80, d: 50, h: 10 };
    const node = cut(cut(plate, at(cylinder(12, 4), 25, 12, -1)), at(cylinder(12, 4), -25, 12, -1));
    const { fcstd, report } = await runParametricExport({ name: "plate", bodies: [{ name: "plate", node }], raws: {}, step: null });

    expect(report.ok).toBe(true);
    expect(fcstd?.subarray(0, 2).toString("latin1")).toBe("PK"); // an FCStd is a zip
    const s = report.stats as unknown as Stats;
    expect(s.sketches).toBe(2);                 // the plate outline, and both holes together
    expect(s.patterned_circles).toBe(2);
    expect(s.all_fully_constrained).toBe(true);
    expect(s.under_constrained).toEqual([]);
    expect(s.raw_leaves).toBe(0);
    expect(report.computed).toBe(true);
    expect(report.valid).toBe(true);
    expect(report.match).toBe("unverified");    // no STEP was sent to compare with
    expect(report.volume_mm3 as number).toBeCloseTo(80 * 50 * 10 - 2 * Math.PI * 4 ** 2 * 10, 1);
    // written as PartDesign: one Body, the plate a Pad, both holes one Pocket
    expect(report.format).toBe("PartDesign");
    expect([s.bodies, s.pads, s.pockets, s.helper_bodies, s.part_workbench_bodies]).toEqual([1, 1, 1, 0, 0]);
    // dimensions read as plain values, as on a drawing: only Width and Depth of the plate carry a name
    expect(s.named_dimensions).toBe(2);
  }, 180_000);

  describe("only the features a part needs", () => {
    const rect = (x: number, y: number, w: number, h: number, offset: number) =>
      ({ plane: "xy", offset, segments: [{ kind: "rect", x, y, w, h }] });

    it("the same profile drawn again straight above is a Pad, not a Loft through two sketches", async () => {
      const node = { type: "loft", sketches: [rect(-10, -5, 20, 10, 0), rect(-10, -5, 20, 10, 8)] };
      const { report } = await runParametricExport({ name: "bar", bodies: [{ name: "bar", node }], raws: {}, step: null });
      const s = report.stats as unknown as Stats;
      expect([s.sketches, s.pads, s.pd_lofts]).toEqual([1, 1, 0]);
      expect(report.volume_mm3 as number).toBeCloseTo(20 * 10 * 8, 3);
    }, 180_000);

    it("bosses of one height are ONE pad with both outlines in its sketch", async () => {
      const boss = (x: number) => at({ type: "box", w: 10, d: 10, h: 12 }, x, 0, 5);
      const node = fuse(fuse({ type: "box", w: 80, d: 40, h: 5 }, boss(-20)), boss(20));
      const { report } = await runParametricExport({ name: "bosses", bodies: [{ name: "bosses", node }], raws: {}, step: null });
      const s = report.stats as unknown as Stats;
      expect([s.sketches, s.pads, s.merged_profiles]).toEqual([2, 2, 2]);
      expect(s.all_fully_constrained).toBe(true);
      expect(report.volume_mm3 as number).toBeCloseTo(80 * 40 * 5 + 2 * 10 * 10 * 12, 3);
    }, 180_000);

    it("counterbored holes that repeat are two pockets of circles; one on its own is one turned profile", async () => {
      const plate = { type: "box", w: 100, d: 60, h: 12 };
      const cbore = (child: unknown, x: number, y: number) =>
        ({ type: "counterbore", child, x, y, z: 12, diameter: 6, depth: 12, cbDiameter: 11, cbDepth: 4 });
      const four = cbore(cbore(cbore(cbore(plate, -35, -18), 35, -18), 35, 18), -35, 18);
      const many = (await runParametricExport({ name: "four", bodies: [{ name: "four", node: four }], raws: {}, step: null })).report;
      const sm = many.stats as unknown as Stats;
      expect([sm.pads, sm.pockets, sm.grooves]).toEqual([1, 2, 0]);
      expect(sm.patterned_circles).toBe(8);
      const lone = (await runParametricExport({ name: "one", bodies: [{ name: "one", node: cbore(plate, 0, 0) }], raws: {}, step: null })).report;
      const sl = lone.stats as unknown as Stats;
      expect([sl.pads, sl.pockets, sl.grooves]).toEqual([1, 0, 1]);
      const removed = Math.PI * (5.5 ** 2 * 4 + 3 ** 2 * 8);
      expect(many.volume_mm3 as number).toBeCloseTo(100 * 60 * 12 - 4 * removed, 1);
      expect(lone.volume_mm3 as number).toBeCloseTo(100 * 60 * 12 - removed, 1);
    }, 180_000);
  });

  it("writes the same model as Part-workbench features when asked to", async () => {
    const plate = { type: "box", w: 80, d: 50, h: 10 };
    const node = cut(plate, at(cylinder(12, 4), 25, 12, -1));
    const { report } = await runParametricExport({ name: "plate", bodies: [{ name: "plate", node }], raws: {}, step: null, format: "part" });

    const s = report.stats as unknown as Stats;
    expect(report.format).toBe("Part");
    expect([s.bodies, s.pads, s.pockets]).toEqual([0, 0, 0]);
    expect(s.all_fully_constrained).toBe(true);
    expect(report.volume_mm3 as number).toBeCloseTo(80 * 50 * 10 - Math.PI * 4 ** 2 * 10, 1);
  }, 180_000);

  it("merges coaxial steps into one revolved profile", async () => {
    const node = fuse(fuse(cylinder(10, 20), at(cylinder(15, 12), 0, 0, 10)), at(cylinder(5, 12, 8), 0, 0, 25));
    const { report } = await runParametricExport({ name: "shaft", bodies: [{ name: "shaft", node }], raws: {}, step: null });

    const s = report.stats as unknown as Stats;
    expect(s.sketches).toBe(1);
    expect(s.revolutions).toBe(1);
    expect(s.merged_coaxial).toBe(3);
    expect(s.all_fully_constrained).toBe(true);
    expect([s.bodies, s.pd_revolutions, s.pads]).toEqual([1, 1, 0]);   // a Body holding one Revolution
    const frustum = (Math.PI * 5 * (12 ** 2 + 12 * 8 + 8 ** 2)) / 3;
    expect(report.volume_mm3 as number).toBeCloseTo(Math.PI * 20 ** 2 * 10 + Math.PI * 12 ** 2 * 15 + frustum, 1);
  }, 180_000);

  it("an intersection of three shapes is the part common to ALL of them", async () => {
    // A hexagon from three slabs: FreeCAD's MultiCommon would give slab A ∩ (B ∪ C) instead.
    const slab = { type: "box", w: 400, d: 40, h: 10 };
    const turned = (deg: number) => ({ type: "rotate", axis: "z", deg, child: slab });
    const node = { type: "intersect", a: { type: "intersect", a: slab, b: turned(60) }, b: turned(120) };
    const { report } = await runParametricExport({ name: "hex", bodies: [{ name: "hex", node }], raws: {}, step: null });

    const acrossFlats = 40;
    const hexArea = (Math.sqrt(3) / 2) * acrossFlats ** 2;
    expect(report.volume_mm3 as number).toBeCloseTo(hexArea * 10, 1);
    const s = report.stats as unknown as Stats;
    expect(s.all_fully_constrained).toBe(true);
    // PartDesign says "common" with a Boolean feature per further operand, each a body of its own
    expect([s.bodies, s.pads, s.helper_bodies, s.pd_booleans]).toEqual([1, 3, 2, 2]);
  }, 180_000);

  describe("a blend on the edges the model chose: fillet(shape, r, region)", () => {
    // Until 2026-10-12 the converter took every such blend for "every edge of the shape at r", could not
    // make that, and kept the whole solid as fixed geometry: "FCStd written, but NOT parametric".
    const block = { type: "box", w: 40, d: 30, h: 20 };
    const band = (z: number, h: number) => at({ type: "box", w: 50, d: 40, h }, 0, 0, z);     // a region over all four sides, z .. z + h
    /** What rounding a straight edge of length `len` at r takes off, and what two such at right angles share. */
    const sliver = (r: number, len: number) => r * r * (1 - Math.PI / 4) * len;
    const crossing = (r: number) => r ** 3 * (2 - Math.PI / 2 - 1 / 3);
    const rounded = (r: number) => sliver(r, 2 * 40 + 2 * 30) - 4 * crossing(r);                 // the four edges round one end of the block

    it("is ONE Fillet on those edges - the four round the top of a block - and nothing is fixed geometry", async () => {
      const node = { type: "fillet", radius: 3, within: band(19, 2), child: block };
      const { report } = await runParametricExport({ name: "top", bodies: [{ name: "top", node }], raws: {}, step: null });
      const s = report.stats as unknown as Stats;
      expect(report.format).toBe("PartDesign");
      expect([s.bodies, s.pads, s.pd_fillets, s.raw_leaves, s.helper_bodies]).toEqual([1, 1, 1, 0, 0]);
      expect(report.volume_mm3 as number).toBeCloseTo(40 * 30 * 20 - rounded(3), 1);
      expect(report.notes ?? []).toEqual([]);
    }, 180_000);

    it("two sizes that do not touch are two Fillets, one after the other", async () => {
      const node = { type: "fillet", radius: 3, within: band(19, 2), also: [{ radius: 1, within: band(-1, 2) }], child: block };
      const { report } = await runParametricExport({ name: "ends", bodies: [{ name: "ends", node }], raws: {}, step: null });
      const s = report.stats as unknown as Stats;
      expect([s.bodies, s.pads, s.pd_fillets, s.raw_leaves, s.helper_bodies]).toEqual([1, 1, 2, 0, 0]);
      expect(report.volume_mm3 as number).toBeCloseTo(40 * 30 * 20 - rounded(3) - rounded(1), 1);
    }, 180_000);

    it("two sizes that MEET at a corner are one operation: a Part Fillet on a body of its own, and the report says so", async () => {
      // R3 round the top, R1 down the four uprights: each upright runs into two top edges
      const node = { type: "fillet", radius: 3, within: band(19, 2), also: [{ radius: 1, within: band(5, 10) }], child: block };
      const { report } = await runParametricExport({ name: "corner", bodies: [{ name: "corner", node }], raws: {}, step: null });
      const s = report.stats as unknown as Stats;
      expect(report.computed).toBe(true);
      expect(report.valid).toBe(true);
      expect([s.bodies, s.helper_bodies, s.pads, s.pd_fillets, s.raw_leaves]).toEqual([1, 1, 1, 1, 0]);
      expect(s.mixed_blends).toEqual([["Fillet", 3, 1]]);
      expect((report.notes as string[])[0]).toMatch(/^The R3 \/ R1 fillet is one Part Fillet with each edge at its own size/);
      expect(report.volume_mm3 as number).toBeLessThan(40 * 30 * 20 - rounded(3));              // the uprights are rounded too
    }, 180_000);
  });

  it("a feature repeated round an axis (circularPattern) is that feature once, and a PolarPattern", async () => {
    const slot = at({ type: "box", w: 10, d: 4, h: 20 }, 15, 0, -5);
    const node = cut(cylinder(10, 30), { type: "circularPattern", count: 3, totalAngle: 360, child: slot });
    const { report } = await runParametricExport({ name: "disc", bodies: [{ name: "disc", node }], raws: {}, step: null });
    const s = report.stats as unknown as Stats;
    expect([s.bodies, s.pockets, s.pd_patterns, s.helper_bodies]).toEqual([1, 1, 1, 0]);
    expect(s.all_fully_constrained).toBe(true);
    expect(report.volume_mm3 as number).toBeCloseTo(Math.PI * 30 ** 2 * 10 - 3 * 10 * 4 * 10, 1);
  }, 180_000);

  it("the Model Mania knob - a rounded shell, a boss and three ribs inside, every inside edge rounded: two bodies of features, nothing fixed", async () => {
    // The payload the app sends for the stored knob (its feature tree, the exact geometry of its three
    // fillets, its STEP). The outside is a body (dome, the ridge as three Revolutions, the R4); the cavity
    // is a body (the same four Revolutions 4 in, the R8, the boss ring and the ribs cut out of it, the
    // slab under the rim); its last fillet - R1 on 62 edges, R0.9 on the 5 round the boss root, which
    // meet - is one Part Fillet; and the two free-form bodies are joined by a Part Cut.
    const file = path.resolve(__dirname, "..", "tools", "parametric", "fixtures", "knob-shell.payload.json.gz");
    const payload = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8")) as Parameters<typeof runParametricExport>[0];
    const { report } = await runParametricExport(payload);
    const s = report.stats as unknown as Stats;
    expect(report.format).toBe("PartDesign");
    expect(report.match).toBe("exact");
    expect(s.raw_leaves).toBe(0);
    expect(s.part_workbench_bodies).toBe(0);
    expect(s.all_fully_constrained).toBe(true);
    expect([s.bodies, s.helper_bodies, s.part_cuts, s.pd_booleans]).toEqual([1, 1, 1, 0]);
    expect([s.pd_revolutions, s.grooves, s.pockets, s.pads, s.pd_patterns, s.pd_fillets]).toEqual([8, 1, 3, 1, 1, 3]);
    expect(s.mixed_blends).toEqual([["Fillet", 1, 0.9]]);
    expect(report.notes as string[]).toHaveLength(2);
    expect(report.seconds as number).toBeLessThan(180);
  }, 400_000);

  describe("a part with a history of its own, joined to what is already there", () => {
    const plate = cut({ type: "box", w: 60, d: 60, h: 10 }, at(cylinder(12, 3), 20, 20, -1));
    const plateVolume = 60 * 60 * 10 - Math.PI * 3 ** 2 * 10;
    const ring = Math.PI * (10 ** 2 - 5 ** 2) * 20;                 // the boss with its bore, standing on the plate
    const boss = at(cylinder(20, 10), 0, 0, 10);

    it("is built in place when its cut does not reach into the rest", async () => {
      const node = fuse(plate, cut(boss, at(cylinder(20, 5), 0, 0, 10)));
      const { report } = await runParametricExport({ name: "boss", bodies: [{ name: "boss", node }], raws: {}, step: null });
      const s = report.stats as unknown as Stats;
      expect(report.volume_mm3 as number).toBeCloseTo(plateVolume + ring, 1);
      expect([s.bodies, s.pads, s.pockets, s.helper_bodies, s.pd_booleans]).toEqual([1, 2, 2, 0, 0]);
    }, 180_000);

    it("becomes a body of its own, fused in, when its cut would otherwise drill the rest", async () => {
      // the bore starts at the bottom of the plate, but in the model it only cuts the boss: the plate stays solid
      const node = fuse(plate, cut(boss, at(cylinder(30, 5), 0, 0, 0)));
      const { report } = await runParametricExport({ name: "boss", bodies: [{ name: "boss", node }], raws: {}, step: null });
      const s = report.stats as unknown as Stats;
      expect(report.volume_mm3 as number).toBeCloseTo(plateVolume + ring, 1);
      expect([s.bodies, s.helper_bodies, s.pd_booleans, s.part_workbench_bodies]).toEqual([1, 1, 1, 0]);
    }, 180_000);
  });

  describe("from a STEP file alone", () => {
    const convert = (name: string) => runParametricExport({ name, bodies: null, raws: {}, step: stepFixture(name) });

    it("a block drilled in three directions, two holes crossing: one outline and a sketch per hole direction", async () => {
      const { fcstd, report } = await convert("crosshole");
      const s = report.stats as unknown as Stats;
      expect(fcstd).not.toBeNull();
      expect(report.source).toBe("STEP feature recognition");
      expect(s.sketches).toBe(4);
      expect(s.all_fully_constrained).toBe(true);
      expect(s.raw_leaves).toBe(0);
      expect(report.match).toBe("exact");
      expect(report.parametric_volume_pct).toBe(100);
      expect([s.bodies, s.pads, s.pockets, s.part_workbench_bodies]).toEqual([1, 1, 3, 0]);
    }, 180_000);

    it("a box chamfered on every edge: the sharp box and ONE Chamfer feature", async () => {
      const { report } = await convert("chamferbox");
      const s = report.stats as unknown as Stats;
      expect(s.sketches).toBe(1);
      expect(s.blends).toBe(1);
      expect(s.raw_leaves).toBe(0);
      expect(s.all_fully_constrained).toBe(true);
      expect(report.match).toBe("exact");
      expect([s.bodies, s.pads, s.pd_chamfers, s.part_workbench_bodies]).toEqual([1, 1, 1, 0]);
    }, 180_000);

    it("a filleted box with a hole: outline, hole and ONE Fillet feature", async () => {
      const { report } = await convert("filletbox");
      const s = report.stats as unknown as Stats;
      expect(s.sketches).toBe(2);
      expect(s.blends).toBe(1);
      expect(s.raw_leaves).toBe(0);
      expect(report.match).toBe("exact");
      expect([s.bodies, s.pads, s.pockets, s.pd_fillets, s.part_workbench_bodies]).toEqual([1, 1, 1, 1, 0]);
    }, 180_000);

    it("a tray - floor, wall, two bosses, a blind hole: one pad for each, not one for every slice between two levels", async () => {
      const { report } = await convert("tray");
      const s = report.stats as unknown as Stats;
      expect([s.sketches, s.pads, s.pockets]).toEqual([5, 4, 1]);     // six levels would make five slices
      expect(s.all_fully_constrained).toBe(true);
      expect(s.raw_leaves).toBe(0);
      expect(report.match).toBe("exact");
      expect(s.named_dimensions).toBe(1);                             // "Diameter" of the one hole; nothing is called L1 or X10
      // every dimension label has a place of its own: none lies on another
      expect(s.labels_placed).toBeGreaterThan(10);
      expect(s.label_overlaps).toBe(0);
    }, 180_000);

    it("a turned dish with 36 slots through its wall (157 faces): one slot and a PolarPattern, read in seconds", async () => {
      // Taking the slot faces off a solid like this in one call keeps the kernel busy for minutes; the
      // export then gave up and kept the part as fixed geometry. It is read by slicing instead.
      const { report } = await convert("ventdish");
      const s = report.stats as unknown as Stats;
      expect(s.raw_leaves).toBe(0);
      expect(report.parametric_volume_pct).toBe(100);
      expect([s.sketches, s.pd_revolutions, s.pockets, s.pd_patterns]).toEqual([3, 1, 2, 1]);   // dish, slot (x36), six holes
      expect(s.patterned_circles).toBe(6);
      expect(s.all_fully_constrained).toBe(true);
      expect(report.match).toBe("exact");
      expect(report.seconds as number).toBeLessThan(120);
    }, 240_000);

    it("a flange with hub, bore, bolt circle and keyway: every sketch constrained, the six bolt holes in one", async () => {
      const { report } = await convert("flange");
      const s = report.stats as unknown as Stats;
      expect(s.all_fully_constrained).toBe(true);
      expect(s.patterned_circles).toBeGreaterThanOrEqual(6);
      expect(s.label_overlaps).toBe(0);
      expect(s.raw_leaves).toBe(0);
      expect(report.match).toBe("exact");
      expect([s.bodies, s.part_workbench_bodies]).toEqual([1, 0]);
    }, 180_000);

    it("a PET bottle joined from stacked pieces (435 faces): cracks closed, the valleys ONE loft and ONE slot under a PolarPattern, each thread ridge turned about its own axis", async () => {
      // The solid has 31 000 mm2 of faces lying on each other inside it (where pieces that met flat were
      // joined), five valleys between its feet cut by two cutters that stop at the floor behind them, and
      // three thread ridges set at 3 degrees to the neck. All of it used to come out "(not parametric)".
      const { report } = await convert("petbottle");
      const s = report.stats as unknown as Stats;
      expect(s.raw_leaves).toBe(0);                                     // nothing kept as fixed geometry
      expect(report.parametric_volume_pct).toBe(100);
      expect([s.bodies, s.pd_revolutions, s.pd_lofts, s.pockets, s.pd_patterns, s.part_workbench_bodies]).toEqual([2, 6, 1, 1, 1, 0]);
      expect(s.all_fully_constrained).toBe(true);
      expect(s.cracks_closed).toBe(6);
      expect(s.crack_area).toBeGreaterThan(31_000);
      expect(report.notes).toEqual([expect.stringMatching(/^6 hidden cracks inside the model closed/)]);
      expect(["exact", "explained"]).toContain(report.match);
      expect(report.volume_deviation_pct as number).toBeLessThan(0.02);
      expect(report.area_deviation_pct as number).toBeLessThan(0.05);   // against the solid's surface without the cracks' faces
    }, 480_000);

    describe("a free-form solid, which no pad or turned profile says: a Loft through sketches of its sections", () => {
      it("a grip that is one free-form face between two flat ends: ONE loft, each section one closed spline", async () => {
        const { report } = await convert("freegrip");
        const s = report.stats as unknown as Stats;
        expect(s.raw_leaves).toBe(0);                                   // nothing kept as fixed geometry
        expect(report.parametric_volume_pct).toBe(100);
        expect([s.bodies, s.pd_lofts, s.section_lofts, s.part_workbench_bodies]).toEqual([1, 1, 1, 0]);
        expect(s.spline_sketches).toBe(s.sketches);
        expect(s.all_fully_constrained).toBe(true);                     // a spline is held by its poles
        expect(["exact", "explained"]).toContain(report.match);
        expect(report.volume_deviation_pct as number).toBeLessThan(0.05);
        expect(report.seconds as number).toBeLessThan(120);
      }, 240_000);

      it("a block with a hole and a free-form boss on it: Pad and Pocket as ever, and only the boss a loft", async () => {
        const { report } = await convert("freeboss");
        const s = report.stats as unknown as Stats;
        expect(s.raw_leaves).toBe(0);
        expect([s.bodies, s.pads, s.pockets, s.pd_lofts, s.part_workbench_bodies]).toEqual([1, 1, 1, 1, 0]);
        expect(s.sketches - s.spline_sketches).toBe(2);                 // the block's outline and its hole are lines and a circle
        expect(s.all_fully_constrained).toBe(true);
        expect(report.volume_deviation_pct as number).toBeLessThan(0.05);
      }, 240_000);
    });
  });

  describe("an imported STEP as a model the app can edit: its features as a script, its dimensions as parameters", () => {
    const script = async (name: string) => {
      const { fcstd, report } = await runParametricExport({ name, bodies: null, raws: {}, step: stepFixture(name), only: "script" });
      expect(fcstd).toBeNull();                                         // nothing is written: the script is the answer
      return { text: report.script as string, report, labels: (report.script_params as Array<{ label: string }>).map((p) => p.label) };
    };

    it("a tray: wall, floor, bosses and a blind hole, each with its own sizes - and the hole hangs from its boss", async () => {
      const { text, report, labels } = await script("tray");
      expect(report.script_complete).toBe(true);
      expect(report.script_left_out).toEqual([]);
      expect(labels).toEqual(expect.arrayContaining(["Height 25", "Length 80", "Width 60", "Height 5", "Depth 8", "Hole diameter 8"]));
      expect(text).toMatch(/^h1 = Param\.number\("Height 25", 25, /m);
      // the blind hole starts its depth below the top of the boss it is in, whatever height that boss is given
      expect(text).toMatch(/sketch\("xy", h\d+ - h\d+\)\n.*\.circle\(15, 0, d1 \/ 2\)/);
      expect(text.trim().split("\n").pop()).toMatch(/^body\d+$/);       // the script ends on the finished part
    }, 180_000);

    it("a block drilled right through in three directions: the holes have diameters, and no depth of their own", async () => {
      const { text, report, labels } = await script("crosshole");
      expect(report.script_complete).toBe(true);
      expect(labels.filter((l) => l.startsWith("Hole diameter")).length).toBe(3);
      expect(labels.some((l) => l.startsWith("Depth"))).toBe(false);    // through the part, however long it is made
      expect(text).toContain('sketch("yz"');
      expect(text).toContain('sketch("xz"');
    }, 180_000);

    it("a block filleted on every outer edge and then drilled: fillet() before the hole, its radius a parameter", async () => {
      const { text, report, labels } = await script("filletbox");
      expect(report.script_complete).toBe(true);
      expect(labels).toContain("Fillet radius 4");
      expect(text.indexOf("fillet(")).toBeLessThan(text.indexOf("subtract("));
    }, 180_000);

    it("a slotted dish: the turned profile, ONE slot under circularPattern with its count a parameter", async () => {
      const { text, report, labels } = await script("ventdish");
      expect(report.script_complete).toBe(true);
      expect(labels).toEqual(expect.arrayContaining(["Diameter 120", "Count 36", "Hole diameter 5"]));
      expect(text).toMatch(/circularPattern\(ring1, n1\)/);
      expect(text.match(/revolve\(/g)?.length).toBe(1);
    }, 240_000);

    it("the PET bottle: written with arcs and again with its outlines as drawn; cutters patterned one kind at a time under ONE count", async () => {
      const { text, report, labels } = await script("petbottle");
      expect(report.script_complete).toBe(true);
      expect(labels).toContain("Count 5");
      const plain = report.script_as_drawn as string;
      expect(text).toContain(".arc(");                                  // the file's facets rebuilt as arcs...
      expect(plain).not.toContain(".arc(");                             // ...and as they are (what the app's kernel can cut through)
      expect(plain.match(/circularPattern\(ring\d+, n1\)/g)?.length).toBe(2);
      expect(plain.match(/"Count 5/g)?.length).toBe(1);
      expect(plain.match(/"Diameter 25\.7/g)?.length).toBe(1);          // three ridges alike: one diameter
      expect(plain.match(/"Diameter 78\.4/g)?.length).toBe(1);          // the body and the part put back inside it: one diameter
    }, 480_000);

    it("a free-form grip: a loft through its sections, and - having no plain dimension - its overall size", async () => {
      const { text, report, labels } = await script("freegrip");
      expect(report.ok).toBe(true);
      expect(text).toMatch(/loft\(sk1, sk2, /);
      expect(labels).toEqual(["Size percent"]);
    }, 240_000);
  });

  /**
   * EVERY imported part is editable, and every parametric file is parametric (the user's rules,
   * 2026-10-12, on a moulding nothing could be read from: "every imported step files should be
   * editable … if user convert to parametric it only should download in parametric only").
   * `assumeUnread` makes the tray - which has good readings - meet the readings that are left
   * when a part has none.
   */
  describe("a part no pad, turned profile or loft is read from", () => {
    it("as a script: its round hole is a feature with its diameter, and the rest is kept exactly as it is - never left out", async () => {
      const { fcstd, report } = await runParametricExport({ name: "tray", bodies: null, raws: {}, step: stepFixture("tray"), only: "script", assumeUnread: true });
      expect(fcstd).toBeNull();
      expect(report.ok).toBe(true);
      const text = report.script as string;
      const named = text.match(/^solid1 = box\(80, 60, 25, "imported:([0-9a-f]{16})"\)$/m);
      expect(named).not.toBeNull();                                     // the piece: its size, and the name of its geometry
      const solids = report.script_solids as Record<string, string>;
      expect(Object.keys(solids)).toContain(named![1]);                 // ...which travels beside the script,
      expect(Buffer.from(solids[named![1]], "base64").toString("latin1")).toMatch(/^ISO-10303-21;/);     // as a STEP
      // ...and beside both, the part kept WHOLE (its hole still in it), for a kernel that does not rebuild the
      // part from the features: its size is the one parameter. A part is always handed over.
      const kept = report.script_kept as { script: string; fixed: Array<{ key: string }>; params: Array<{ label: string }> };
      const whole = kept.script.match(/^solid1 = box\(80, 60, 25, "imported:([0-9a-f]{16})"\)$/m);
      expect(whole).not.toBeNull();
      expect(whole![1]).not.toBe(named![1]);                            // (not the same geometry: this one has the hole)
      expect(Object.keys(solids).sort()).toEqual([named![1], whole![1]].sort());
      expect(kept.params.map((q) => q.label)).toEqual(["Size percent"]);
      expect(kept.fixed.map((f) => f.key)).toEqual([whole![1]]);
      expect((report.script_params as Array<{ label: string }>).map((q) => q.label)).toEqual(["Hole diameter 8"]);
      expect(text).toMatch(/\.circle\([-0-9., ]+d1 \/ 2\)/);
      expect(text).toMatch(/body1 = subtract\(solid1, cut1\)/);
      expect(report.script_fixed).toEqual([{ key: named![1], what: "solid", volume_mm3: expect.any(Number) }]);
      expect(report.script_left_out).toEqual([]);                       // nothing is missing from the model
      expect([report.script_checked, report.script_complete]).toEqual([true, true]);
    }, 300_000);

    it("as a file: sliced into pads along the direction it was made in - walls that run along it are exact - with its hole a Pocket; nothing is fixed geometry", async () => {
      const { fcstd, report } = await runParametricExport({ name: "tray", bodies: null, raws: {}, step: stepFixture("tray"), assumeUnread: true });
      expect(fcstd).not.toBeNull();
      const s = report.stats as Stats & { layers: number; pockets: number; pads: number };
      expect(s.raw_leaves).toBe(0);
      expect(s.layers).toBeGreaterThan(0);
      expect(s.pads).toBe(s.layers);                                    // one pad a run of slices with one outline
      expect(s.pads).toBeLessThanOrEqual(6);                            // (floor, wall and bosses change the outline four times)
      expect(s.pockets).toBe(1);
      expect(s.all_fully_constrained).toBe(true);
      expect(report.match).toBe("explained");                           // never "exact": the report says what it is
      expect(report.match_reasons).toEqual([expect.stringMatching(/pads? that (is a slice|are slices) of a shape no feature says/)]);
      expect(report.volume_deviation_pct as number).toBeLessThan(0.01); // the tray's walls are upright: its slices ARE the tray
      expect(report.parametric_volume_pct).toBe(100);
    }, 480_000);
  });

  describe("written to a modelling standard (a team's skill file)", () => {
    type Applied = { name: string; applied: string[]; violations: string[]; notes: string[]; met: boolean };

    it("the example company standard on a tray: features and sketches renamed, a parameter table the features take their values from", async () => {
      const { fcstd, report } = await runParametricExport({
        name: "tray", bodies: null, raws: {}, step: stepFixture("tray"), standards: standard("EXAMPLE-company-standard.md"),
      });
      const s = report.stats as unknown as Stats;
      const std = report.standards as Applied;
      expect(std.name).toBe("example-company-standard");
      expect(std.applied).toEqual(["document properties", "11 names", 'parameter table "Parameters": 6 values']);
      expect([std.violations, std.notes, std.met]).toEqual([[], [], true]);
      expect(s.table_values).toBe(6);                                   // four pads, a pocket, a hole diameter
      expect(report.match).toBe("exact");                               // the table changes no geometry
      // the file itself: the names the standard gives, and expressions onto the table
      const zip = fcstd!.toString("latin1");
      expect(zip.includes("Document.xml")).toBe(true);
    }, 180_000);

    it("the default standard changes nothing, and says the file meets it", async () => {
      const { report } = await runParametricExport({ name: "tray", bodies: null, raws: {}, step: stepFixture("tray"), standards: standard("SKILL.md") });
      const std = report.standards as Applied;
      expect(std.applied).toEqual([]);
      expect(std.met).toBe(true);
      expect((report.stats as unknown as Stats).table_values).toBe(0);
    }, 180_000);

    it("what a file does not meet is said: a free-form part under a standard that allows no deviation", async () => {
      const strict: StandardsJob = { name: "strict", version: "1", rules: { require: { max_volume_deviation_pct: 0, no_fixed_geometry: true } } };
      const { report } = await runParametricExport({ name: "freegrip", bodies: null, raws: {}, step: stepFixture("freegrip"), standards: strict });
      const std = report.standards as Applied;
      expect(std.met).toBe(false);
      expect(std.violations.join("; ")).toMatch(/volume 0\.\d+% from the model, the standard allows 0%/);
    }, 240_000);

    it("an imported part's parameters are labelled as the standard labels them", async () => {
      const { report } = await runParametricExport({
        name: "tray", bodies: null, raws: {}, step: stepFixture("tray"), only: "script", standards: standard("EXAMPLE-company-standard.md"),
      });
      const labels = (report.script_params as Array<{ label: string }>).map((p) => p.label);
      expect(labels).toEqual(expect.arrayContaining(["H1 height 25", "L1 length 80", "W1 width 60", "DP1 depth 8", "HD1 hole diameter 8"]));
      expect(report.script as string).toMatch(/Param\.number\("H1 height 25", 25, /);
      expect((report.standards as Applied).applied).toEqual(["parameter labels"]);
      expect(report.script_complete).toBe(true);
    }, 180_000);
  });

  it("refuses a request with neither a feature tree nor a STEP", async () => {
    await expect(runParametricExport({ name: "nothing" })).rejects.toThrow(/Nothing to convert/);
  });
});
