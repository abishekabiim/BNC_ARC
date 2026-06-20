import { describe, it, expect } from "vitest";
import { isTable, generateTableDsl } from "./table-generator";
import { validateDsl } from "../../dsl-validator";

describe("isTable — detection", () => {
  it.each(["table", "a table", "desk", "dining table", "coffee table"])(
    "matches %j", (p) => expect(isTable(p)).toBe(true),
  );
  it.each(["chair", "drone", "bottle"])(
    "does not match %j", (p) => expect(isTable(p)).toBe(false),
  );
});

describe("generateTableDsl", () => {
  const dsl = generateTableDsl();
  it("passes the validator", () => expect(validateDsl(dsl).ok).toBe(true));
  it("does not use the blocked identifier 'top'", () => {
    // window.top is blocked; the var must be 'tabletop'
    expect(/\btop\b/.test(dsl)).toBe(false);
    expect(dsl).toContain("tabletop");
  });
  it("has 4 explicitly-placed legs (not pinwheeled)", () => {
    expect(dsl).toContain("legFL");
    expect(dsl).toContain("legRR");
  });
});
