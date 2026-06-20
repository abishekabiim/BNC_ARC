import { describe, it, expect } from "vitest";
import { isMug, generateMugDsl } from "./mug-generator";
import { validateDsl } from "../../dsl-validator";

describe("isMug — detection", () => {
  it.each(["coffee mug", "mug", "a mug", "tea cup", "coffee cup"])(
    "matches %j", (p) => expect(isMug(p)).toBe(true),
  );
  it.each(["bottle", "drone", "table"])(
    "does not match %j", (p) => expect(isMug(p)).toBe(false),
  );
});

describe("generateMugDsl", () => {
  const dsl = generateMugDsl();
  it("passes the validator", () => expect(validateDsl(dsl).ok).toBe(true));
  it("is a hollow body with a ring handle", () => {
    expect(dsl).toMatch(/subtract\(outer, inner\)/);
    expect(dsl).toContain("handle");
  });
});
