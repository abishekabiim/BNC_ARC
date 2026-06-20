/**
 * Geometry guard for the sketch-based DSL_SPEC examples.
 *
 * extrude()/revolve() build a planar face from the sketch wire, which fails
 * unless the wire is a single CLOSED loop: each segment's end point must equal
 * the next segment's start, and the last must return to the first. The grammar
 * validator (dsl-validator) cannot catch an open wire — only the OCCT face
 * builder does, at render time in the browser. This test recomputes every arc
 * endpoint analytically and asserts closure so a future edit to the car/bottle
 * examples can't silently ship an un-buildable profile.
 */

import { describe, it, expect } from "vitest";
import { DSL_SPEC } from "./dsl-spec";

type Pt = [number, number];
const EPS = 1e-6;

function getExampleBody(namePrefix: string): string {
  for (const section of DSL_SPEC.split(/\n### /).slice(1)) {
    const nl = section.indexOf("\n");
    if (section.slice(0, nl).trim().startsWith(namePrefix)) {
      return section.slice(nl + 1).trim();
    }
  }
  throw new Error(`Example not found: ${namePrefix}`);
}

/** Walk sk.line / sk.arc calls in source order → ordered [start, end] segments. */
function sketchSegments(body: string): Array<{ start: Pt; end: Pt }> {
  const segs: Array<{ start: Pt; end: Pt }> = [];
  const rad = (d: number) => (d * Math.PI) / 180;
  for (const raw of body.split("\n")) {
    const l = raw.trim();
    let m: RegExpExecArray | null;
    if ((m = /^sk\.line\(\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\)/.exec(l))) {
      const [x1, y1, x2, y2] = m.slice(1, 5).map(Number);
      segs.push({ start: [x1, y1], end: [x2, y2] });
    } else if ((m = /^sk\.arc\(\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\)/.exec(l))) {
      const [cx, cy, r, a1, a2] = m.slice(1, 6).map(Number);
      segs.push({
        start: [cx + r * Math.cos(rad(a1)), cy + r * Math.sin(rad(a1))],
        end:   [cx + r * Math.cos(rad(a2)), cy + r * Math.sin(rad(a2))],
      });
    }
  }
  return segs;
}

const same = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS;

describe("DSL_SPEC sketch examples form closed wires", () => {
  for (const name of ["sports car", "smooth bottle"]) {
    it(`${name}: every segment connects and the loop closes`, () => {
      const segs = sketchSegments(getExampleBody(name));
      expect(segs.length).toBeGreaterThan(2);
      for (let i = 1; i < segs.length; i++) {
        expect(
          same(segs[i]!.start, segs[i - 1]!.end),
          `segment ${i} start ${segs[i]!.start} != segment ${i - 1} end ${segs[i - 1]!.end}`,
        ).toBe(true);
      }
      expect(
        same(segs[segs.length - 1]!.end, segs[0]!.start),
        `wire does not close: last end ${segs[segs.length - 1]!.end} != first start ${segs[0]!.start}`,
      ).toBe(true);
    });
  }

  it("smooth bottle revolve profile stays at x >= 0 (valid for Z-axis revolve)", () => {
    const segs = sketchSegments(getExampleBody("smooth bottle"));
    for (const s of segs) {
      expect(s.start[0]).toBeGreaterThanOrEqual(-EPS);
      expect(s.end[0]).toBeGreaterThanOrEqual(-EPS);
    }
  });
});
