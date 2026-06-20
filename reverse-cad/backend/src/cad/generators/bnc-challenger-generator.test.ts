/**
 * BNC Challenger deterministic generator tests.
 *
 *  - isBNCChallenger() must trigger for the real-world prompts users type,
 *    including the misspelling "BNC CHALLENGEER" that previously fell through
 *    to the unreliable LLM path.
 *  - generateBNCChallengerDsl() must always produce DSL that passes the
 *    validator (the fast path only returns it when validation succeeds).
 */

import { describe, it, expect } from "vitest";
import { isBNCChallenger, generateBNCChallengerDsl } from "./bnc-challenger-generator";
import { validateDsl } from "../../dsl-validator";

describe("isBNCChallenger — detection", () => {
  it.each([
    "BNC Challenger",
    "bnc challenger",
    "BNC CHALLENGEER",          // the exact typo from the bug report
    "bnc challengeer electric",
    "make me a bnc challenger scooter",
    "BNC electric scooter",
    "bnc scooter",
    "challenger scooter",
  ])("matches %j", (prompt) => {
    expect(isBNCChallenger(prompt)).toBe(true);
  });

  it.each([
    "coffee mug",
    "spur gear",
    "a red car",
    "office chair",
    "bnc",                      // brand alone is not enough
    "challenger",              // generic word alone is not enough
  ])("does not match %j", (prompt) => {
    expect(isBNCChallenger(prompt)).toBe(false);
  });
});

describe("generateBNCChallengerDsl — validity", () => {
  it("produces DSL that passes the validator", () => {
    const dsl = generateBNCChallengerDsl();
    const result = validateDsl(dsl);
    expect(result.ok).toBe(true);
  });

  it("colors every major part (blue frame + dark body)", () => {
    const dsl = generateBNCChallengerDsl();
    expect(dsl).toContain('"#2196F3"'); // blue frame
    expect(dsl).toContain("color(");    // uses color() calls
    // Wheels are colored then transformed — the renderer must see through that
    // (covered by frontend evaluate.color.test.ts); here we assert they exist.
    expect(dsl).toMatch(/rotateX\(\s*\w+\s*,\s*90\s*\)/);
  });
});
