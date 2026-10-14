import { describe, it, expect } from "vitest";
import {
  segmentEnds, analyzeSketchChain, weldSketchChain, formatGapError, describeSegment,
  WELD_TOLERANCE, OCCT_CONFUSION,
} from "./sketch-wire";
import type { SketchSegment } from "./dsl";

const line = (x1: number, y1: number, x2: number, y2: number): SketchSegment => ({ kind: "line", x1, y1, x2, y2 });
const arc = (cx: number, cy: number, r: number, a1: number, a2: number): SketchSegment => ({ kind: "arc", cx, cy, r, a1, a2 });

/** A 20x10 slot: two lines joined by two 180° end arcs — the classic arc chain. */
const slot: SketchSegment[] = [
  line(0, 0, 20, 0),
  arc(20, 5, 5, -90, 90),
  line(20, 10, 0, 10),
  arc(0, 5, 5, 90, 270),
];

describe("segmentEnds", () => {
  it("derives an arc's ends from its centre, radius and angles", () => {
    const [s, e] = segmentEnds(arc(10, 0, 4, 0, 90))!;
    expect(s[0]).toBeCloseTo(14); expect(s[1]).toBeCloseTo(0);
    expect(e[0]).toBeCloseTo(10); expect(e[1]).toBeCloseTo(4);
  });

  it("reads line and spline ends, and reports closed loops as having none", () => {
    expect(segmentEnds(line(1, 2, 3, 4))).toEqual([[1, 2], [3, 4]]);
    expect(segmentEnds({ kind: "spline", points: [[0, 0], [5, 5], [9, 1]] })).toEqual([[0, 0], [9, 1]]);
    expect(segmentEnds({ kind: "circle", cx: 0, cy: 0, r: 5 })).toBeNull();
    expect(segmentEnds({ kind: "rect", x: 0, y: 0, w: 1, h: 1 })).toBeNull();
    expect(segmentEnds({ kind: "polygon", points: [[0, 0], [1, 0], [0, 1]] })).toBeNull();
  });
});

describe("analyzeSketchChain", () => {
  it("accepts a properly closed line+arc profile", () => {
    const r = analyzeSketchChain(slot);
    expect(r.closed).toBe(true);
    expect(r.gaps).toEqual([]);
    // A geometrically perfect arc chain is not bit-exact: cos(270°) is -1.8e-16,
    // not 0. Those junctions are NEGLIGIBLE — inside OCCT's own confusion, so the
    // kernel closes them itself. Bridging them instead creates degenerate edges
    // and is exactly what made loft() fail.
    expect(r.welds).toEqual([]);
    expect(r.negligible.length).toBeGreaterThan(0);
    expect(r.negligible.every((w) => w.distance <= OCCT_CONFUSION)).toBe(true);
  });

  it("treats float-level misses as welds, not errors — the arc-endpoint rounding case", () => {
    // The author wrote the line's end as a round number; the arc actually starts
    // a fraction away. This must not fail the build.
    const nearly = [line(0, 0, 20.0005, 0), arc(20, 5, 5, -90, 90), line(20, 10, 0, 10), arc(0, 5, 5, 90, 270)];
    const r = analyzeSketchChain(nearly);
    expect(r.closed).toBe(true);
    expect(r.gaps).toEqual([]);
    expect(r.welds.some((w) => w.fromIndex === 0)).toBe(true);
    expect(r.welds.every((w) => w.distance > OCCT_CONFUSION && w.distance <= WELD_TOLERANCE)).toBe(true);
  });

  it("reports a real gap with both points, the distance and the segments involved", () => {
    const broken = [line(0, 0, 18, 0), arc(20, 5, 5, -90, 90), line(20, 10, 0, 10), arc(0, 5, 5, 90, 270)];
    const r = analyzeSketchChain(broken);
    expect(r.closed).toBe(false);
    expect(r.gaps).toHaveLength(1);
    expect(r.gaps[0]).toMatchObject({ fromIndex: 0, toIndex: 1, distance: 2, closing: false });
    expect(r.gaps[0]!.from).toEqual([18, 0]);
  });

  it("catches a profile that connects all the way round but never returns to its start", () => {
    // Every junction meets except last → first: MakeWire builds this happily as an
    // OPEN wire, and loft then makes a ribbon instead of a solid.
    const open = [line(0, 0, 20, 0), line(20, 0, 20, 10), line(20, 10, 0, 10)];
    const r = analyzeSketchChain(open);
    expect(r.closed).toBe(false);
    expect(r.gaps).toHaveLength(1);
    expect(r.gaps[0]!.closing).toBe(true);
    expect(r.gaps[0]!.distance).toBeCloseTo(10);
  });

  it("leaves self-closed and mixed sketches alone", () => {
    expect(analyzeSketchChain([{ kind: "circle", cx: 0, cy: 0, r: 5 }])).toMatchObject({ selfClosed: true, closed: true });
    expect(analyzeSketchChain([{ kind: "polygon", points: [[0, 0], [1, 0], [0, 1]] }])).toMatchObject({ selfClosed: true });
    // A loop plus a stray chain segment is a multi-loop profile, not a broken chain.
    const mixed = analyzeSketchChain([{ kind: "circle", cx: 0, cy: 0, r: 5 }, line(0, 0, 1, 1)]);
    expect(mixed.selfClosed).toBe(false);
    expect(mixed.gaps).toEqual([]);
  });
});

describe("weldSketchChain", () => {
  it("bridges only the tolerance-level junctions, leaving a clean chain untouched", () => {
    // A chain of exact line endpoints needs no welding at all.
    const square = [line(0, 0, 10, 0), line(10, 0, 10, 10), line(10, 10, 0, 10), line(0, 10, 0, 0)];
    expect(analyzeSketchChain(square).welds).toEqual([]);
    expect(weldSketchChain(square, analyzeSketchChain(square))).toBe(square);

    const nearly = [line(0, 0, 20.0005, 0), arc(20, 5, 5, -90, 90), line(20, 10, 0, 10), arc(0, 5, 5, 90, 270)];
    const welded = weldSketchChain(nearly, analyzeSketchChain(nearly));
    expect(welded.length).toBeGreaterThan(nearly.length);
    expect(welded[1]).toMatchObject({ kind: "line", x1: 20.0005, y1: 0, x2: 20, y2: 0 });
    // The welded chain now needs no further bridging.
    expect(analyzeSketchChain(welded).welds).toEqual([]);
    expect(analyzeSketchChain(welded).closed).toBe(true);
  });
});

describe("formatGapError", () => {
  it("names the junction, both points and the distance, and recalls the arc formula", () => {
    const broken = [line(0, 0, 18, 0), arc(20, 5, 5, -90, 90), line(20, 10, 0, 10), arc(0, 5, 5, 90, 270)];
    const msg = formatGapError(broken, analyzeSketchChain(broken));
    expect(msg).toMatch(/not a closed wire — 1 gap:/);
    expect(msg).toMatch(/gap of 2 mm/);
    expect(msg).toMatch(/#0 line\(0, 0 → 18, 0\)/);
    expect(msg).toMatch(/#1 arc\(c=20,5 r=5 -90°→90°\)/);
    expect(msg).toMatch(/cx \+ r·cos a1/);
  });

  it("says plainly when it is the closing gap, and caps a long list", () => {
    const open = [line(0, 0, 20, 0), line(20, 0, 20, 10), line(20, 10, 0, 10)];
    expect(formatGapError(open, analyzeSketchChain(open))).toMatch(/the profile never closes/);

    const many: SketchSegment[] = Array.from({ length: 8 }, (_, i) => line(i * 10, 0, i * 10 + 5, 0));
    const msg = formatGapError(many, analyzeSketchChain(many));
    expect(msg).toMatch(/…and 4 more/);
  });

  it("describes each segment kind readably", () => {
    expect(describeSegment(arc(1, 2, 3, 0, 90), 7)).toBe("#7 arc(c=1,2 r=3 0°→90°)");
    expect(describeSegment({ kind: "spline", points: [[0, 0], [1, 1]] }, 2)).toBe("#2 spline(2 pts)");
    expect(describeSegment({ kind: "circle", cx: 0, cy: 0, r: 1 }, 3)).toBe("#3 circle");
  });
});
