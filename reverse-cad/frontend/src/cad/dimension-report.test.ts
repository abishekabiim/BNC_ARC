/**
 * The dimension report: the drawing's callouts against the model on screen, and how each row
 * is known. A row must never say more than was checked — that is what these hold.
 */
import { describe, expect, it } from "vitest";
import {
  attentionCount, buildDimensionReport, calloutCount, calloutKind, reportToCsv, signed, verdictBreakdown,
  type EngineCallout, type ReportInput,
} from "./dimension-report";
import type { ModelFacts } from "./model-facts";
import type { ModelMetrics } from "./dimensions";

const metrics: ModelMetrics = { w: 92, d: 60, h: 32, diagonal: 114.4, volumeMm3: 36164.3, surfaceAreaMm2: 21000, triangleCount: 1000, meshCount: 1 };
const facts: ModelFacts = {
  faceCount: 40, edgeCount: 90, bodyCount: 1,
  surfaces: [{ type: "plane", count: 20 }, { type: "cylinder", count: 12 }],
  cylinders: [{ radius: 32, count: 2 }, { radius: 10, count: 1 }, { radius: 6, count: 1 }],
  spheres: [{ radius: 30, count: 1 }],
  cones: [],
  circles: [{ radius: 6, count: 2 }, { radius: 4, count: 6 }],
  planes: { x: [-60, 32], y: [-2, 2], z: [0, 4] },
  tilted: [{ from: "z", angleDeg: 1.5, count: 8 }],
  sharp: { count: 0, total: 90, at: [], room: 0 },
};
const row = (callout: string, status: string, drawing: number | string | null, model: number | string | null, extra: Partial<EngineCallout> = {}): EngineCallout =>
  ({ callout, what: "", parameter: null, drawing, model, status, ...extra });
const paramDefs = [
  { label: "Wall thickness 4", defaultVal: 4, min: 1, max: 12, step: 0.1 },
  { label: "Boss bore dia 12", defaultVal: 12, min: 2, max: 30, step: 0.1 },
];
const input = (callouts: EngineCallout[], over: Partial<ReportInput> = {}): ReportInput => ({
  metrics, target: { name: "Knob", w: 92, d: 60, h: 32 }, facts, paramDefs, paramValues: {},
  comparison: { changed: false, summary: "", callouts }, now: 0, ...over,
});

describe("what kind of callout it is", () => {
  it("is read from how it is written", () => {
    expect(calloutKind("2X R4.00")).toBe("radius");
    expect(calloutKind("SR30")).toBe("radius");
    expect(calloutKind("Ø12.00 THRU")).toBe("diameter");
    expect(calloutKind("120.00°")).toBe("angle");
    expect(calloutKind("92.00")).toBe("length");
    expect(calloutKind("4.00 WALL THICKNESS TYP.")).toBe("length");
    expect(calloutKind("3X 4.00")).toBe("length");
    expect(calloutKind("ALL EDGES FILLETED")).toBe("other");
    expect(calloutKind("BREAK EDGES R0.5")).toBe("radius");            // a radius in a note is still a radius
  });
});

describe("the overall size", () => {
  it("is measured on the solid and held against the drawing's", () => {
    const r = buildDimensionReport(input([]));
    expect(r.overall.map((o) => [o.what, o.drawing, o.model, o.status, o.evidence])).toEqual([
      ["Overall size along X", 92, 92, "match", "measured"],
      ["Overall size along Y", 60, 60, "match", "measured"],
      ["Overall size along Z", 32, 32, "match", "measured"],
    ]);
    expect(r.verdict).toMatchObject({ total: 3, match: 3, mismatch: 0, ok: true, headline: "All 3 dimensions match the drawing" });
  });

  it("a model 6 mm short is a mismatch, with the difference", () => {
    const r = buildDimensionReport(input([], { metrics: { ...metrics, h: 26 } }));
    const z = r.overall[2]!;
    expect([z.status, z.delta]).toEqual(["mismatch", -6]);
    expect(r.verdict).toMatchObject({ mismatch: 1, ok: false, headline: "1 of 3 dimensions does not match the drawing" });
  });

  it("weight is compared only when the drawing names a material", () => {
    expect(buildDimensionReport(input([], { target: { w: 92, massG: 100 } })).overall.map((o) => o.what)).toEqual(["Overall size along X"]);
    const steel = buildDimensionReport(input([], { target: { w: 92, massG: 283.9, material: "Mild steel" } }));
    expect(steel.overall.map((o) => [o.what, o.status])).toEqual([["Overall size along X", "match"], ["Weight", "match"]]);   // 36.164 cm³ × 7.85
    // a steel named only by its standard is steel; a material the app does not know is not weighed at all —
    // never as the default aluminium (the battery box door's "IS 513 CR3" read 309 g for an 898 g part)
    const cr3 = buildDimensionReport(input([], { target: { w: 92, massG: 283.9, material: "IS 513 CR3, THK 1.6 mm" } }));
    expect(cr3.overall.map((o) => [o.what, o.status])).toEqual([["Overall size along X", "match"], ["Weight", "match"]]);
    const odd = buildDimensionReport(input([], { target: { w: 92, massG: 283.9, material: "Unobtainium 9" } }));
    expect(odd.overall.map((o) => o.what)).toEqual(["Overall size along X"]);
    expect(odd.model.material).toMatch(/"Unobtainium 9" is not a material this app knows, so the weight is not compared/);
  });
});

describe("how a row is known", () => {
  it("measured: a hole in the callout's count — and a radius that merely exists is only 'on the solid'", () => {
    const r = buildDimensionReport(input([row("R32.00", "ok", 32, 32), row("Ø12.00", "ok", 12, 12), row("2X R4.00", "ok", 4, 4), row("R30.00", "ok", 30, 30), row("2X Ø12.00", "ok", 12, 12)]));
    expect(r.callouts.map((c) => [c.evidence, c.evidenceNote])).toEqual([
      ["found", "the solid has R32.00: 2 cylindrical faces"],
      ["measured", "1 cylindrical face of Ø12.00 on the solid — the callout's count"],
      ["found", "the solid has R4.00: 6 circular edges"],                 // which edges they are, the kernel does not say
      ["found", "the solid has R30.00: 1 spherical face"],
      ["found", "the solid has Ø12.00: 1 cylindrical face, 2 circular edges"],   // two were called for: one hole is not a measurement of two
    ]);
    expect(calloutCount("4X Ø6 THRU")).toBe(4);
    expect(calloutCount("Ø6")).toBe(1);
    expect(verdictBreakdown(r.verdict)).toBe("4 measured on the solid · 4 found on the solid · 0 held by a parameter · 0 stated by the engine");
  });

  it("measured: a length, at the place the row names — the whole extent, or two flat faces of the solid", () => {
    const r = buildDimensionReport(input([
      row("92.00", "ok", 92, 92, { at: { axis: "x", overall: true } }),
      row("4.00", "ok", 4, 4, { what: "recess", at: { axis: "z", from: 0, to: 4 } }),
      row("4.00", "ok", 4, 4, { what: "rib thickness", at: { axis: "y", from: -2, to: 2 } }),
    ]));
    expect(r.callouts.map((c) => [c.status, c.evidence, c.evidenceNote])).toEqual([
      ["match", "measured", "overall X extent of the solid: 92.00"],
      ["match", "measured", "flat faces of the solid at Z 0.00 and 4.00: 4.00 apart"],
      ["match", "measured", "flat faces of the solid at Y -2.00 and 2.00: 4.00 apart"],
    ]);
  });

  it("a length with no place named is not called measured, however many 4.00s the solid has", () => {
    const r = buildDimensionReport(input([row("4.00", "ok", 4, 4, { what: "wall", parameter: "Wall thickness 4" }), row("4.00", "ok", 4, 4, { what: "recess" })]));
    expect(r.callouts.map((c) => c.evidence)).toEqual(["parameter", "engine"]);
  });

  it("the place decides: faces that measure another distance are a mismatch, faces that are not there settle nothing", () => {
    const r = buildDimensionReport(input([
      row("5.00", "ok", 5, 5, { what: "rib thickness", at: { axis: "y", from: -2, to: 2 } }),     // the ribs are 4 thick on the solid
      row("6.00", "ok", 6, 6, { what: "step", at: { axis: "z", from: 4, to: 10 } }),               // no face at Z 10
      row("3.00", "mismatch", 3, 4, { what: "recess", at: { axis: "z", from: 0, to: 4 } }),        // the engine's own finding, measured
    ]));
    expect(r.callouts[0]).toMatchObject({ status: "mismatch", model: 4, delta: -1, evidence: "measured" });
    expect(r.callouts[1]).toMatchObject({ status: "unclear", evidence: "engine" });
    expect(r.callouts[1]!.evidenceNote).toBe("the engine names flat faces at Z 4.00 and 10.00; the solid has none at 10.00");
    expect(r.callouts[2]).toMatchObject({ status: "mismatch", model: 4, delta: 1, evidence: "measured" });
  });

  it("parameter: the script's parameter holds the value, and the solid has nothing to say", () => {
    const r = buildDimensionReport(input([row("4.00 WALL", "ok", 4, 4, { parameter: "Wall thickness 4" })], { facts: null }));
    expect(r.callouts[0]).toMatchObject({ status: "match", evidence: "parameter", evidenceNote: "PARAMS · Wall thickness 4 = 4.00" });
  });

  it("engine: nothing here confirms it, and the report says so", () => {
    const r = buildDimensionReport(input([row("120.00°", "ok", 120, 120, { basis: "derived" }), row("R7", "ok", 7, 7)]));
    expect(r.callouts.map((c) => [c.unit, c.evidence, c.evidenceNote])).toEqual([
      ["°", "engine", "derived by the engine from the script"],
      ["mm", "engine", "stated by the engine, not measured here"],     // no face or edge of R7 on the solid
    ]);
    expect(r.verdict).toMatchObject({ measured: 3, byParameter: 0, byEngine: 2 });   // (the three overall sizes are measured)
  });
});

describe("a mismatch is never passed over", () => {
  it("the engine's mismatch and missing rows count against the model", () => {
    const r = buildDimensionReport(input([
      row("R1.00", "mismatch", 1, 0.9, { what: "boss root round — R1 does not fit beside the channel corner" }),
      row("Ø5", "missing", 5, null, { what: "pilot hole" }),
      row("15?", "unclear", null, null),
    ]));
    expect(r.callouts.map((c) => c.status)).toEqual(["mismatch", "mismatch", "unclear"]);
    expect(r.callouts[0]!.delta).toBeCloseTo(-0.1, 9);
    expect(r.verdict).toMatchObject({ total: 6, mismatch: 2, unclear: 1, ok: false, headline: "2 of 6 dimensions do not match the drawing" });
    expect(attentionCount(r.engine ? { changed: false, summary: "", callouts: [row("R1", "mismatch", 1, 0.9), row("Ø5", "missing", 5, null)] } : null)).toBe(2);
  });

  it("an 'ok' whose own two figures differ is a mismatch", () => {
    const r = buildDimensionReport(input([row("45", "ok", 45, 50, { what: "overall height" })]));
    expect(r.callouts[0]).toMatchObject({ status: "mismatch", delta: 5 });
    expect(r.callouts[0]!.evidenceNote).toMatch(/^reported as agreeing, but the two figures differ/);
  });

  it("a parameter edited in PARAMS shows at once, against the drawing", () => {
    const callouts = [row("4.00 WALL", "ok", 4, 4, { parameter: "Wall thickness 4" }), row("Ø12.00", "ok", 12, 12, { parameter: "Boss bore dia 12" })];
    const edited = buildDimensionReport(input(callouts, { paramValues: { "Wall thickness 4": 5 }, facts: null }));
    expect(edited.callouts[0]).toMatchObject({ status: "mismatch", model: 5, delta: 1, evidence: "parameter" });
    expect(edited.callouts[0]!.evidenceNote).toBe("PARAMS · Wall thickness 4 = 5.00 (edited — it was 4.00 when compared)");
    expect(edited.callouts[1]!.status).toBe("match");
    expect(edited.model.params[0]).toEqual({ label: "Wall thickness 4", value: 5, defaultVal: 4, edited: true });
    // ...and the top bar's flag counts it without the window being open
    const comparison = { changed: false, summary: "", callouts };
    expect(attentionCount(comparison, [], { defs: paramDefs, values: {} })).toBe(0);
    expect(attentionCount(comparison, [], { defs: paramDefs, values: { "Wall thickness 4": 5 } })).toBe(1);
  });

  it("a model compared with PARAMS already edited is linked to the value it had then", () => {
    // compared at 5 (the engine found 5 against the drawing's 4); set back to 4 afterwards
    const callouts = [row("4.00 WALL", "mismatch", 4, 5, { parameter: "Wall thickness 4" })];
    const still = buildDimensionReport(input(callouts, { paramValues: { "Wall thickness 4": 5 }, paramValuesThen: { "Wall thickness 4": 5 }, facts: null }));
    expect(still.callouts[0]).toMatchObject({ status: "mismatch", model: 5 });
    const fixed = buildDimensionReport(input(callouts, { paramValues: { "Wall thickness 4": 4 }, paramValuesThen: { "Wall thickness 4": 5 }, facts: null }));
    expect(fixed.callouts[0]).toMatchObject({ status: "match", model: 4 });
  });

  it("what the kernel could not build as written fails the verdict even when every figure agrees", () => {
    const r = buildDimensionReport(input([row("R32.00", "ok", 32, 32)], { kernelNotes: ["fillet R8: 24 of 48 edges could NOT be rounded"] }));
    expect(r.verdict).toMatchObject({ mismatch: 0, ok: false, headline: "The dimensions match, but the kernel could not build 1 feature as written" });
    expect(attentionCount({ changed: false, summary: "", callouts: [] }, ["x"])).toBe(1);
  });
});

describe("a corrected row", () => {
  it("shows what the model has now and what it had", () => {
    const r = buildDimensionReport(input([row("Ø12.00", "corrected", 12, 10, { parameter: "Boss bore dia 12" })]));
    expect(r.callouts[0]).toMatchObject({ status: "corrected", model: "12.00 (was 10.00)", delta: null, evidence: "measured" });
    expect(r.verdict.corrected).toBe(1);
    expect(r.verdict.ok).toBe(true);
  });
});

describe("a draft angle", () => {
  it("is found on the solid as faces that lean by it - and is only the engine's word when none do", () => {
    const r = buildDimensionReport(input([row("(1.5°)", "ok", 1.5, 1.5, { what: "draft on the walls" }), row("3°", "ok", 3, 3, { what: "taper" })]));
    expect(r.callouts.map((c) => [c.kind, c.status, c.evidence, c.evidenceNote])).toEqual([
      ["angle", "match", "found", "the solid has 8 flat faces leaning 1.50° from Z"],
      ["angle", "match", "engine", "stated by the engine, not measured here"],
    ]);
  });

  it("left out of the model is a mismatch, whatever the solid has", () => {
    const r = buildDimensionReport(input([row("(1.5°)", "missing", 1.5, 0, { what: "walls are vertical" })], { facts: { ...facts, tilted: [] } }));
    expect(r.callouts[0]).toMatchObject({ status: "mismatch", delta: -1.5 });
    expect(r.verdict.ok).toBe(false);
  });
});

describe("a difference as it is written", () => {
  it("carries its sign, and one that rounds to nothing is not written as minus nothing", () => {
    expect([signed(2), signed(-0.1), signed(0), signed(-0.0003), signed(0.004)]).toEqual(["+2.00", "-0.10", "+0.00", "+0.00", "+0.00"]);
  });
});

describe("nothing to compare with", () => {
  it("is said, not shown as agreement", () => {
    const r = buildDimensionReport({ metrics, target: null, facts, paramDefs: [], paramValues: {}, comparison: null, now: 0 });
    expect(r.verdict).toMatchObject({ total: 0, ok: null });
    expect(r.verdict.headline).toMatch(/^No drawing figures to compare with/);
    expect(r.engine).toBeNull();
    expect(r.title).toBe("Model");
  });
});

describe("the report as files", () => {
  const r = buildDimensionReport(input(
    [row("R1.00", "mismatch", 1, 0.9, { what: 'boss root, "ALL FILLETS" note <red>' }), row("Ø12.00", "ok", 12, 12)],
    { drawingName: "knob.jpg", drawingPages: 1 },
  ));

  it("CSV: one line per row, quoted where it must be", () => {
    const lines = reportToCsv(r).trim().split("\r\n");
    expect(lines).toHaveLength(1 + 3 + 2);
    expect(lines[0]).toBe("#,Callout,What it dimensions,Drawing,Model,Difference,Unit,Result,Checked by,Evidence,Parameter");
    expect(lines[4]).toBe('4,R1.00,"boss root, ""ALL FILLETS"" note <red>",1.00,0.90,-0.10,mm,MISMATCH,Engine,"stated by the engine, not measured here",');
  });
});
