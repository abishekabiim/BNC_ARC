import { describe, it, expect } from "vitest";
import { validateDsl } from "./validator";
import { runScript } from "./executor";

describe("validateDsl — browser-global part names", () => {
  it("accepts a part named `top` that the DSL defines", () => {
    const code = [
      "top = box(40, 40, 5)",
      "bottom = box(40, 40, 5)",
      "union(top, bottom)",
    ].join("\n");
    expect(validateDsl(code)).toEqual({ ok: true });
  });

  it("accepts other shadowable globals as part names", () => {
    for (const name of ["parent", "self", "screen", "location", "history", "module", "frames", "opener"]) {
      const r = validateDsl(`${name} = cylinder(10, 20)\n${name}`);
      expect(r.ok, `${name} should be allowed once defined`).toBe(true);
    }
  });

  it("accepts `top` inside a string label or comment", () => {
    const code = [
      "// top cover of the housing",
      'lid = color(box(40, 40, 5), "#ccc", "top plate")',
      "lid",
    ].join("\n");
    expect(validateDsl(code)).toEqual({ ok: true });
  });

  it("rejects `top` used as a free reference", () => {
    const r = validateDsl("body = box(10, 10, 10)\nunion(body, top)");
    expect(r.ok).toBe(false);
    expect(r.error).toContain("browser global");
  });

  it("still rejects hard-blocked globals even if assigned", () => {
    for (const name of ["window", "document", "fetch", "require", "process", "globalThis"]) {
      const r = validateDsl(`${name} = box(1, 1, 1)\n${name}`);
      expect(r.ok, `${name} must stay blocked`).toBe(false);
    }
  });

  it("rejects string property access", () => {
    const r = validateDsl('body = box(1, 1, 1)\nbody["constructor"]');
    expect(r.ok).toBe(false);
  });

  it("executes a model with a part named `top` (var shadows the global)", () => {
    const r = runScript("top = box(40, 40, 5)\nbottom = box(40, 40, 5)\nunion(top, bottom)");
    expect(r.node.type).toBe("union");
  });
});
