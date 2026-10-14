import { describe, it, expect } from "vitest";
import { layoutPdfText } from "./pdfText";

const item = (str: string, x: number, y: number, width = str.length * 5) => ({ str, transform: [1, 0, 0, 1, x, y], width });

describe("layoutPdfText", () => {
  it("rebuilds lines top-to-bottom, left-to-right, joining items that abut into one token", () => {
    const text = layoutPdfText([
      item("R5", 300, 500),
      item("120", 100, 700), item("Ø10", 200, 700.8), item("THRU", 220, 700, 20),
      item("Ø", 50, 400), item("6", 55, 400), // "Ø" then "6" with no gap → "Ø6"
      item("   ", 0, 0),                      // whitespace-only items are dropped
    ]);
    expect(text.split("\n")).toEqual(["120 Ø10 THRU", "R5", "Ø6"]);
  });

  it("is empty for a scanned page and respects the size cap", () => {
    expect(layoutPdfText([])).toBe("");
    expect(layoutPdfText([{ str: "x", transform: [1, 0] }])).toBe("");
    expect(layoutPdfText([item("a".repeat(50), 0, 0)], 10)).toHaveLength(10);
  });
});
