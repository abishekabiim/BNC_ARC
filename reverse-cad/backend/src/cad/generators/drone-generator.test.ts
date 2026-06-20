/**
 * Deterministic drone generator tests.
 *
 *  - isDrone() must trigger for the prompts users type for multirotors.
 *  - generateDroneDsl() must always pass the validator (the fast path only
 *    returns it when validation succeeds) and must NOT model propellers as the
 *    giant solid discs the LLM produced (the original bug).
 */

import { describe, it, expect } from "vitest";
import { isDrone, generateDroneDsl } from "./drone-generator";
import { validateDsl } from "../../dsl-validator";

describe("isDrone — detection", () => {
  it.each([
    "drone",
    "a drone",
    "Drone",
    "quadcopter",
    "quad copter",
    "make me an fpv drone",
    "cinewhoop camera drone",
    "small UAV",
    "multirotor",
  ])("matches %j", (prompt) => {
    expect(isDrone(prompt)).toBe(true);
  });

  it.each([
    "coffee mug",
    "spur gear",
    "a red car",
    "office chair",
    "android phone",   // contains "droid" but not the \bdrone\b word
  ])("does not match %j", (prompt) => {
    expect(isDrone(prompt)).toBe(false);
  });
});

describe("generateDroneDsl — validity & proportions", () => {
  const dsl = generateDroneDsl();

  it("produces DSL that passes the validator", () => {
    expect(validateDsl(dsl).ok).toBe(true);
  });

  it("colors every major part (selectable assembly)", () => {
    // body, arms, motors, guards, props, legs, battery, pcb, camera
    const colorCalls = (dsl.match(/color\(/g) ?? []).length;
    expect(colorCalls).toBeGreaterThanOrEqual(9);
  });

  it("includes internal components inside a hollow shell", () => {
    expect(dsl).toContain("caseInner");           // hollow case
    expect(dsl).toMatch(/subtract\(caseOuter, caseInner\)/);
    expect(dsl).toContain("battery");
    expect(dsl).toContain("pcb");
    expect(dsl).toContain('"#1b5e3a"');            // green PCB
  });

  it("models propellers as THIN blades, not giant solid discs (the bug)", () => {
    // The LLM bug was props = cylinder(2, 110): a ⌀220mm solid disc.
    // Our blades are thin boxes; assert no huge-radius prop cylinder exists.
    const propDiscBug = /prop\w*\s*=\s*cylinder\(\s*\d+\s*,\s*(\d{3,})\s*\)/i.test(dsl);
    expect(propDiscBug).toBe(false);
    expect(dsl).toContain("bladeRaw = box(");      // blades are boxes
  });

  it("uses ducted guard RINGS (subtract), not solid guard discs", () => {
    expect(dsl).toMatch(/guardRaw = subtract\(cylinder/);
  });

  it("uses circularPattern to place the 4 motors/guards/props", () => {
    expect(dsl).toContain("circularPattern(motorOne, 4)");
    expect(dsl).toContain("circularPattern(guardOne, 4)");
  });
});
