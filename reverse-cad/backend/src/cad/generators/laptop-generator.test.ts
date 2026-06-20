/**
 * Deterministic laptop generator tests.
 *
 *  - isLaptop() must trigger for the prompts users type.
 *  - generateLaptopDsl() must pass the validator and, crucially, must include a
 *    KEY GRID (the original complaint was a laptop with no keyboard buttons).
 */

import { describe, it, expect } from "vitest";
import { isLaptop, generateLaptopDsl } from "./laptop-generator";
import { validateDsl } from "../../dsl-validator";

describe("isLaptop — detection", () => {
  it.each([
    "laptop",
    "a laptop",
    "Laptop",
    "macbook",
    "ultrabook",
    "gaming laptop",
    "notebook computer",
  ])("matches %j", (prompt) => {
    expect(isLaptop(prompt)).toBe(true);
  });

  it.each([
    "coffee mug",
    "spur gear",
    "a paper notebook",   // paper notebook, not a computer
    "drone",
  ])("does not match %j", (prompt) => {
    expect(isLaptop(prompt)).toBe(false);
  });
});

describe("generateLaptopDsl — validity & keyboard keys", () => {
  const dsl = generateLaptopDsl();

  it("produces DSL that passes the validator", () => {
    expect(validateDsl(dsl).ok).toBe(true);
  });

  it("builds a KEY GRID with nested linearPattern (the missing-keys fix)", () => {
    expect(dsl).toContain("key = box(15, 15, 4)");
    expect(dsl).toContain("linearPattern(key, 14, 18, 0, 0)");  // 14 columns
    expect(dsl).toContain("linearPattern(keyRow, 4, 0, 18, 0)"); // 4 rows
  });

  it("colors every major part incl. internals (selectable assembly)", () => {
    // base, keys, trackpad, hinge, lidBezel, lidScreen,
    // motherboard, battery, fans, heatpipe, ram, ssd, speakers
    const colorCalls = (dsl.match(/color\(/g) ?? []).length;
    expect(colorCalls).toBeGreaterThanOrEqual(13);
    expect(dsl).toContain("keys = color(keys,");
  });

  it("has a trackpad, hinge, and an open lid with a screen", () => {
    expect(dsl).toContain("trackpad");
    expect(dsl).toContain("hinge");
    expect(dsl).toMatch(/rotateX\(lidBezel, 100\)/); // lid opened
    expect(dsl).toContain("lidScreen");
  });

  it("has a HOLLOW base populated with internal components (the 'inside parts' fix)", () => {
    // hollow case so X-ray reveals the internals
    expect(dsl).toMatch(/subtract\(caseOuter, caseInner\)/);
    // researched internal layout
    expect(dsl).toContain("motherboard");
    expect(dsl).toContain("battery");
    expect(dsl).toContain("fans");
    expect(dsl).toContain("ram");
    expect(dsl).toContain("ssd");
    expect(dsl).toContain("speakers");
    expect(dsl).toContain('"#1b5e3a"'); // green motherboard
  });
});
