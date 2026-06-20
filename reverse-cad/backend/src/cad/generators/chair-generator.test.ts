import { describe, it, expect } from "vitest";
import { isChair, generateChairDsl } from "./chair-generator";
import { validateDsl } from "../../dsl-validator";

describe("isChair — detection", () => {
  it.each(["chair", "a chair", "office chair", "armchair", "stool"])(
    "matches %j", (p) => expect(isChair(p)).toBe(true),
  );
  it.each(["table", "drone", "coffee mug"])(
    "does not match %j", (p) => expect(isChair(p)).toBe(false),
  );
});

describe("generateChairDsl", () => {
  const dsl = generateChairDsl();
  it("passes the validator", () => expect(validateDsl(dsl).ok).toBe(true));
  it("has seat, backrest, and 4 legs", () => {
    expect(dsl).toContain("seat");
    expect(dsl).toContain("backrest");
    expect(dsl).toContain("legFL");
    expect(dsl).toContain("legRR");
  });
  it("colors seat, backrest, and legs", () => {
    expect((dsl.match(/color\(/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
});
