/**
 * What the app says about a drawing check and about a loaded standard, and the script it
 * sends to be checked.
 */
import { describe, expect, it } from "vitest";
import { summariseDrawingCheck, summariseStandards, type DrawingCheck, type StandardsInfo } from "../api";
import { bakeParamValues, hasModelLines } from "./bake-params";
import { summariseParametricReport } from "./export/parametricPayload";

describe("the script that goes to be checked", () => {
  const script = [
    'h1 = Param.number("Height 25", 25, 5, 75, 0.1)',
    'd1 = Param.number("Hole diameter 8", 8, 1.6, 24, 0.1)',
    'n1 = Param.number("Count 5", 5, 1, 10, 1)',
    "body = box(80, 60, h1)",
    "body",
  ].join("\n");

  it("has the PARAMS panel's values as its defaults - the model as it stands, not as it arrived", () => {
    const baked = bakeParamValues(script, { "Height 25": 40, "Count 5": 6 });
    expect(baked).toContain('Param.number("Height 25", 40, 5, 75, 0.1)');
    expect(baked).toContain('Param.number("Count 5", 6, 1, 10, 1)');
    expect(baked).toContain('Param.number("Hole diameter 8", 8, 1.6, 24, 0.1)');     // untouched: as it was
    expect(bakeParamValues(script, {})).toBe(script);
  });

  it("is only a model if it says one", () => {
    expect(hasModelLines(script)).toBe(true);
    expect(hasModelLines("// Faithful STEP import shown.\n// Reverse-engineering to DSL was not possible for this part.")).toBe(false);
    expect(hasModelLines("# Verified reference geometry — imported directly, not generated.\n\n")).toBe(false);
  });
});

describe("what the chat says about a drawing check", () => {
  const row = (callout: string, status: string, model: number | null, drawing: number | null, parameter: string | null = null, what = "") =>
    ({ callout, what, parameter, model, drawing, status });

  it("lists what was corrected, from what to what, and what could not be settled", () => {
    const check: DrawingCheck = {
      changed: true,
      summary: "Wall height and bore corrected to the drawing.",
      callouts: [
        row("80", "ok", 80, 80, "Length 80"),
        row("30", "corrected", 25, 30, "Height 25", "wall height"),
        row("Ø10", "corrected", 8, 10, "Hole diameter 8", "bore"),
        row("R3", "added", null, 3, null, "corner round"),
        row("15?", "unclear", null, null, null, "smudged — 15 or 16"),
      ],
    };
    const text = summariseDrawingCheck(check, true);
    expect(text.split("\n")[0]).toBe("✓ Checked against the drawing: 5 callouts — 1 agreed, 3 corrected.");
    expect(text).toContain("• 30 (wall height): 25 → 30 — Height 25");
    expect(text).toContain("• Ø10 (bore): 8 → 10 — Hole diameter 8");
    expect(text).toContain("• R3 (corner round): added");
    expect(text).toContain("Not settled — check these yourself:\n? 15? — smudged — 15 or 16");
    expect(text.endsWith("Wall height and bore corrected to the drawing.")).toBe(true);
  });

  it("says nothing was changed when the model already agrees", () => {
    const check: DrawingCheck = { changed: false, summary: "", callouts: [row("80", "ok", 80, 80), row("60", "ok", 60, 60)] };
    expect(summariseDrawingCheck(check, false)).toBe("✓ Checked against the drawing: 2 callouts, all agree with the model. Nothing was changed.");
  });

  it("never claims a correction that is not on screen", () => {
    const check: DrawingCheck = { changed: true, summary: "", callouts: [row("30", "corrected", 25, 30)] };
    expect(summariseDrawingCheck(check, false)).toMatch(/1 differ, but the corrected model did not reach the viewport\. The model on screen is unchanged\./);
    expect(summariseDrawingCheck(null, false)).toMatch(/no comparison report — nothing was changed/);
  });
});

describe("what the status line says about a standard", () => {
  const info = (over: Partial<StandardsInfo> = {}): StandardsInfo => ({
    name: "drawing-office", version: "2", description: "", source: "loaded", fileName: "office.md", hasRules: true,
    problems: [], rules: { names: {}, parameter_table: {} }, loadedAt: 1, ...over,
  });

  it("names the file, what it sets, and what of it was ignored", () => {
    expect(summariseStandards(info())).toBe(
      'Standard "drawing-office" v2 loaded from office.md: every STEP → parametric conversion is now written to it. It sets: names, parameter table.');
    expect(summariseStandards(info({ problems: ['unknown rule "colours" (ignored)'] }))).toContain('Not understood, and ignored: unknown rule "colours" (ignored).');
    expect(summariseStandards(info({ hasRules: false, rules: {} }))).toContain("has no rules the converter can apply");
    expect(summariseStandards(info({ source: "default", name: "bnc-parametric-standard", version: "1" }))).toBe('The default standard "bnc-parametric-standard" v1 is in force again.');
  });

  it("an export says which standard it was written to - and always when the file does not meet it", () => {
    const base = { ok: true, match: "exact" as const, volume_deviation_pct: 0, source: "STEP feature recognition",
      stats: { sketches: 5, fully_constrained: 5, all_fully_constrained: true, dimensions: 20, raw_leaves: 0 } };
    const loaded = summariseParametricReport({ ...base, standards: { name: "drawing-office", version: "2", source: "loaded", met: true,
      applied: ["11 names", 'parameter table "Parameters": 6 values'], violations: [], notes: [] } } as never);
    expect(loaded).toContain('Written to the standard "drawing-office" v2: 11 names, parameter table "Parameters": 6 values.');
    const plain = summariseParametricReport({ ...base, standards: { name: "bnc-parametric-standard", version: "1", source: "default", met: true, applied: [], violations: [], notes: [] } } as never);
    expect(plain).not.toContain("standard");
    // a shell: its body and its cut-out are two bodies, and what is not PartDesign about the file is said
    const shell = summariseParametricReport({ ...base, notes: ["The R1 / R0.9 fillet is one Part Fillet with each edge at its own size"],
      stats: { ...base.stats, bodies: 1, helper_bodies: 1, part_cuts: 1, pd_revolutions: 8, pd_fillets: 3 } } as never);
    expect(shell).toContain("2 PartDesign bodies (8 revolutions, 3 fillets)");
    expect(shell).toContain("geometry matches the STEP file. The R1 / R0.9 fillet is one Part Fillet with each edge at its own size.");
    const failed = summariseParametricReport({ ...base, standards: { name: "bnc-parametric-standard", version: "1", source: "default", met: false,
      applied: [], violations: ["1 of 5 sketches is not fully constrained"], notes: [] } } as never);
    expect(failed).toContain('Does NOT meet the standard "bnc-parametric-standard" v1: 1 of 5 sketches is not fully constrained.');
  });
});

describe("what the chat says about a comparison that changes nothing", () => {
  const row = (callout: string, status: string, model: number | null, drawing: number | null, parameter: string | null = null, what = "") =>
    ({ callout, what, parameter, model, drawing, status });

  it("lists what does not match — model against drawing — and points at Report", () => {
    const text = summariseDrawingCheck({
      changed: false, summary: "",
      callouts: [
        row("80", "ok", 80, 80, "Length 80"),
        row("30", "mismatch", 25, 30, "Height 25", "wall height"),
        row("Ø5", "missing", null, 5, null, "pilot hole"),
        row("15?", "unclear", null, null, null, "smudged"),
      ],
    }, false, true);
    expect(text.split("\n")).toEqual([
      "Compared with the drawing: 4 callouts — 1 agree, 2 do not match. Nothing was changed.",
      "✗ 30 (wall height): model 25, drawing 30 — Height 25",
      "✗ Ø5 (pilot hole): not in the model",
      "Not settled — check these yourself:",
      "? 15? — smudged",
      "The full table is under Report in the top bar.",
    ]);
  });

  it("says so when everything agrees", () => {
    const text = summariseDrawingCheck({ changed: false, summary: "", callouts: [row("80", "ok", 80, 80), row("60", "ok", 60, 60)] }, false, true);
    expect(text.split("\n")[0]).toBe("✓ Compared with the drawing: 2 callouts, all agree with the model. Nothing was changed.");
  });
});
