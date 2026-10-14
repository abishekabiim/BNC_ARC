/**
 * Sketch chain analysis — does this profile actually close, and if not, where?
 *
 * `BRepBuilderAPI_MakeWire` needs each edge to meet the previous one within
 * `Precision::Confusion` (~1e-7). A profile built from arcs almost never does
 * on the first try: an arc's ends are `(cx + r·cos a, cy + r·sin a)`, so a line
 * endpoint written as a round number like `11.4` misses the arc it should join
 * by whatever the trig actually produced. The wire then either refuses to build
 * or — worse — builds OPEN, and `loft()` blends two open wires into a ribbon
 * instead of a solid. That is what "loft() failed — wires may not be
 * compatible" was really reporting.
 *
 * So: measure every junction. Float-level misses get bridged silently (they are
 * arithmetic, not design); anything larger is a real modelling error and is
 * reported with the segment indices, the two points and the distance, because
 * "segments may not be connected" is not something anyone can act on.
 *
 * Pure 2-D sketch space — no three.js, no OCCT — so it is unit-testable.
 */
import type { SketchSegment } from "./dsl";

export type Pt2 = [number, number];

/**
 * OCCT's `Precision::Confusion`. MakeWire already treats endpoints this close as
 * coincident, so such junctions need NOTHING done to them.
 *
 * Bridging them is actively harmful: an arc chain's junctions land ~1e-16 apart
 * (cos(270°) is -1.8e-16, not 0), and a "bridge" across that is a degenerate
 * edge shorter than the kernel's own tolerance. A wire carrying four of those
 * built fine and then failed in ThruSections as "loft() failed — wires may not
 * be compatible" — the bug this file was written to fix, reintroduced by the
 * fix itself. Verified against the real kernel: same profile, welds removed,
 * builds clean.
 */
export const OCCT_CONFUSION = 1e-7;

/**
 * Gaps above OCCT's confusion but at or below this (mm) are real but tiny — an
 * endpoint rounded to 3 decimals against an arc's exact one. They get a bridging
 * edge, which is long enough to be valid geometry. Above this it is a modelling
 * error and is reported: a profile out by 0.01 mm still fails loudly.
 */
export const WELD_TOLERANCE = 1e-3;

const dist = (a: Pt2, b: Pt2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Arc endpoint: OCCT sweeps a1 → a2 counter-clockwise, angles in degrees. */
function arcEnds(cx: number, cy: number, r: number, a1: number, a2: number): [Pt2, Pt2] {
  const rad = (d: number) => (d * Math.PI) / 180;
  return [
    [cx + r * Math.cos(rad(a1)), cy + r * Math.sin(rad(a1))],
    [cx + r * Math.cos(rad(a2)), cy + r * Math.sin(rad(a2))],
  ];
}

/**
 * Where a segment starts and ends in sketch space, or null when it is a closed
 * loop in its own right (circle, rect, ellipse, polygon) and so has no ends to
 * join to a neighbour.
 */
export function segmentEnds(seg: SketchSegment): [Pt2, Pt2] | null {
  switch (seg.kind) {
    case "line": return [[seg.x1, seg.y1], [seg.x2, seg.y2]];
    case "arc": return arcEnds(seg.cx, seg.cy, seg.r, seg.a1, seg.a2);
    case "spline": {
      const p = seg.points;
      if (p.length < 2) return null;
      return [[p[0]![0], p[0]![1]], [p[p.length - 1]![0], p[p.length - 1]![1]]];
    }
    default: return null; // circle / rect / ellipse / polygon — already closed
  }
}

export interface SketchGap {
  /** Index of the segment whose END does not meet the next segment's START. */
  fromIndex: number;
  /** The segment it should meet; equals 0 when this is the closing gap. */
  toIndex: number;
  from: Pt2;
  to: Pt2;
  distance: number;
  /** True for the last→first junction, i.e. the profile does not close. */
  closing: boolean;
}

export interface SketchChainReport {
  /** Every segment is a self-closed loop — nothing to chain, nothing to check. */
  selfClosed: boolean;
  /** Gaps larger than the weld tolerance: real errors the author must fix. */
  gaps: SketchGap[];
  /** Junctions the kernel cannot close on its own — bridged with a real edge. */
  welds: SketchGap[];
  /**
   * Junctions within OCCT's confusion: left completely alone. Reported only so
   * the behaviour is observable in tests — bridging these is what broke loft.
   */
  negligible: SketchGap[];
  /** No gaps beyond tolerance, and the profile returns to its start. */
  closed: boolean;
}

/**
 * Walk the chain once, taking each segment in whichever DIRECTION continues the
 * loop, and measure every junction including last → first.
 *
 * Direction matters because the DSL's `arc()` only ever sweeps counter-clockwise
 * from a1 to a2, so an arc that rounds a corner clockwise can only be written
 * with its endpoints "backwards". Such a profile is perfectly valid — OCCT's
 * MakeWire reverses edges as needed to connect them — but comparing each
 * segment's a2-end against the next segment's a1-start called it a gap and
 * rejected correct geometry. The corner-radius solver emits minor arcs, so this
 * is the normal case, not an edge case.
 *
 * A sketch mixing self-closed loops with a chain is left alone (`selfClosed`
 * false, no gaps) — that is a multi-loop profile, not a broken chain.
 */
export function analyzeSketchChain(segments: SketchSegment[], tol = WELD_TOLERANCE): SketchChainReport {
  const ends = segments.map(segmentEnds);
  const chainable = ends.filter((e): e is [Pt2, Pt2] => e !== null);
  if (chainable.length === 0) return { selfClosed: true, gaps: [], welds: [], negligible: [], closed: true };
  // Mixed content: some closed loops, some open segments. Not a single chain.
  if (chainable.length !== segments.length) {
    return { selfClosed: false, gaps: [], welds: [], negligible: [], closed: false };
  }

  const walk = (flipFirst: boolean): SketchGap[] => {
    const n = ends.length;
    const first = ends[0]!;
    const entry = flipFirst ? first[1] : first[0];
    let current = flipFirst ? first[0] : first[1];
    const out: SketchGap[] = [];
    for (let i = 1; i < n; i++) {
      const [s, e] = ends[i]!;
      const ds = dist(current, s);
      const de = dist(current, e);
      const forward = ds <= de;
      out.push({
        fromIndex: i - 1, toIndex: i,
        from: current, to: forward ? s : e,
        distance: forward ? ds : de, closing: false,
      });
      current = forward ? e : s;
    }
    out.push({ fromIndex: n - 1, toIndex: 0, from: current, to: entry, distance: dist(current, entry), closing: true });
    return out;
  };

  // Segment 0's own direction is unknown too; take whichever reading of the loop
  // leaves the least total discontinuity.
  const total = (js: SketchGap[]) => js.reduce((s, j) => s + j.distance, 0);
  const a = walk(false);
  const b = walk(true);
  const junctions = total(b) < total(a) ? b : a;

  const gaps: SketchGap[] = [];
  const welds: SketchGap[] = [];
  const negligible: SketchGap[] = [];
  for (const j of junctions) {
    if (j.distance === 0) continue;
    if (j.distance <= OCCT_CONFUSION) negligible.push(j);
    else if (j.distance <= tol) welds.push(j);
    else gaps.push(j);
  }
  return { selfClosed: false, gaps, welds, negligible, closed: gaps.length === 0 };
}

/** One-line description of a segment, for an error a human can act on. */
export function describeSegment(seg: SketchSegment, index: number): string {
  const n = (v: number) => (Math.round(v * 1000) / 1000).toString();
  switch (seg.kind) {
    case "line": return `#${index} line(${n(seg.x1)}, ${n(seg.y1)} → ${n(seg.x2)}, ${n(seg.y2)})`;
    case "arc": return `#${index} arc(c=${n(seg.cx)},${n(seg.cy)} r=${n(seg.r)} ${n(seg.a1)}°→${n(seg.a2)}°)`;
    case "spline": return `#${index} spline(${seg.points.length} pts)`;
    default: return `#${index} ${seg.kind}`;
  }
}

/**
 * The message thrown when a profile does not close. It names the offending
 * junction, both points and the distance, so the fix is arithmetic rather than
 * archaeology — and spells out the arc-endpoint formula, since a mismatched
 * `arc()` is the usual cause.
 */
export function formatGapError(segments: SketchSegment[], report: SketchChainReport): string {
  const n = (v: number) => (Math.round(v * 1000) / 1000).toString();
  const lines = report.gaps.slice(0, 4).map((g) => {
    const what = g.closing
      ? `the profile never closes: last segment ${describeSegment(segments[g.fromIndex]!, g.fromIndex)} ends at (${n(g.from[0])}, ${n(g.from[1])}), but the first segment starts at (${n(g.to[0])}, ${n(g.to[1])})`
      : `${describeSegment(segments[g.fromIndex]!, g.fromIndex)} ends at (${n(g.from[0])}, ${n(g.from[1])}), but ${describeSegment(segments[g.toIndex]!, g.toIndex)} starts at (${n(g.to[0])}, ${n(g.to[1])})`;
    return `  • gap of ${n(g.distance)} mm — ${what}`;
  });
  const more = report.gaps.length > 4 ? `\n  • …and ${report.gaps.length - 4} more` : "";
  return (
    `Sketch profile is not a closed wire — ${report.gaps.length} gap${report.gaps.length === 1 ? "" : "s"}:\n` +
    lines.join("\n") + more +
    `\nEvery segment's end point must equal the next one's start point. An arc's ends are ` +
    `(cx + r·cos a1, cy + r·sin a1) and (cx + r·cos a2, cy + r·sin a2) — compute the neighbouring ` +
    `line endpoints from those rather than rounding them.`
  );
}

/**
 * Insert bridging lines across weld-tolerance gaps so the wire builder sees a
 * connected chain. Only `welds` are bridged — never `negligible` junctions,
 * whose bridge would be shorter than the kernel's own tolerance and would make
 * the wire unusable. Returns the segments unchanged when there is nothing to do.
 */
export function weldSketchChain(segments: SketchSegment[], report: SketchChainReport): SketchSegment[] {
  if (report.welds.length === 0) return segments;
  const byFrom = new Map(report.welds.map((w) => [w.fromIndex, w]));
  const out: SketchSegment[] = [];
  segments.forEach((seg, i) => {
    out.push(seg);
    const w = byFrom.get(i);
    if (w) out.push({ kind: "line", x1: w.from[0], y1: w.from[1], x2: w.to[0], y2: w.to[1] });
  });
  return out;
}
