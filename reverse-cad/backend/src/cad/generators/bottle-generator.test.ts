import { describe, it, expect } from "vitest";
import { isBottle, generateBottleDsl } from "./bottle-generator";
import { validateDsl } from "../../dsl-validator";

describe("isBottle — detection", () => {
  it.each(["bottle", "a bottle", "water bottle", "flask"])(
    "matches %j", (p) => expect(isBottle(p)).toBe(true),
  );
  it.each(["table", "drone", "coffee mug"])(
    "does not match %j", (p) => expect(isBottle(p)).toBe(false),
  );
});

describe("generateBottleDsl", () => {
  const dsl = generateBottleDsl();
  it("passes the validator", () => expect(validateDsl(dsl).ok).toBe(true));
  it("revolves a smooth profile (not stacked cylinders) and adds a cap", () => {
    expect(dsl).toContain("revolve(sk)");
    expect(dsl).toContain("cap");
  });
  it("profile is a closed xz wire", () => {
    expect(dsl).toContain('sketch("xz")');
    // first and last sketch points both touch the axis (x=0) and close
    expect(dsl).toContain("sk.line(0, 0, 36, 0)");
    expect(dsl).toContain("sk.line(0, 235, 0, 0)");
  });
});
