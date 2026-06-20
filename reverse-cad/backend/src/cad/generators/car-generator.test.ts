import { describe, it, expect } from "vitest";
import { isCar, generateCarDsl } from "./car-generator";
import { validateDsl } from "../../dsl-validator";

describe("isCar — detection", () => {
  it.each(["car", "a car", "sedan", "sports car", "hatchback"])(
    "matches %j", (p) => expect(isCar(p)).toBe(true),
  );
  it.each(["drone", "wrench", "coffee mug", "scooter"])(
    "does not match %j", (p) => expect(isCar(p)).toBe(false),
  );
});

describe("generateCarDsl", () => {
  const dsl = generateCarDsl();
  it("passes the validator", () => expect(validateDsl(dsl).ok).toBe(true));
  it("uses ONE extruded side profile (not stacked boxes)", () => {
    expect(dsl).toContain('sketch("xz")');
    expect(dsl).toContain("extrude(sk, 1820)");
  });
  it("has wheel arches cut and 4 wheels", () => {
    expect(dsl).toContain("archF");
    expect(dsl).toContain("archR");
    expect(dsl).toContain("wheelFR");
    expect(dsl).toContain("wheelRL");
  });
});
