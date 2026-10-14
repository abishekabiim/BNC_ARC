/**
 * The files of a drawing check: the model's script going in, the engine's findings coming out.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkFiles, parseDrawingCheck, pushRefusal, readDrawingCheck, reportFile, saveCheckModel } from "./drawing-check";

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "arc-check-files-")); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe("where a check's files lie", () => {
  it("beside the drawing, under its request's name", () => {
    expect(checkFiles("C:/u/req-17-abc-p1.png")).toEqual({ modelPath: "C:/u/req-17-abc-model.dsl", checkPath: "C:/u/req-17-abc-check.json" });
    expect(checkFiles("C:/u/req-17-abc-p1.jpg").modelPath).toBe("C:/u/req-17-abc-model.dsl");
  });

  it("the model's script is saved for the run, and an old report of the same drawing is cleared", () => {
    const image = path.join(dir, "req-1-p1.png");
    fs.writeFileSync(path.join(dir, "req-1-check.json"), '{"changed":true,"callouts":[]}');
    const files = saveCheckModel(image, 'h = Param.number("Height 25", 25, 5, 75)\nbody = box(80, 60, h)\nbody\n');
    expect(fs.readFileSync(files.modelPath, "utf8")).toContain('Param.number("Height 25", 25');
    expect(readDrawingCheck(files.checkPath)).toBeNull();               // nothing found yet: the run has not written it
  });
});

describe("what the engine found", () => {
  const write = (o: unknown) => { const f = path.join(dir, "check.json"); fs.writeFileSync(f, typeof o === "string" ? o : JSON.stringify(o)); return f; };

  it("is read row by row", () => {
    const check = readDrawingCheck(write({
      changed: true, summary: "Height and bore corrected.",
      callouts: [
        { callout: "45", what: "overall height", parameter: "Overall height 50", model: 50, drawing: 45, status: "corrected" },
        { callout: "Ø10", what: "two holes", parameter: "Hole dia 10", model: 10, drawing: 10, status: "ok" },
        { callout: "M8", what: "thread note, no depth given", parameter: null, model: null, drawing: "M8", status: "unclear" },
      ],
    }));
    expect(check?.changed).toBe(true);
    expect(check?.callouts.map((c) => c.status)).toEqual(["corrected", "ok", "unclear"]);
    expect(check?.callouts[0]).toEqual({ callout: "45", what: "overall height", parameter: "Overall height 50", model: 50, drawing: 45, status: "corrected" });
    expect(check?.callouts[2]?.drawing).toBe("M8");
  });

  it("a status nobody defined is not passed off as agreement", () => {
    const check = readDrawingCheck(write({ changed: false, callouts: [{ callout: "80", status: "fine" }, { callout: "60" }] }));
    expect(check?.callouts.map((c) => c.status)).toEqual(["unclear", "unclear"]);
  });

  it("is nothing until it is the JSON that was asked for", () => {
    expect(readDrawingCheck(undefined)).toBeNull();
    expect(readDrawingCheck(path.join(dir, "never-written.json"))).toBeNull();
    expect(readDrawingCheck(write("Both dimensions were corrected."))).toBeNull();
    expect(readDrawingCheck(write({ changed: true }))).toBeNull();        // no rows: not a comparison
  });
});

describe("a 2D → 3D build's own dimension report", () => {
  it("lies beside the drawing, under the request's own name", () => {
    expect(reportFile("C:/u/req-17-abc-p1.png")).toBe("C:/u/req-17-abc-report.json");
    expect(reportFile("C:/u/req-17-abc-p1.jpg")).toBe("C:/u/req-17-abc-report.json");
  });

  it("is the same table: what differs is a mismatch or missing, and each row says how its model value is known", () => {
    const report = parseDrawingCheck({
      summary: "One round is smaller than drawn.",
      callouts: [
        { callout: "92.00", what: "overall length", parameter: "Overall length 92", model: 92, drawing: 92, basis: "measured", status: "ok" },
        { callout: "R1.00", what: "boss root round", parameter: null, model: 0.9, drawing: 1, basis: "derived", status: "mismatch" },
        { callout: "Ø5", what: "pilot hole", model: null, drawing: 5, status: "missing" },
        { callout: "4.00", what: "wall", model: 4, drawing: 4, basis: "guessed", status: "ok" },
      ],
    });
    expect(report?.changed).toBe(false);                                 // a build corrects nothing: it says what it built
    expect(report?.callouts.map((c) => c.status)).toEqual(["ok", "mismatch", "missing", "ok"]);
    expect(report?.callouts.map((c) => c.basis)).toEqual(["measured", "derived", undefined, undefined]);   // a basis nobody defined is not kept
  });

  it("a length may name where on the solid it is: two flat faces, or the whole extent", () => {
    const report = parseDrawingCheck({ callouts: [
      { callout: "20", what: "step", model: 20, drawing: 20, status: "ok", at: { axis: "Z", from: 0, to: 20 } },
      { callout: "90", what: "overall length", model: 90, drawing: 90, status: "ok", at: { axis: "x", overall: true } },
      { callout: "60", what: "width", model: 60, drawing: 60, status: "ok", at: { axis: "w", from: 0, to: 60 } },
      { callout: "45", what: "height", model: 45, drawing: 45, status: "ok", at: { axis: "z", from: "0", to: 45 } },
    ] });
    expect(report?.callouts.map((c) => c.at)).toEqual([{ axis: "z", from: 0, to: 20 }, { axis: "x", overall: true }, undefined, undefined]);
  });

  it("carries the part's name and overall size, so the model is named even if nothing else says so", () => {
    const report = parseDrawingCheck({ part: { name: "  Bearing base plate ", w: 90, d: 60, h: 45, massG: -3, material: "Mild steel", colour: "grey" }, callouts: [] });
    expect(report?.part).toEqual({ name: "Bearing base plate", w: 90, d: 60, h: 45, material: "Mild steel" });   // a negative weight and an unknown field are dropped
    expect(parseDrawingCheck({ part: "Bearing base plate", callouts: [] })?.part).toBeUndefined();
    expect(parseDrawingCheck({ callouts: [] })).toEqual({ changed: false, summary: "", callouts: [] });
  });

  it("is nothing unless it is a table", () => {
    expect(parseDrawingCheck(null)).toBeNull();
    expect(parseDrawingCheck("all dimensions match")).toBeNull();
    expect(parseDrawingCheck({ summary: "fine" })).toBeNull();
  });
});

describe("a push waits for the account of the drawing", () => {
  const table = (rows: Array<Record<string, unknown>>) => parseDrawingCheck({ callouts: rows })!;
  const path17 = "C:/u/req-17-report.json";

  it("a model with every callout in it may go", () => {
    expect(pushRefusal(table([{ callout: "52 (OD)", model: 52, drawing: 52, status: "ok" }, { callout: "(1.5°)", model: 1.5, drawing: 1.5, status: "ok" }]), path17)).toBeNull();
  });

  it("a callout left out holds the push back, and the run is told which and what to do", () => {
    const why = pushRefusal(table([
      { callout: "52 (OD)", model: 52, drawing: 52, status: "ok" },
      { callout: "(1.5°)", what: "draft on the outside walls; walls are modelled vertical", model: 0, drawing: 1.5, status: "missing" },
    ]), path17)!;
    expect(why).toMatch(/^Not pushed: your dimension report lists 1 callout of the drawing as MISSING from the model — \(1\.5°\) \(draft on the outside walls; walls are modelled vertical\)\./);
    expect(why).toContain("draft(shape, { angle, direction, neutral })");
    expect(why).toContain('set that row to "mismatch" and say exactly why');
  });

  it("what the kernel cannot build goes through as a mismatch that says why", () => {
    expect(pushRefusal(table([{ callout: "KNURL", what: "diamond knurl: no knurling operation in the kernel", model: null, drawing: "KNURL", status: "mismatch" }]), path17)).toBeNull();
  });

  it("no account at all holds it back too - but only a run that was asked for one", () => {
    expect(pushRefusal(null, path17)).toMatch(/^Not pushed: the dimension report is not written yet/);
    expect(pushRefusal(null, path17)).toContain(path17);
    expect(pushRefusal(null, undefined)).toBeNull();                    // a text prompt, a drawing check: nothing to wait for
  });
});
