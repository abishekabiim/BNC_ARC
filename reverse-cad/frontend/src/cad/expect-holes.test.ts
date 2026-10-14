import { describe, it, expect } from "vitest";
import {
  parseExpectedHoles, compareHoles, formatHoleCheck, RADIUS_MATCH_TOLERANCE,
} from "./expect-holes";

/** The coupling plate as the kernel actually reported it (request #19). */
const COUPLING_PLATE = [
  100, 100, 50, 50, 29, 29, 19, 19, 12, 11, 8,
  4, 4, 4, 4, 4, 4, 4, 4,       // 8 x R4 — correct
  3, 3, 3, 3, 3, 3,             // 6 x R3 — the drawing says 8
];

describe("parseExpectedHoles", () => {
  it("reads the drawing's hole callouts", () => {
    expect(parseExpectedHoles("R3x8,R4x8,R11x1")).toEqual([
      { radius: 3, count: 8 }, { radius: 4, count: 8 }, { radius: 11, count: 1 },
    ]);
    expect(parseExpectedHoles("3x8")).toEqual([{ radius: 3, count: 8 }]);
    expect(parseExpectedHoles("R15.7×4")).toEqual([{ radius: 15.7, count: 4 }]);
    expect(parseExpectedHoles(" R3x8 , R4x8 ")).toHaveLength(2);
  });

  it("rejects malformed input rather than checking nothing", () => {
    for (const s of ["", "R3", "R3x", "x8", "Rax8", "R-3x8", "R3x2.5"]) {
      expect(parseExpectedHoles(s)).toBeNull();
    }
    // Duplicate radii cannot be allocated unambiguously — rejected, not guessed at.
    expect(parseExpectedHoles("R4x1,R4x1")).toBeNull();
    expect(parseExpectedHoles("R4x1,R4.02x1")).toBeNull();
    // A trailing separator is a harmless typo: the spec still parses in full.
    expect(parseExpectedHoles("R3x8,")).toEqual([{ radius: 3, count: 8 }]);
  });
});

describe("compareHoles", () => {
  it("catches the real defect: six R3 holes where the drawing wants eight", () => {
    const c = compareHoles(COUPLING_PLATE, [{ radius: 3, count: 8 }, { radius: 4, count: 8 }]);
    expect(c.ok).toBe(false);
    expect(c.rows).toEqual([
      { radius: 3, expected: 8, actual: 6, ok: false },
      { radius: 4, expected: 8, actual: 8, ok: true },
    ]);
  });

  it("passes when the model has them all, and leaves the profile's own radii alone", () => {
    const full = [...COUPLING_PLATE, 3, 3];
    const c = compareHoles(full, [{ radius: 3, count: 8 }, { radius: 4, count: 8 }, { radius: 11, count: 1 }]);
    expect(c.ok).toBe(true);
    // R100/R50/R29 are the plate's flanks, not holes — reported, never failed on.
    expect(c.others.map((o) => `R${o.radius}x${o.count}`)).toEqual(
      ["R100x2", "R50x2", "R29x2", "R19x2", "R12x1", "R8x1"],
    );
  });

  it("flags extra holes as well as missing ones", () => {
    const c = compareHoles([3, 3, 3], [{ radius: 3, count: 2 }]);
    expect(c.rows[0]).toEqual({ radius: 3, expected: 2, actual: 3, ok: false });
  });

  it("matches a radius within tolerance but never double-counts one face", () => {
    // A kernel radius of 3.02 is the same R3 hole.
    expect(compareHoles([3.02, 2.98], [{ radius: 3, count: 2 }]).ok).toBe(true);
    expect(compareHoles([3.5], [{ radius: 3, count: 1 }], RADIUS_MATCH_TOLERANCE).ok).toBe(false);
    // A face is claimed once: two near-identical radii count as two R4 holes,
    // not as one hole counted twice.
    expect(compareHoles([4, 4.02], [{ radius: 4, count: 2 }]).rows[0]!.actual).toBe(2);
  });

  it("reports a hole the model has none of", () => {
    const c = compareHoles([100, 50], [{ radius: 3, count: 8 }]);
    expect(c.rows[0]).toMatchObject({ actual: 0, ok: false });
  });
});

describe("formatHoleCheck", () => {
  it("says how many of which hole are missing", () => {
    const out = formatHoleCheck(
      compareHoles(COUPLING_PLATE, [{ radius: 3, count: 8 }, { radius: 4, count: 8 }]),
    );
    expect(out).toMatch(/HOLE CHECK FAILED — the model does not have the drawing's holes/);
    expect(out).toMatch(/FAIL R3\s+expected\s+8\s+found\s+6\s+\(2 MISSING\)/);
    expect(out).toMatch(/ok\s+R4\s+expected\s+8\s+found\s+8/);
    expect(out).toMatch(/other cylindrical faces, not checked: R100x2/);
  });

  it("passes plainly, and says when there was nothing to check", () => {
    expect(formatHoleCheck(compareHoles([3, 3], [{ radius: 3, count: 2 }]))).toMatch(/^HOLE CHECK PASSED/);
    expect(formatHoleCheck(compareHoles([], []))).toMatch(/nothing to compare/);
  });
});
