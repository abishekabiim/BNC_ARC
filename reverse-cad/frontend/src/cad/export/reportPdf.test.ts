/**
 * The dimension report as a PDF: it is a PDF, it says what the report says, a long table runs
 * on to further pages with its heading, and text the built-in fonts cannot draw is spelled out.
 */
import { describe, expect, it } from "vitest";
import { buildDimensionReport, type EngineCallout } from "../dimension-report";
import type { ModelMetrics } from "../dimensions";
import { buildReportPdf, pdfText } from "./reportPdf";

const metrics: ModelMetrics = { w: 92, d: 60, h: 32, diagonal: 114.4, volumeMm3: 36164.3, surfaceAreaMm2: 21000, triangleCount: 1000, meshCount: 1 };
const row = (callout: string, status: string, drawing: number | null, model: number | null, what = ""): EngineCallout =>
  ({ callout, what, parameter: null, drawing, model, status });
const report = (callouts: EngineCallout[], notes: string[] = []) => buildDimensionReport({
  title: "Model Mania 2006 knob", metrics, target: { name: "Knob", w: 92, d: 60, h: 32 }, facts: null,
  paramDefs: [{ label: "Wall thickness 4", defaultVal: 4, min: 1, max: 12, step: 0.1 }], paramValues: {},
  comparison: { changed: false, summary: "One round is smaller than drawn.", callouts }, kernelNotes: notes,
  drawingName: "knob.jpg", now: Date.UTC(2026, 9, 12),
});
/** The page descriptions as jsPDF writes them (uncompressed): what a reader of the PDF is shown. */
const pages = (callouts: EngineCallout[], notes?: string[]) => {
  const doc = buildReportPdf({ report: report(callouts, notes), sheets: [], views: [] });
  return { text: doc.output(), count: doc.getNumberOfPages() };
};

describe("the report as a PDF", () => {
  it("is a PDF that says the verdict, both halves, every row and the legend", () => {
    const { text, count } = pages([row("Ø12.00", "ok", 12, 12, "boss bore"), row("R1.00", "mismatch", 1, 0.9, "boss root round")]);
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(count).toBe(1);
    const missing = [
      "Model Mania 2006 knob",
      "1 of 5 dimensions does not match the drawing",
      "2D DRAWING", "3D MODEL", "DRAWING AGAINST MODEL", "PARAMETERS",
      "boss root round", "MISMATCH", "MATCH", "MEASURED", "ENGINE",
      "Wall thickness 4",
      "One round is smaller than drawn.",
      "Page 1 of 1",
    ].filter((said) => !text.includes(said));
    expect(missing).toEqual([]);
    expect(text).toMatch(/92\.00 [^ ]{1,4} 60\.00 [^ ]{1,4} 32\.00 mm/);          // (the × sign, however the PDF's font encodes it)
  });

  it("carries a long table on to further pages, heading repeated, pages numbered", () => {
    const many = Array.from({ length: 90 }, (_, i) => row(`${10 + i}.00`, "ok", 10 + i, 10 + i, `step ${i + 1} of the stack`));
    const { text, count } = pages(many);
    expect(count).toBeGreaterThan(1);
    expect(text).toContain("DRAWING AGAINST MODEL \\(CONTINUED\\)");
    expect(text).toContain("step 90 of the stack");
    expect(text).toContain(`Page ${count} of ${count}`);
  });

  it("says what the kernel could not build as written", () => {
    const { text } = pages([row("R8", "ok", 8, 8)], ["fillet R8: 24 of 48 edges could NOT be rounded"]);
    expect(text).toContain("NOT BUILT AS WRITTEN");
    expect(text).toContain("24 of 48 edges could NOT be rounded");
  });

  it("is still a report when nothing has been compared", () => {
    const doc = buildReportPdf({
      report: buildDimensionReport({ metrics, target: null, facts: null, paramDefs: [], paramValues: {}, comparison: null, now: 0 }),
      sheets: [], views: [],
    });
    const text = doc.output();
    expect(text).toContain("No drawing figures to compare with");
    expect(text).toContain("No drawing figures have been compared with this model.");
    expect(text).not.toContain("PARAMETERS");
  });
});

describe("text the PDF's fonts can draw", () => {
  it("keeps what an engineering callout needs and spells out the rest", () => {
    expect(pdfText("Ø12 ±0.05 × 45° · 36 cm³")).toBe("Ø12 ±0.05 × 45° · 36 cm³");
    expect(pdfText("⌀12 — R4 → R5, ≤ 0.1 … ✓")).toBe("Ø12 - R4 -> R5, <= 0.1 ... OK");
    expect(pdfText("“fit” ‘H7’")).toBe("\"fit\" 'H7'");
    expect(pdfText("தண்டு shaft")).toBe("????? shaft");
  });
});
