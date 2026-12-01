/**
 * The model type (the app's top bar ▸ Type) on the engine side: the request carries it, and the run is told
 * to build that kind of object — sheet metal with sheet() and no fillets, assembly as separate bodies.
 */
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { composeRequestPrompt } from "./mcp-worker";
import { McpQueue, normalizeModelType, type McpRequest } from "./mcp-queue";

const req = (over: Partial<McpRequest> = {}): McpRequest => ({
  id: "7", prompt: "make this part", effort: "high", status: "claimed", createdAt: 0, attempts: 1, ...over,
});

describe("model type, engine side", () => {
  it("only the three words are a type", () => {
    expect(["part", "sheet", "assembly"].map(normalizeModelType)).toEqual(["part", "sheet", "assembly"]);
    expect(normalizeModelType("sheetmetal")).toBeUndefined();
    expect(normalizeModelType(undefined)).toBeUndefined();
  });

  it("a queued request keeps its type", () => {
    const q = new McpQueue({ persistPath: path.join(os.tmpdir(), `model-type-test-${process.pid}.json`) });
    expect(q.enqueue({ prompt: "a bracket", modelType: "sheet" }).modelType).toBe("sheet");
    expect(q.enqueue({ prompt: "a box", modelType: "nonsense" }).modelType).toBeUndefined();
  });

  it("a part design request is told so, and keeps every part rule", () => {
    const text = composeRequestPrompt(req({ imagePath: "C:/tmp/d.png", reportPath: "C:/tmp/d-report.json" }));
    expect(text).toMatch(/Model type: PART DESIGN/);
    expect(text).toMatch(/2a\. PLASTIC OR CAST PART/);
    expect(text).toMatch(/3a\. NO SHARP EDGES/);
    expect(text).toMatch(/--min-radius=<RMIN>/);
  });

  it("a sheet-metal request builds with sheet(), never fillets, has no draft question and no rounding gate", () => {
    const text = composeRequestPrompt(req({ modelType: "sheet", imagePath: "C:/tmp/d.png", reportPath: "C:/tmp/d-report.json" }));
    expect(text).toMatch(/Model type: SHEET METAL/);
    expect(text).toMatch(/NO fillet\(\) and NO chamfer\(\)/);
    expect(text).toMatch(/MUST UNFOLD/);
    expect(text).toMatch(/3\. SHEET METAL: write the DSL/);
    expect(text).not.toMatch(/2a\. PLASTIC OR CAST PART/);
    expect(text).not.toMatch(/3a\. NO SHARP EDGES/);
    expect(text).not.toMatch(/--min-radius=<RMIN>/);
    expect(text).toMatch(/NO --min-radius/);
    expect(text).toMatch(/SHEET METAL line/);
    // a moulding sent while the Type still says sheet metal is built as a part, not stripped to fit
    expect(text).toMatch(/UNLESS the drawing is plainly not sheet metal/);
    expect(text).toMatch(/Never drop a callout to fit the type/);
  });

  it("an assembly request makes every component its own body", () => {
    const text = composeRequestPrompt(req({ modelType: "assembly", prompt: "a vice" }));
    expect(text).toMatch(/Model type: ASSEMBLY/);
    expect(text).toMatch(/assembly\(body\(/);
    expect(text).toMatch(/never union two parts/);
    expect(text).toMatch(/SAME name/);
  });
});
