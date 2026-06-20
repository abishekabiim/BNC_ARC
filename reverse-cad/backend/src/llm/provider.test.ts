import { describe, it, expect } from "vitest";
import { extractCode } from "./provider";

describe("extractCode — leading Param.number() must survive (regression)", () => {
  it("keeps Param.number declarations and the first assignment's varName prefix", () => {
    // This is the exact corruption that caused the clevis-mount failures: the
    // old slice() dropped the param lines and the `boss1 = ` prefix.
    const raw = [
      'pHeight = Param.number("Part Height", 70)',
      'pBore = Param.number("Bore Diameter", 10)',
      "boss1 = cylinder(pHeight, 15)",
      "boss1 = translate(boss1, -25, 0, 0)",
      "union(boss1, boss1)",
    ].join("\n");

    const out = extractCode(raw);

    // Param lines preserved
    expect(out).toContain('pHeight = Param.number("Part Height", 70)');
    expect(out).toContain('pBore = Param.number("Bore Diameter", 10)');
    // First geometry line keeps its varName prefix (not a bare `cylinder(...)`)
    expect(out).toContain("boss1 = cylinder(pHeight, 15)");
    expect(out.split("\n")[0]).toBe('pHeight = Param.number("Part Height", 70)');
  });

  it("preserves output that starts with a const Param declaration", () => {
    const raw = [
      'const W = Param.number("Width", 100)',
      "body = box(W, 50, 30)",
      "body",
    ].join("\n");
    const out = extractCode(raw);
    expect(out.split("\n")[0]).toBe('const W = Param.number("Width", 100)');
  });
});

describe("extractCode — fenced code blocks", () => {
  it("extracts code from a ```js fence", () => {
    const raw = 'Here is your model:\n```js\nbody = box(10, 10, 10)\nbody\n```\nHope that helps!';
    const out = extractCode(raw);
    expect(out).toBe("body = box(10, 10, 10)\nbody");
  });

  it("extracts code from a bare ``` fence and keeps leading params inside it", () => {
    const raw = '```\nR = Param.number("Radius", 40)\nc = cylinder(20, R)\nc\n```';
    const out = extractCode(raw);
    expect(out).toBe('R = Param.number("Radius", 40)\nc = cylinder(20, R)\nc');
  });
});

describe("extractCode — leading prose removal (line-based)", () => {
  it("drops a leading prose line but keeps all code", () => {
    const raw = "Here is the DSL code:\nbody = box(80, 50, 30)\nbody";
    const out = extractCode(raw);
    expect(out).toBe("body = box(80, 50, 30)\nbody");
  });

  it("keeps a leading comment line (comments are valid DSL)", () => {
    const raw = "// rear shock clevis mount\nbody = box(75, 55, 40)\nbody";
    const out = extractCode(raw);
    expect(out.split("\n")[0]).toBe("// rear shock clevis mount");
  });

  it("leaves a primitive-first line untouched", () => {
    expect(extractCode("return box(80, 50, 30);")).toBe("return box(80, 50, 30);");
    expect(extractCode("cylinder(20, 10)")).toBe("cylinder(20, 10)");
  });

  it("returns garbage unchanged so the validator can report a real error", () => {
    expect(extractCode("no valid primitives here")).toBe("no valid primitives here");
  });
});
