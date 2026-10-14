/**
 * DIRECT FIX — a dimension report's mismatches corrected in the model itself (direct-fix.ts).
 *
 * The user's question (2026-10-13): "can we edit STP directly based on mismatches identified".
 * Each case here goes the whole way: a model, a comparison with a drawing that finds it
 * different, the plan, the edited script, the solid built from it by the real kernel — and the
 * report made again on that solid, which is what says whether the correction landed.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { build } from "./evaluate";
import { runScript } from "./executor";
import type { CadNode } from "./dsl";
import { modelFacts } from "./model-facts";
import { computeModelMetrics, type DimsTarget } from "./dimensions";
import { buildDimensionReport, type EngineCallout, type EngineComparison } from "./dimension-report";
import { provideImportedSolid } from "./imported-solids";
import { OcctOps } from "./kernel/occt/ops";
import {
  applyDirectFix, applyDirectFixChecked, comparisonAfterFix, describeSolid, geometryEditBlock, planDirectFix, summariseFix,
  type FixPlan, type PlannedFix,
} from "./direct-fix";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let oc: any;
let ops: OcctOps;
let kernel: Parameters<typeof build>[1];

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const occtNode = require.resolve("opencascade.js/dist/node.js");
  const init = (await import(/* @vite-ignore */ pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<unknown>;
  oc = await init({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ops = new OcctOps(oc as any);
  kernel = ops as unknown as Parameters<typeof build>[1];
}, 180_000);

vi.setConfig({ testTimeout: 120_000 });
beforeEach(() => { ops.takeNotes(); });

const built = (script: string) => {
  const run = runScript(script);
  const mesh = ops.toMesh(build(run.node as CadNode, kernel) as never);
  return { run, topo: mesh.topologyMap, mesh: mesh.mesh };
};
const reportOf = (script: string, comparison: EngineComparison | null, target: DimsTarget | null = null) => {
  const b = built(script);
  const report = buildDimensionReport({
    metrics: computeModelMetrics(b.mesh), target, facts: modelFacts(b.topo),
    paramDefs: b.run.paramDefs, paramValues: {}, comparison, kernelNotes: [],
  });
  return { b, report };
};
/** Builds a script as the app does for a trial: the kernel's notes, or an error. */
const trial = async (code: string): Promise<string[]> => {
  ops.takeNotes();
  build(runScript(code).node as CadNode, kernel);
  return ops.takeNotes();
};
/** Report → plan → edited script → the report again, on the edited solid. */
const fix = async (script: string, comparison: EngineComparison | null, target: DimsTarget | null = null) => {
  const { b, report } = reportOf(script, comparison, target);
  const input = { report, topo: b.topo, paramDefs: b.run.paramDefs, paramValues: {}, noGeometryEdits: geometryEditBlock(script) };
  let plan = planDirectFix(input);
  // (as the app does: an overall size that ends in a curve is measured on the solid's surfaces before it is edited)
  const measuredExactly = plan.needsExactBox === true;
  if (measuredExactly) {
    ops.exactBoxNext = true;
    try { plan = planDirectFix({ ...input, exactBox: ops.toMesh(build(b.run.node as CadNode, kernel) as never).topologyMap.exactBox }); }
    finally { ops.exactBoxNext = false; }
  }
  const done = await applyDirectFixChecked(script, plan, {}, trial);
  const after = comparison ? comparisonAfterFix(comparison, { ...plan, fixes: done.applied }, done.renamed) : null;
  const again = reportOf(done.code, after, target);
  return { plan, done, before: report, after: again.report, facts: modelFacts(again.b.topo)!, measuredExactly };
};
const row = (callout: string, what: string, drawing: number, model: number | null, more: Partial<EngineCallout> = {}): EngineCallout =>
  ({ callout, what, drawing, model, parameter: null, basis: "measured", status: model === null ? "missing" : Math.abs(drawing - model) <= 0.05 ? "ok" : "mismatch", ...more });
const compared = (...callouts: EngineCallout[]): EngineComparison => ({ changed: false, summary: "compared with the drawing", callouts });
const lastLines = (code: string, n = 3) => code.trim().split("\n").slice(-n);

/** A base 40 x 30 x 10 with a 20 x 20 boss on it, to Z 20. */
const STEPPED = "base = box(40, 30, 10)\nboss = translate(box(20, 20, 12), 0, 0, 8)\np = union(base, boss)\np\n";

describe("a length the report says where to measure", () => {
  it("the overall height is short: the top face is moved — the row that agreed still agrees", async () => {
    const r = await fix(STEPPED, compared(
      row("22", "overall height", 22, 20, { at: { axis: "z", overall: true } }),
      row("10", "base thickness", 10, 10, { at: { axis: "z", from: 0, to: 10 } }),
    ));
    expect(r.before.verdict.mismatch).toBe(1);
    expect(r.plan.fixes.map((f) => f.says)).toEqual(["the flat face at Z 20.00 moves to Z 22.00 (+2.00)"]);
    expect(lastLines(r.done.code)).toEqual([
      "// direct edit — 22 (overall height): drawing 22.00, model 20.00 — the flat face at Z 20.00 moves to Z 22.00 (+2.00)",
      'fix1 = offset(p, 2, "z", 20)',
      "fix1",
    ]);
    expect(r.after.verdict).toMatchObject({ mismatch: 0, corrected: 1, match: 1 });
    expect(r.after.callouts[0]).toMatchObject({ status: "corrected", evidence: "measured", model: "22.00 (was 20.00)" });
    expect(r.after.callouts[1]).toMatchObject({ status: "match", evidence: "measured", model: 10 });
  });

  it("chain dimensions decide WHICH face: the one whose move puts every row right at once", async () => {
    // the drawing: base 12 thick, the boss 10 above it, 22 in all. The model's base is 10.
    const r = await fix(STEPPED, compared(
      row("22", "overall height", 22, 20, { at: { axis: "z", overall: true } }),
      row("12", "base thickness", 12, 10, { at: { axis: "z", from: 0, to: 10 } }),
      row("10", "boss height above the base", 10, 10, { at: { axis: "z", from: 10, to: 20 } }),
    ));
    expect(r.before.verdict.mismatch).toBe(2);
    // moving the top would leave the base at 10 and make the boss 12: the foot is what moves
    expect(r.plan.fixes).toHaveLength(1);
    expect(r.plan.fixes[0]).toMatchObject({ key: "c0", also: ["c1"], edit: { kind: "face", axis: "z", at: 0, distance: -2 } });
    expect(r.after.verdict).toMatchObject({ mismatch: 0, corrected: 2, match: 1 });
    expect(r.after.callouts[1]).toMatchObject({ status: "corrected", evidence: "measured" });
    expect(r.after.callouts[1]!.evidenceNote).toMatch(/Z -2\.00 and 10\.00: 12\.00 apart/);
    expect(r.facts.planes.z).toEqual([-2, 10, 20]);
  });

  it("a slot that is too narrow: one wall is moved, by coordinate — the face looks at the slot and moves into its own material", async () => {
    const slotted = "b = box(40, 30, 20)\np = subtract(b, translate(box(10, 40, 12), 0, 0, 8))\np\n";
    const r = await fix(slotted, compared(row("12", "slot width", 12, 10, { at: { axis: "x", from: -5, to: 5 } })));
    expect(r.plan.fixes[0]!.edit).toEqual({ kind: "face", axis: "x", at: 5, distance: 2 });
    expect(r.facts.planes.x).toEqual([-20, -5, 7, 20]);
    expect(r.after.verdict).toMatchObject({ mismatch: 0, corrected: 1 });
  });

  it("the app's own overall rows (the drawing's size against the bounding box) are corrected the same way, with no comparison at all", async () => {
    const r = await fix("b = box(40, 30, 20)\nb\n", null, { name: "Block", w: 40, d: 30, h: 21.5, source: "drawing" } as DimsTarget);
    expect(r.before.overall.find((o) => o.key === "o-h")).toMatchObject({ status: "mismatch", model: 20, drawing: 21.5 });
    expect(r.plan.fixes[0]).toMatchObject({ key: "o-h", edit: { kind: "face", axis: "z", at: 20, distance: 1.5 } });
    expect(r.after.overall.find((o) => o.key === "o-h")).toMatchObject({ status: "match", model: 21.5 });
    expect(r.after.verdict.mismatch).toBe(0);
  });

  it("a part with no flat end is made longer where its cross-section is constant — and shorter there too", async () => {
    const capsule =
      "c = translate(rotateY(cylinder(40, 10, 10), 90), -20, 0, 0)\np = union(c, translate(sphere(10), -20, 0, 0))\n" +
      "p = union(p, translate(sphere(10), 20, 0, 0))\np\n";
    const solid = describeSolid(built(capsule).topo)!;
    expect(solid.flats.x).toEqual([]);
    // (the cylinder between the two balls, less a margin at each end: where a face ends is known to the mesh's accuracy)
    expect(solid.zones.x).toHaveLength(1);
    expect(solid.zones.x[0]!.from).toBeCloseTo(-19.75, 1);
    expect(solid.zones.x[0]!.to).toBeCloseTo(19.75, 1);
    expect(solid.zones.x[0]!.leanDeg).toBe(0);
    const longer = await fix(capsule, compared(row("64", "overall length", 64, 60, { at: { axis: "x", overall: true } })));
    // the report reads the length off triangles (a hair short of 60 on the round ends): the edit is planned from the kernel's own measure
    expect(longer.before.callouts[0]!.model).not.toBe(60);
    expect(longer.measuredExactly).toBe(true);
    expect(longer.plan.fixes[0]!.edit).toEqual({ kind: "stretch", axis: "x", at: 0, distance: 4, carry: "above", leanDeg: 0 });
    expect(lastLines(longer.done.code, 2)).toEqual(['fix1 = offset(p, 4, "x", 0, "above")', "fix1"]);
    expect(longer.after.callouts[0]).toMatchObject({ status: "corrected", evidence: "measured" });
    const shorter = await fix(capsule, compared(row("56", "overall length", 56, 60, { at: { axis: "x", overall: true } })));
    expect(shorter.plan.fixes[0]!.edit).toEqual({ kind: "stretch", axis: "x", at: 2, distance: -4, carry: "above", leanDeg: 0 });
    expect(shorter.plan.fixes[0]!.says).toMatch(/shortened by 4\.00 along X: what lies between X -2\.00 and 2\.00 is taken out/);
    expect(shorter.after.verdict).toMatchObject({ mismatch: 0, corrected: 1 });
    expect(shorter.done.failed).toEqual([]);
  });

  it("is not edited where the solid cannot take it — and the reason is the solid's, not a guess", async () => {
    const ball = await fix("s = sphere(10)\ns\n", compared(row("22", "diameter over all", 22, 20, { at: { axis: "x", overall: true } })));
    expect(ball.plan.fixes).toEqual([]);
    expect(ball.plan.skipped[0]!.why).toMatch(/does not end in a flat face along X.*no stretch along X where its walls run straight/s);
    expect(ball.done.code).toBe("s = sphere(10)\ns\n");
    // a place the solid has no face at: the row is of another solid, and nothing is moved for it
    const stale = await fix("b = box(40, 30, 20)\nb\n", compared(row("8", "step height", 8, 7, { at: { axis: "z", from: 0, to: 7 } })));
    expect(stale.plan.fixes).toEqual([]);
    expect(stale.plan.skipped[0]!.why).toMatch(/no flat face at Z 7\.00 \(its flat faces square to Z: 0\.00, 20\.00\)/);
    // a length with no place at all
    const nowhere = await fix("b = box(40, 30, 20)\nb\n", compared(row("18", "hole to edge", 18, 17)));
    expect(nowhere.plan.skipped[0]!.why).toMatch(/does not say between which two faces/);
  });
});

describe("a diameter", () => {
  const holed = (d: string) => `b = box(40, 30, 8)\np = subtract(b, translate(cylinder(12, ${d}, ${d}), -10, 0, -2))\np = subtract(p, translate(cylinder(12, ${d}, ${d}), 10, 0, -2))\np\n`;

  it("held by a parameter: the parameter is set — and its label keeps carrying the value", async () => {
    const script = 'd = Param.number("Hole diameter 6", 6, 1, 20, 0.1)\n' + holed("d / 2");
    const r = await fix(script, compared(row("2X Ø6.5", "mounting holes", 6.5, 6, { parameter: "Hole diameter 6", basis: "parameter" })));
    expect(r.plan.fixes[0]).toMatchObject({ edit: { kind: "param", label: "Hole diameter 6", newLabel: "Hole diameter 6.5", from: 6, to: 6.5 } });
    expect(r.done.code.split("\n")[0]).toBe('d = Param.number("Hole diameter 6.5", 6.5, 1, 20, 0.1)');
    expect(r.done.renamed).toEqual({ "Hole diameter 6": "Hole diameter 6.5" });
    expect(r.after.callouts[0]).toMatchObject({ status: "corrected", parameter: "Hole diameter 6.5", model: "6.50 (was 6.00)" });
    expect(r.facts.cylinders).toEqual([{ radius: 3.25, count: 2 }]);
  });

  it("with no parameter (a part kept from a file): the holes themselves are resized, when the solid has the callout's count", async () => {
    const r = await fix(holed("3"), compared(row("2X Ø6.5", "mounting holes", 6.5, 6)));
    expect(r.plan.fixes[0]).toMatchObject({ says: "2 holes Ø6.00 → Ø6.50", edit: { kind: "round", radius: 3, delta: 0.25, count: 2, what: "hole" } });
    expect(lastLines(r.done.code, 2)).toEqual(['fix1 = offset(p, 0.25, "r", 3)', "fix1"]);
    expect(r.after.callouts[0]).toMatchObject({ status: "corrected", evidence: "measured" });
    expect(r.facts.cylinders).toEqual([{ radius: 3.25, count: 2 }]);
  });

  it("a RADIUS callout is never taken for holes that happen to have that radius", async () => {
    // "2X R3" on the plate's corners, say: the solid's only R3 faces are its two Ø6 holes
    const r = await fix(holed("3"), compared(row("2X R3.5", "corner rounds", 3.5, 3)));
    expect(r.plan.fixes).toEqual([]);
    expect(r.plan.skipped[0]!.why).toMatch(/a round between two faces cannot be given another radius/);
    expect(r.facts.cylinders).toEqual([{ radius: 3, count: 2 }]);
  });

  it("is left alone when the count does not say which holes", async () => {
    const r = await fix(holed("3"), compared(row("Ø6.5", "locating hole", 6.5, 6)));
    expect(r.plan.fixes).toEqual([]);
    expect(r.plan.skipped[0]!.why).toMatch(/the callout says 1, the solid has 2 round faces of Ø6\.00/);
  });
});

describe("what a direct edit does not do, it says", () => {
  it("a round between two faces, an angle, a feature that is not there, a weight", async () => {
    const rounded = "b = box(40, 30, 20)\np = fillet(b, 2)\np\n";
    const r = await fix(rounded, compared(
      row("R3", "all outside edges", 3, 2),
      row("3°", "draft on the walls", 3, 0),
      row("Ø5", "vent hole", 5, null),
    ), { name: "Cover", w: 40, d: 30, h: 20, massG: 500, material: "ABS", source: "drawing" } as DimsTarget);
    expect(r.plan.fixes).toEqual([]);
    const why = Object.fromEntries(r.plan.skipped.map((s) => [s.callout, s.why]));
    expect(why["R3"]).toMatch(/a round between two faces cannot be given another radius by a direct edit/);
    expect(why["3°"]).toMatch(/an angle .* is not changed by a direct edit/);
    expect(why["Ø5"]).toMatch(/does not have this feature/);
    expect(r.plan.skipped.find((s) => s.key === "o-massG")!.why).toMatch(/a weight follows from the volume/);
    expect(r.plan.mismatches).toBe(r.plan.skipped.length);
    expect(summariseFix(r.plan, r.done)).toMatch(/^Direct fix: 4 cannot be corrected by a direct edit/);
  });

  it("a model that is an assembly of bodies, or whose result is written over several lines, takes parameters only", () => {
    expect(geometryEditBlock('a = body("lid", box(10, 10, 2))\nassembly(a)\n')).toMatch(/assembly of bodies/);
    expect(geometryEditBlock("b = box(10, 10, 2)\nsubtract(\n  b,\n  cylinder(5, 1, 1))\n")).toMatch(/over several lines/);
    expect(geometryEditBlock("// nothing\n")).toMatch(/no model script/);
    expect(geometryEditBlock(STEPPED)).toBeNull();
  });
});

describe("writing the edits into the script", () => {
  const face = (n = 1): PlannedFix => ({
    key: `c${n}`, callout: "22", what: "overall height", drawing: 22, model: 20, also: [],
    edit: { kind: "face", axis: "z", at: 20, distance: 2 }, says: "the flat face at Z 20.00 moves to Z 22.00 (+2.00)",
  });

  it("after the script's own result, whatever form that has — and numbered on from edits made before", () => {
    expect(lastLines(applyDirectFix("b = box(4, 4, 20)\nsubtract(b, cylinder(30, 1, 1))\n", [face()]).code, 2))
      .toEqual(['fix1 = offset((subtract(b, cylinder(30, 1, 1))), 2, "z", 20)', "fix1"]);
    expect(lastLines(applyDirectFix("const b = box(4, 4, 20);\nreturn b;\n", [face()]).code, 2)).toEqual(['fix1 = offset(b, 2, "z", 20)', "fix1"]);
    expect(lastLines(applyDirectFix("b = box(4, 4, 20)\n", [face()]).code, 3)).toEqual(expect.arrayContaining(['fix1 = offset(b, 2, "z", 20)', "fix1"]));
    const twice = applyDirectFix(applyDirectFix("b = box(4, 4, 20)\nb\n", [face()]).code, [{ ...face(2), edit: { kind: "round", radius: 1, delta: 0.5, count: 1, what: "hole" } }]);
    expect(lastLines(twice.code, 2)).toEqual(['fix2 = offset(fix1, 0.5, "r", 1)', "fix2"]);
    expect(twice.lines).toEqual(['fix2 = offset(fix1, 0.5, "r", 1)']);
    // every script this writes runs
    expect(() => runScript(twice.code)).not.toThrow();
  });

  it("PARAMS as it stands is written in first: the edited script is the model on screen", () => {
    const script = 'h = Param.number("Height", 20, 5, 60, 1)\nb = box(4, 4, h)\nb\n';
    const out = applyDirectFix(script, [{ ...face(), edit: { kind: "face", axis: "z", at: 25, distance: 2 } }], { Height: 25 });
    expect(out.code.split("\n")[0]).toBe('h = Param.number("Height", 25, 5, 60, 1)');
  });

  it("a parameter set past its range takes the range with it; a label another parameter already has is not taken", () => {
    const script = 'a = Param.number("Hole diameter 6", 6, 1, 8, 0.1)\nb = Param.number("Hole diameter 9", 9, 1, 20, 0.1)\np = box(a, b, 2)\np\n';
    const set = (to: number, newLabel: string): PlannedFix => ({ ...face(), edit: { kind: "param", label: "Hole diameter 6", newLabel, from: 6, to } });
    expect(applyDirectFix(script, [set(12, "Hole diameter 12")]).code.split("\n")[0]).toBe('a = Param.number("Hole diameter 12", 12, 1, 36, 0.1)');
    const { report, b } = reportOf(script, compared(row("Ø9", "bore", 9, 6, { parameter: "Hole diameter 6", basis: "parameter" })));
    const plan = planDirectFix({ report, topo: b.topo, paramDefs: b.run.paramDefs, paramValues: {} });
    expect(plan.fixes[0]!.edit).toMatchObject({ kind: "param", label: "Hole diameter 6", newLabel: "Hole diameter 6", to: 9 });
  });
});

describe("every edit is proven by a build before it is kept", () => {
  it("one the kernel cannot make is left out and said; the others are made", async () => {
    const { report, b } = reportOf(STEPPED, compared(row("22", "overall height", 22, 20, { at: { axis: "z", overall: true } })));
    const good = planDirectFix({ report, topo: b.topo, paramDefs: [], paramValues: {} }).fixes[0]!;
    const bad: PlannedFix = { key: "c9", callout: "7", what: "a step that is not there", drawing: 7, model: 6, also: [], edit: { kind: "face", axis: "x", at: 3, distance: 1 }, says: "the flat face at X 3.00 moves to X 4.00 (+1.00)" };
    const later: PlannedFix = { ...bad, key: "c10", callout: "9", edit: { kind: "face", axis: "x", at: 20, distance: 1 } };
    const plan: FixPlan = { fixes: [bad, good, later], skipped: [], mismatches: 3 };
    const done = await applyDirectFixChecked(STEPPED, plan, {}, trial);
    expect(done.applied).toEqual([good]);
    expect(done.failed.map((f) => f.fix.key)).toEqual(["c9", "c10"]);
    expect(done.failed[0]!.why).toMatch(/the solid has no flat face square to X at 3/);
    // (planned on top of the one that failed, along the same axis: its place is no longer known)
    expect(done.failed[1]!.why).toMatch(/planned after an edit along X that could not be made/);
    expect(lastLines(done.code, 2)).toEqual(['fix1 = offset(p, 2, "z", 20)', "fix1"]);
    expect(summariseFix(plan, done)).toMatch(/^Direct fix: 1 mismatch corrected directly in the model · 2 could not be made/);
  });

  it("one the kernel makes with a flaw it notes (a step at the joint) is not a correction: it is left out", async () => {
    // a drafted block shortened in its body: the two ends do not have one cross-section
    const drafted = "b = box(40, 30, 60)\np = draft(b, { angle: 3 })\np\n";
    const shorten: PlannedFix = {
      key: "c0", callout: "50", what: "overall height", drawing: 50, model: 60, also: [],
      edit: { kind: "stretch", axis: "z", at: 30, distance: -10, carry: "above", leanDeg: 3 }, says: "shortened by 10.00 along Z",
    };
    const done = await applyDirectFixChecked(drafted, { fixes: [shorten], skipped: [], mismatches: 1 }, {}, trial);
    expect(done.applied).toEqual([]);
    expect(done.failed[0]!.why).toMatch(/cross-section is not the same.*a step is left/s);
    expect(done.code.trim()).toBe(drafted.trim());
    // ...and the planner does not propose it in the first place: with draft, a part is only LENGTHENED in its body
    const { report, b } = reportOf(drafted, compared(row("50", "overall height", 50, 60, { at: { axis: "z", overall: true } })));
    const plan = planDirectFix({ report, topo: b.topo, paramDefs: [], paramValues: {} });
    expect(plan.fixes.map((f) => f.edit.kind)).toEqual(["face"]);
  });
});

describe("a part kept from an imported STEP file", () => {
  it("is corrected where the drawing says it differs: its height, the width of its hole — on the file's own geometry", async () => {
    const source = build(runScript(
      "b = box(40, 30, 20)\np = fillet(b, 2)\np = subtract(p, translate(cylinder(30, 3, 3), 8, 0, -5))\np",
    ).node as CadNode, kernel);
    const key = "f1c5ed00d1ec7000";
    provideImportedSolid(key, ops.toStep(source as never));
    const imported =
      "// Cover: read from the STEP file.\n" +
      `solid1 = box(40, 30, 20, "imported:${key}")\nsolid1\n`;
    const r = await fix(imported, compared(
      row("21.5", "overall height", 21.5, 20, { at: { axis: "z", overall: true } }),
      row("Ø7", "cable hole", 7, 6),
      row("40", "overall length", 40, 40, { at: { axis: "x", overall: true } }),
    ));
    expect(r.before.verdict.mismatch).toBe(2);
    expect(r.plan.fixes.map((f) => f.edit.kind)).toEqual(["face", "round"]);
    expect(r.done.failed).toEqual([]);
    expect(lastLines(r.done.code, 5).filter((l) => !l.startsWith("//"))).toEqual([
      'fix1 = offset(solid1, 1.5, "z", 20)',
      'fix2 = offset(fix1, 0.5, "r", 3)',
      "fix2",
    ]);
    // the kept piece's own line is untouched
    expect(r.done.code).toContain(`solid1 = box(40, 30, 20, "imported:${key}")`);
    expect(r.after.verdict).toMatchObject({ mismatch: 0, corrected: 2, match: 1 });
    expect(r.after.model.metrics!.h).toBeCloseTo(21.5, 2);
    expect(r.facts.cylinders.some((c) => c.radius === 3.5)).toBe(true);
    expect(summariseFix(r.plan, r.done)).toBe(
      "Direct fix: 2 mismatches corrected directly in the model. The rows are measured again on the edited solid; Export ▾ → STEP gives the corrected file.",
    );
  });
});
