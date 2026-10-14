import { describe, it, expect } from "vitest";
import type { CadNode } from "./dsl";
import { applyModelEdits, hasEdits, modelParts, IDENTITY_EDITS, SINGLE_BODY_PART_NAME } from "./modelEdits";

const boxA: CadNode = { type: "box", w: 1, d: 1, h: 1 };
const boxB: CadNode = { type: "box", w: 2, d: 2, h: 2 };
const boxC: CadNode = { type: "box", w: 3, d: 3, h: 3 };

// A colored single-body model: union of three named, colored parts.
const colored: CadNode = {
  type: "union",
  a: {
    type: "union",
    a: { type: "color", hex: "#f00", label: "a", child: boxA },
    b: { type: "color", hex: "#0f0", label: "b", child: boxB },
  },
  b: { type: "color", hex: "#00f", label: "c", child: boxC },
};

describe("hasEdits", () => {
  it("treats identity as no edits", () => {
    expect(hasEdits(IDENTITY_EDITS)).toBe(false);
    expect(hasEdits({ ...IDENTITY_EDITS, offsets: { a: [0, 0, 0] } })).toBe(false);
  });
  it("detects any real edit", () => {
    expect(hasEdits({ ...IDENTITY_EDITS, scale: 2 })).toBe(true);
    expect(hasEdits({ ...IDENTITY_EDITS, deleted: ["a"] })).toBe(true);
    expect(hasEdits({ ...IDENTITY_EDITS, attach: [["a", "b"]] })).toBe(true);
    expect(hasEdits({ ...IDENTITY_EDITS, offsets: { a: [5, 0, 0] } })).toBe(true);
  });
});

describe("modelParts", () => {
  it("splits a colored single-body into named parts", () => {
    const parts = modelParts(colored, null);
    expect(parts?.map((p) => p.name)).toEqual(["a", "b", "c"]);
    expect(parts?.map((p) => p.color)).toEqual(["#f00", "#0f0", "#00f"]);
  });
  it("returns null for an indivisible body", () => {
    expect(modelParts(boxA, null)).toBeNull();
  });
});

describe("applyModelEdits", () => {
  it("returns the base model unchanged with no edits", () => {
    const e = applyModelEdits(colored, null, IDENTITY_EDITS);
    expect(e.finalNode).toBe(colored);
    expect(e.multiBodies).toBeNull();
  });

  it("deletes a part", () => {
    const e = applyModelEdits(colored, null, { ...IDENTITY_EDITS, deleted: ["b"] });
    const parts = modelParts(e.finalNode, null);
    expect(parts?.map((p) => p.name)).toEqual(["a", "c"]);
  });

  it("moves a part by wrapping it in a translate", () => {
    const e = applyModelEdits(colored, null, { ...IDENTITY_EDITS, offsets: { a: [10, 0, 5] } });
    const parts = modelParts(e.finalNode, null);
    const a = parts?.find((p) => p.name === "a");
    expect(a?.node).toEqual({ type: "translate", x: 10, y: 0, z: 5, child: boxA });
    // untouched parts keep their original node
    expect(parts?.find((p) => p.name === "b")?.node).toBe(boxB);
  });

  it("attaches two parts into one", () => {
    const e = applyModelEdits(colored, null, { ...IDENTITY_EDITS, attach: [["a", "b"]] });
    const parts = modelParts(e.finalNode, null);
    expect(parts?.map((p) => p.name)).toEqual(["a", "c"]); // b merged into a
    // merged part is a union of the two source boxes
    expect(parts?.find((p) => p.name === "a")?.node).toEqual({ type: "union", a: boxA, b: boxB });
  });

  it("scales the whole model", () => {
    const e = applyModelEdits(colored, null, { ...IDENTITY_EDITS, scale: 2 });
    expect(e.finalNode?.type).toBe("scale");
    expect((e.finalNode as { factor: number }).factor).toBe(2);
    // colors still resolve under the scale wrapper
    expect(modelParts(e.finalNode, null)?.length).toBe(3);
  });

  it("scales an indivisible body about the origin", () => {
    const e = applyModelEdits(boxA, null, { ...IDENTITY_EDITS, scale: 0.5 });
    expect(e.finalNode).toEqual({ type: "scale", factor: 0.5, child: boxA });
  });

  it("operates on multi-body assemblies, keeping bodies separate", () => {
    const mb = { bodies: [
      { name: "x", color: "#f00", node: boxA },
      { name: "y", color: "#0f0", node: boxB },
    ] };
    const e = applyModelEdits(null, mb, { ...IDENTITY_EDITS, deleted: ["x"], scale: 3 });
    expect(e.multiBodies?.map((b) => b.name)).toEqual(["y"]);
    expect(e.multiBodies?.[0]!.node).toEqual({ type: "scale", factor: 3, child: boxB });
  });
});

describe("whole-model color on a body with no separable parts", () => {
  const hasColor = (n: unknown): boolean =>
    !!n && typeof n === "object" &&
    (((n as { type?: string }).type === "color") ||
      Object.values(n as Record<string, unknown>).some((v) => (Array.isArray(v) ? v.some(hasColor) : hasColor(v))));

  it("recolors the entire object even when the DSL labelled it with a single color()", () => {
    const body: CadNode = {
      type: "color", hex: "#2a2d31", label: "inletHousing",
      child: { type: "union", a: { type: "box", w: 10, d: 10, h: 10 }, b: { type: "sphere", r: 6 } },
    };
    const { finalNode } = applyModelEdits(body, null, { ...IDENTITY_EDITS, colors: { [SINGLE_BODY_PART_NAME]: "#ff0000" } });
    expect(finalNode?.type).toBe("color");
    const top = finalNode as Extract<CadNode, { type: "color" }>;
    expect(top.hex).toBe("#ff0000");
    expect(hasColor(top.child)).toBe(false); // no inner label left to override the pick
  });

  it("leaves inner labels alone when no whole-model color is set", () => {
    const body: CadNode = { type: "color", hex: "#2a2d31", label: "inletHousing", child: { type: "box", w: 1, d: 1, h: 1 } };
    const { finalNode } = applyModelEdits(body, null, { ...IDENTITY_EDITS, scale: 2 });
    expect(hasColor(finalNode)).toBe(true);
  });
});
