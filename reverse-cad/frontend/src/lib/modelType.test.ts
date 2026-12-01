import { describe, it, expect } from "vitest";
import { EXPORTS_BY_TYPE, MODEL_TYPES, typeOfModel, typeInstruction } from "./modelType";
import { runScript } from "../cad/executor";

describe("top bar ▸ Type", () => {
  it("offers the three types a CAD program asks for", () => {
    expect(MODEL_TYPES.map((m) => m.name)).toEqual(["Part design", "Sheet metal", "Assembly"]);
  });

  it("each type's Export menu has exactly the formats asked for, in that order", () => {
    expect(EXPORTS_BY_TYPE.part).toEqual(["step", "stl", "parametric", "stp", "drawing"]);
    expect(EXPORTS_BY_TYPE.sheet).toEqual(["step", "stl", "parametric", "stp", "drawing", "dxf"]);
    expect(EXPORTS_BY_TYPE.assembly).toEqual(["step", "stl", "parametric", "stp", "drawing"]);
  });

  it("a model on screen that plainly is sheet metal or an assembly says so; a plain part says nothing", () => {
    expect(typeOfModel(runScript("box(10, 10, 10)"))).toBeNull();
    expect(typeOfModel(runScript("sm = sheet(2)\nsm.profile([[0, 30], [0, 0], [40, 0]], 20)\nsm.solid()"))).toBe("sheet");
    expect(typeOfModel(runScript("assembly(body(\"A\", box(10, 10, 10)), body(\"B\", translate(box(5, 5, 5), 20, 0, 0)))"))).toBe("assembly");
    expect(typeOfModel(null)).toBeNull();
  });

  it("tells an AI engine how to build each type", () => {
    expect(typeInstruction("sheet")).toMatch(/SHEET METAL.*sheet\(thickness.*NO fillet\(\) or chamfer\(\)/s);
    expect(typeInstruction("sheet")).toMatch(/unfold/);
    expect(typeInstruction("assembly")).toMatch(/ASSEMBLY.*assembly\(body\(.*never union/s);
    expect(typeInstruction("part")).toMatch(/PART DESIGN/);
  });
});
