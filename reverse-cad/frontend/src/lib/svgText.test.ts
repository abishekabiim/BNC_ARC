import { describe, it, expect } from "vitest";
import { parseTransform, svgFrame, svgTextItems, type SvgNode } from "./svgText";
import { layoutPdfText } from "./pdfText";

const el = (nodeName: string, attrs: Record<string, string> = {}, ...childNodes: SvgNode[]): SvgNode =>
  ({ nodeType: 1, nodeName, textContent: null, childNodes, getAttribute: (k: string) => attrs[k] ?? null });
const t = (s: string): SvgNode => ({ nodeType: 3, nodeName: "#text", textContent: s, childNodes: [] });

describe("parseTransform", () => {
  it("composes the functions left to right, as SVG does", () => {
    expect(parseTransform("translate(10,20) scale(2)")).toEqual([2, 0, 0, 2, 10, 20]);
    const r = parseTransform("rotate(90)");
    expect(r[1]).toBeCloseTo(1); // (1, 0) → (0, 1)
    expect(parseTransform("bogus(1) translate(x)")).toEqual([1, 0, 0, 1, 0, 0]);
  });
});

describe("svgFrame", () => {
  it("reads the page size in px and the box drawn on it", () => {
    const a3 = svgFrame(el("svg", { width: "420mm", height: "297mm", viewBox: "0 0 420 297" }));
    expect(a3.width).toBeCloseTo(1587.4, 1);
    expect(a3.viewBox).toEqual([0, 0, 420, 297]);
    expect(svgFrame(el("svg", { viewBox: "0 0 200 100" }))).toMatchObject({ width: 200, height: 100 });
    expect(svgFrame(el("svg", { width: "100", height: "50" })).viewBox).toEqual([0, 0, 100, 50]);
    expect(svgFrame(el("svg", { width: "400", viewBox: "0 0 200 100" })).height).toBe(200);
  });
});

describe("svgTextItems", () => {
  it("gives a CAD sheet's dimension text, laid out as a vector PDF's is", () => {
    const f = { "font-size": "3.5" };
    const sheet = el("svg", { width: "420mm", height: "297mm", viewBox: "0 0 420 297" },
      el("text", { x: "100", y: "50", ...f }, t("120")),
      el("g", { transform: "translate(200,50)" },
        el("text", { x: "0", y: "0", ...f }, t("Ø10")),
        el("text", { x: "8", y: "0", ...f }, t("THRU"))),
      el("text", { x: "50", y: "200", style: "font-size:3.5px" }, t("R5")),
      el("text", { x: "60", y: "240", ...f }, t("Ø")),          // abuts the next → "Ø6"
      el("text", { x: "61.9", y: "240", ...f }, t("6")),
      el("text", { x: "10", y: "280", ...f },
        el("tspan", { x: "10", y: "280" }, t("NOTE 1")),
        el("tspan", { x: "10", y: "285" }, t("M12 x 1.5"))),
      el("defs", {}, el("text", { x: "0", y: "0" }, t("not on the sheet"))),
      el("g", { display: "none" }, el("text", { x: "0", y: "0" }, t("hidden"))),
      el("script", {}, t("alert(1)")),
    );
    expect(layoutPdfText(svgTextItems(sheet)).split("\n")).toEqual(["120 Ø10 THRU", "R5", "Ø6", "NOTE 1", "M12 x 1.5"]);
  });

  it("is empty when the text was drawn as outlines", () => {
    expect(svgTextItems(el("svg", { viewBox: "0 0 10 10" }, el("path", { d: "M0 0 L10 10" })))).toEqual([]);
  });
});
