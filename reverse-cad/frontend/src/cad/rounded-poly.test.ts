import { describe, it, expect } from "vitest";
import { roundedPolySegments, solveCorner, RoundedPolyError, type RoundedVertex } from "./rounded-poly";
import { analyzeSketchChain } from "./sketch-wire";
import type { SketchSegment } from "./dsl";

/** Extents of the emitted chain, sampling each arc densely so a wrong sweep shows up. */
function chainBounds(segs: SketchSegment[]) {
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
  const put = (x: number, y: number) => {
    xMin = Math.min(xMin, x); xMax = Math.max(xMax, x);
    yMin = Math.min(yMin, y); yMax = Math.max(yMax, y);
  };
  for (const s of segs) {
    if (s.kind === "line") { put(s.x1, s.y1); put(s.x2, s.y2); }
    else if (s.kind === "arc") {
      const sweep = ((s.a2 - s.a1) + 360) % 360;
      for (let k = 0; k <= 64; k++) {
        const a = ((s.a1 + (sweep * k) / 64) * Math.PI) / 180;
        put(s.cx + s.r * Math.cos(a), s.cy + s.r * Math.sin(a));
      }
    }
  }
  return { xMin, xMax, yMin, yMax };
}

const arcs = (segs: SketchSegment[]) => segs.filter((s) => s.kind === "arc");
/**
 * Enclosed area of the outline. Samples each segment in TRAVERSAL order — an arc
 * whose parametric direction opposes the walk must still be sampled from the end
 * the chain arrives at, or the point list self-intersects and the area is wrong.
 */
function chainArea(segs: SketchSegment[]): number {
  const pts: Array<[number, number]> = [];
  const near = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
  let cursor: [number, number] | null = null;
  for (const s of segs) {
    if (s.kind === "line") {
      const a: [number, number] = [s.x1, s.y1];
      const b: [number, number] = [s.x2, s.y2];
      const forward = cursor === null || near(cursor, a);
      const [from, to] = forward ? [a, b] : [b, a];
      pts.push(from, to);
      cursor = to;
    } else if (s.kind === "arc") {
      const at = (deg: number): [number, number] => {
        const r = (deg * Math.PI) / 180;
        return [s.cx + s.r * Math.cos(r), s.cy + s.r * Math.sin(r)];
      };
      const sweep = ((s.a2 - s.a1) + 360) % 360;
      const startPt = at(s.a1);
      const forward = cursor === null || near(cursor, startPt);
      for (let k = 0; k <= 128; k++) {
        const f = k / 128;
        pts.push(at(forward ? s.a1 + sweep * f : s.a2 - sweep * f));
      }
      cursor = pts[pts.length - 1]!;
    }
  }
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]!;
    const [x2, y2] = pts[(i + 1) % pts.length]!;
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

describe("solveCorner", () => {
  it("puts a 90° fillet's tangent points and centre exactly where the geometry says", () => {
    // Corner at the origin between the +X and +Y edges, R5. A 90° corner sets
    // back by exactly r, and the centre sits at (r, r).
    const c = solveCorner({ x: 10, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 10 }, 5)!;
    expect(c.setback).toBeCloseTo(5, 9);
    expect(c.t1).toMatchObject({ x: expect.closeTo(5, 9), y: expect.closeTo(0, 9) });
    expect(c.t2).toMatchObject({ x: expect.closeTo(0, 9), y: expect.closeTo(5, 9) });
    expect(c.centre).toMatchObject({ x: expect.closeTo(5, 9), y: expect.closeTo(5, 9) });
    // The minor arc: 90°, never the 270° complement.
    expect(((c.a2 - c.a1) + 360) % 360).toBeCloseTo(90, 6);
  });

  it("sets back further on a shallow corner than a sharp one — r/tan(α/2)", () => {
    // 120° interior angle: setback = r/tan(60°) = 5/1.732 = 2.887
    const shallow = solveCorner({ x: -10, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 5 * Math.tan((60 * Math.PI) / 180) }, 5)!;
    expect(shallow.setback).toBeCloseTo(5 / Math.tan((60 * Math.PI) / 180), 6);
    // 60° interior angle: setback = r/tan(30°) = 8.66
    const sharp = solveCorner({ x: -10, y: 0 }, { x: 0, y: 0 }, { x: -5, y: 5 * Math.tan((60 * Math.PI) / 180) }, 5)!;
    expect(sharp.setback).toBeCloseTo(5 / Math.tan((30 * Math.PI) / 180), 5);
    expect(sharp.setback).toBeGreaterThan(shallow.setback);
  });

  it("returns no arc for a sharp corner, a zero radius or a straight-through point", () => {
    expect(solveCorner({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 }, 0)).toBeNull();
    expect(solveCorner({ x: 10, y: 0 }, { x: 0, y: 0 }, { x: -10, y: 0 }, 5)).toBeNull(); // collinear
    expect(() => solveCorner({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 }, 2)).toThrow(RoundedPolyError);
  });
});

describe("roundedPolySegments", () => {
  const rect = (r: number): RoundedVertex[] => [[0, 0, r], [40, 0, r], [40, 20, r], [0, 20, r]];

  it("rounds a rectangle without changing its extents, and emits one arc per corner", () => {
    const segs = roundedPolySegments(rect(5));
    expect(arcs(segs)).toHaveLength(4);
    const b = chainBounds(segs);
    // A fillet is tangent to both edges, so the outline still touches x=0..40, y=0..20.
    // A mirrored or major arc would push these well outside.
    expect(b.xMin).toBeCloseTo(0, 6); expect(b.xMax).toBeCloseTo(40, 6);
    expect(b.yMin).toBeCloseTo(0, 6); expect(b.yMax).toBeCloseTo(20, 6);
    // Area = rectangle minus the four corner offcuts: 4·(r² − πr²/4).
    expect(chainArea(segs)).toBeCloseTo(40 * 20 - 4 * (25 - (Math.PI * 25) / 4), 1);
  });

  it("produces a closed chain with no gaps — junctions are exact by construction", () => {
    for (const r of [0.5, 5, 9.999]) {
      const report = analyzeSketchChain(roundedPolySegments(rect(r)));
      expect(report.gaps).toEqual([]);
      expect(report.closed).toBe(true);
    }
  });

  it("gives the same outline whichever way round the corners are listed", () => {
    const cw = roundedPolySegments([...rect(5)].reverse());
    expect(arcs(cw)).toHaveLength(4);
    const b = chainBounds(cw);
    expect(b.xMax).toBeCloseTo(40, 6);
    expect(b.yMax).toBeCloseTo(20, 6);
    expect(chainArea(cw)).toBeCloseTo(chainArea(roundedPolySegments(rect(5))), 6);
  });

  it("mixes sharp and rounded corners, keeping the straight runs between them", () => {
    const segs = roundedPolySegments([[0, 0, 0], [40, 0, 5], [40, 20, 0], [0, 20, 5]]);
    expect(arcs(segs)).toHaveLength(2);
    expect(analyzeSketchChain(segs).closed).toBe(true);
    const b = chainBounds(segs);
    expect(b.xMin).toBeCloseTo(0, 6); expect(b.xMax).toBeCloseTo(40, 6);
  });

  it("rounds a concave corner inward — a step in the outline, not a bulge", () => {
    // An L: the inner corner at (20,20) is reflex, and its R4 must cut a concave
    // arc. If the solver treated it like a convex corner the outline would bulge
    // outside the L and the area would come out too large.
    const L: RoundedVertex[] = [[0, 0], [40, 0], [40, 20], [20, 20, 4], [20, 40], [0, 40]];
    const segs = roundedPolySegments(L);
    expect(arcs(segs)).toHaveLength(1);
    expect(analyzeSketchChain(segs).closed).toBe(true);
    const b = chainBounds(segs);
    expect(b.xMin).toBeCloseTo(0, 6); expect(b.xMax).toBeCloseTo(40, 6);
    expect(b.yMin).toBeCloseTo(0, 6); expect(b.yMax).toBeCloseTo(40, 6);
    // Sharp L area = 40·40 − 20·20 = 1200. A concave fillet ADDS material back
    // into the notch, so the area rises by r² − πr²/4 ≈ 3.43.
    expect(chainArea(segs)).toBeCloseTo(1200 + (16 - (Math.PI * 16) / 4), 1);
  });

  it("refuses a radius that does not fit, naming the edge and the numbers", () => {
    // The 20 mm edge cannot host R15 at both ends (2 × 15 = 30).
    expect(() => roundedPolySegments(rect(15))).toThrow(/do not fit between corner/);
    expect(() => roundedPolySegments(rect(15))).toThrow(/that edge is 20\.000 mm/);
    expect(() => roundedPolySegments([[0, 0], [1, 0]] as RoundedVertex[])).toThrow(/at least 3 corners/);
    expect(() => roundedPolySegments([[0, 0, -1], [10, 0], [0, 10]])).toThrow(/must be 0 or positive/);
  });
});
