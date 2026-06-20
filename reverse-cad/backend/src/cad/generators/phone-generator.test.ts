import { describe, it, expect } from "vitest";
import { isPhone, generatePhoneDsl } from "./phone-generator";
import { validateDsl } from "../../dsl-validator";

describe("isPhone — detection", () => {
  it.each(["phone", "a phone", "smartphone", "iphone", "mobile phone"])(
    "matches %j", (p) => expect(isPhone(p)).toBe(true),
  );
  it.each(["coffee mug", "drone", "laptop", "chair"])(
    "does not match %j", (p) => expect(isPhone(p)).toBe(false),
  );
});

describe("generatePhoneDsl", () => {
  const dsl = generatePhoneDsl();
  it("passes the validator", () => expect(validateDsl(dsl).ok).toBe(true));
  it("has a screen, camera lenses, and internal battery + mainboard", () => {
    expect(dsl).toContain("phoneScreen");
    expect(dsl).toContain("lenses");
    expect(dsl).toContain("battery");
    expect(dsl).toContain("mainboard");
    expect(dsl).toContain('"#1b5e3a"'); // green board
  });
  it("colors at least 7 selectable parts", () => {
    expect((dsl.match(/color\(/g) ?? []).length).toBeGreaterThanOrEqual(7);
  });
});
