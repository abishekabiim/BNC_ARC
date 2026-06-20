import { describe, it, expect } from "vitest";
import { isWrench, generateWrenchDsl } from "./wrench-generator";
import { validateDsl } from "../../dsl-validator";

describe("isWrench — detection", () => {
  it.each(["wrench", "a wrench", "spanner", "open-end wrench"])(
    "matches %j", (p) => expect(isWrench(p)).toBe(true),
  );
  it.each(["drone", "car", "mug"])(
    "does not match %j", (p) => expect(isWrench(p)).toBe(false),
  );
});

describe("generateWrenchDsl", () => {
  const dsl = generateWrenchDsl();
  it("passes the validator", () => expect(validateDsl(dsl).ok).toBe(true));
  it("has a handle, head, and a cut jaw slot", () => {
    expect(dsl).toContain("handle");
    expect(dsl).toContain("head");
    expect(dsl).toMatch(/subtract\(body, jaw\)/);
  });
});
