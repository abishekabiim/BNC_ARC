import { describe, it, expect } from "vitest";
import {
  parseExpectedSize, compareSize, formatSizeCheck, DEFAULT_BBOX_TOLERANCE,
} from "./expect-bbox";

describe("parseExpectedSize", () => {
  it("accepts the separators a drawing's numbers get typed with", () => {
    for (const s of ["31.2x47x10", "31.2 × 47 × 10", "31.2X47X10", " 31.2 x 47 x 10 "]) {
      expect(parseExpectedSize(s)).toEqual({ w: 31.2, d: 47, h: 10 });
    }
  });

  it("rejects anything that is not three numbers, rather than guessing", () => {
    // A typo must fail the check, never silently compare against garbage.
    for (const s of ["31.2x47", "31.2x47x10x2", "31.2xAxB", "", "x", "31.2x-47x10"]) {
      expect(parseExpectedSize(s)).toBeNull();
    }
  });
});

describe("compareSize", () => {
  const built = { w: 31.2, d: 47, h: 10 };

  it("passes when every stated axis is inside tolerance", () => {
    const c = compareSize(built, { w: 31.2, d: 47, h: 10 });
    expect(c.ok).toBe(true);
    expect(c.rows).toHaveLength(3);
    expect(c.tolerance).toBe(DEFAULT_BBOX_TOLERANCE);
    // Just inside ±0.5 still passes; the drawing's own rounding must not fail a build.
    expect(compareSize({ w: 31.7, d: 46.5, h: 10 }, built).ok).toBe(true);
  });

  it("fails the axis that is out, and reports the signed miss", () => {
    const c = compareSize({ w: 31.2, d: 47, h: 16 }, built);
    expect(c.ok).toBe(false);
    const h = c.rows.find((r) => r.axis === "H (Z)")!;
    expect(h.ok).toBe(false);
    expect(h.delta).toBeCloseTo(6);
    // The axes that were right stay right — the report says WHICH one is wrong.
    expect(c.rows.filter((r) => r.ok).map((r) => r.axis)).toEqual(["W (X)", "D (Y)"]);
  });

  it("skips an axis the drawing does not state instead of demanding zero", () => {
    // Thickness absent from the drawing: 0 means "not stated", not "must be 0".
    const c = compareSize({ w: 31.2, d: 999, h: 10 }, { w: 31.2, d: 0, h: 10 });
    expect(c.ok).toBe(true);
    expect(c.rows.map((r) => r.axis)).toEqual(["W (X)", "H (Z)"]);
    // Nothing stated at all: nothing to check, and that is not a pass to boast about.
    expect(compareSize(built, { w: 0, d: 0, h: 0 }).rows).toEqual([]);
  });

  it("honours a tighter or looser tolerance", () => {
    expect(compareSize({ w: 31.4, d: 47, h: 10 }, built, 0.1).ok).toBe(false);
    expect(compareSize({ w: 33, d: 47, h: 10 }, built, 2).ok).toBe(true);
  });
});

describe("formatSizeCheck", () => {
  it("names the failing axis with both numbers and the miss", () => {
    const out = formatSizeCheck(compareSize({ w: 31.2, d: 47, h: 16 }, { w: 31.2, d: 47, h: 10 }));
    expect(out).toMatch(/DIMENSION CHECK FAILED \(±0\.5 mm\)/);
    expect(out).toMatch(/does not match the drawing/);
    expect(out).toMatch(/FAIL H \(Z\)\s+built\s+16\.00\s+drawing\s+10\.00\s+off by \+6\.00 mm/);
    expect(out).toMatch(/ok\s+W \(X\)/);
  });

  it("says so plainly when it passed, or when there was nothing to check", () => {
    expect(formatSizeCheck(compareSize({ w: 10, d: 10, h: 10 }, { w: 10, d: 10, h: 10 })))
      .toMatch(/^DIMENSION CHECK PASSED/);
    expect(formatSizeCheck(compareSize({ w: 10, d: 10, h: 10 }, { w: 0, d: 0, h: 0 })))
      .toMatch(/nothing to compare/);
  });
});
