import { describe, it, expect } from "vitest";
import { safeDownloadName } from "./App";

describe("safeDownloadName", () => {
  // The reported bug: a model pushed in over MCP has no typed prompt, so the
  // caller built ".step" — a file with no stem. Chrome named it "step" and then
  // deduplicated every later export to "step (2)" ... "step (7)".
  it("gives a nameless export a real stem", () => {
    const n = safeDownloadName(".step");
    expect(n.startsWith("anvil-draw-3d-model-")).toBe(true);
    expect(n.endsWith(".step")).toBe(true);
  });

  it("keeps a real name and its extension", () => {
    const n = safeDownloadName("sheet-metal-enclosure.step");
    expect(n).toMatch(/^sheet-metal-enclosure-\d{8}-\d{4}\.step$/);
  });

  it("stamps the time so repeated exports do not collide", () => {
    expect(safeDownloadName("part.stl")).toMatch(/^part-\d{8}-\d{4}\.stl$/);
  });

  it("folds whitespace to hyphens but keeps existing hyphens", () => {
    expect(safeDownloadName("my  cool part-v2.igs")).toMatch(/^my-cool-part-v2-\d{8}-\d{4}\.igs$/);
  });

  it("strips characters that are illegal in Windows filenames", () => {
    const n = safeDownloadName('a<b>c:d"e/f\\g|h?i*j.stp');
    expect(n).toMatch(/^abcdefghij-\d{8}-\d{4}\.stp$/);
  });

  it("falls back when the stem is only illegal characters", () => {
    expect(safeDownloadName("///.step")).toMatch(/^anvil-draw-3d-model-\d{8}-\d{4}\.step$/);
  });

  it("supplies an extension when there is none", () => {
    expect(safeDownloadName("model")).toMatch(/^model-\d{8}-\d{4}\.dat$/);
  });

  it("caps a runaway stem", () => {
    const n = safeDownloadName(`${"x".repeat(200)}.step`);
    expect(n.length).toBeLessThan(90);
  });
});
