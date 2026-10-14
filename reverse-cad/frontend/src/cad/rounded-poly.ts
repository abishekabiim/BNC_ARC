/**
 * Corner-radius solver: an outline given as corner points with a radius each,
 * turned into the exact chain of lines and tangent arcs it describes.
 *
 * This is how engineering drawings are actually dimensioned — straight runs
 * between corners, and an `R` on each corner — and it is the one part of
 * reproducing such a drawing that is pure arithmetic. Asking an author (human
 * or model) to derive eight tangent-arc centres by hand instead produced
 * profiles whose arcs were plausible but wrong: bulges where the outline should
 * run straight, a radius sweeping the wrong way into a self-intersecting curl,
 * and wires that would not close.
 *
 * For a corner at V between neighbours P and N with radius r:
 *   u, w    unit vectors from V toward P and N
 *   α       the angle between them, acos(u·w)
 *   t       r / tan(α/2)        — how far back along each edge the arc starts
 *   T1, T2  V + u·t, V + w·t    — the tangent points
 *   C       V + bisector·(r / sin(α/2))  — the arc centre, equidistant from both edges
 *
 * The formula is orientation-agnostic: it produces the correct convex fillet on
 * a normal corner and the correct concave one on a reflex corner, so a drawing's
 * inside radii need no special handling.
 *
 * Pure 2-D — no three.js, no OCCT — so every case here is unit-tested.
 */
import type { SketchSegment } from "./dsl";

/** A corner: x, y and the radius to apply there (0 or omitted = sharp). */
export type RoundedVertex = [x: number, y: number, r?: number];

type V2 = { x: number; y: number };

const sub = (a: V2, b: V2): V2 => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: V2, b: V2): V2 => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: V2, k: number): V2 => ({ x: a.x * k, y: a.y * k });
const len = (a: V2): number => Math.hypot(a.x, a.y);
const unit = (a: V2): V2 => {
  const l = len(a);
  return l > 1e-12 ? { x: a.x / l, y: a.y / l } : { x: 0, y: 0 };
};
const deg = (rad: number): number => (rad * 180) / Math.PI;

/** Corners closer to straight than this are treated as collinear — no arc. */
const COLLINEAR_EPS = 1e-9;

export interface SolvedCorner {
  index: number;
  /** Tangent point where the incoming edge meets the arc. */
  t1: V2;
  /** Tangent point where the arc meets the outgoing edge. */
  t2: V2;
  centre: V2;
  radius: number;
  /** Degrees, as the DSL's arc() takes them. */
  a1: number;
  a2: number;
  /** How far back along each adjacent edge the arc begins. */
  setback: number;
}

export class RoundedPolyError extends Error {}

/**
 * Solve one corner. Returns null for a sharp corner (r = 0) or a collinear one,
 * where the outline simply passes through the vertex.
 */
export function solveCorner(prev: V2, v: V2, next: V2, r: number, index = 0): SolvedCorner | null {
  if (!(r > 0)) return null;
  const u = unit(sub(prev, v));
  const w = unit(sub(next, v));
  if (len(u) === 0 || len(w) === 0) {
    throw new RoundedPolyError(`Corner ${index}: coincident points — a corner needs two distinct neighbours.`);
  }
  const cosA = Math.max(-1, Math.min(1, u.x * w.x + u.y * w.y));
  const alpha = Math.acos(cosA);
  // Straight through, or doubled back on itself: no arc is defined.
  if (alpha < COLLINEAR_EPS || Math.PI - alpha < COLLINEAR_EPS) return null;

  const setback = r / Math.tan(alpha / 2);
  const t1 = add(v, mul(u, setback));
  const t2 = add(v, mul(w, setback));
  const bis = unit(add(u, w));
  const centre = add(v, mul(bis, r / Math.sin(alpha / 2)));

  const a1raw = Math.atan2(t1.y - centre.y, t1.x - centre.x);
  const a2raw = Math.atan2(t2.y - centre.y, t2.x - centre.x);
  // arc() always sweeps counter-clockwise from a1 to a2, so order the angles to
  // give the MINOR arc — the one that actually rounds this corner. Taking them
  // in the wrong order traces the complementary major arc: a small radius then
  // renders as a near-full loop, which is the curl seen on a mis-built profile.
  const ccw = (a2raw - a1raw + 2 * Math.PI) % (2 * Math.PI);
  const [a1, a2] = ccw <= Math.PI ? [a1raw, a2raw] : [a2raw, a1raw];

  return { index, t1, t2, centre, radius: r, a1: deg(a1), a2: deg(a2), setback };
}

/**
 * Expand a closed outline of corner points + radii into sketch segments.
 *
 * Emits, around the loop: a line from the previous corner's exit tangent to
 * this corner's entry tangent, then this corner's arc. The result is a closed
 * chain whose junctions are exact by construction — no endpoint is ever written
 * by hand, which is what made hand-built arc profiles fail to close.
 */
export function roundedPolySegments(vertices: RoundedVertex[]): SketchSegment[] {
  if (vertices.length < 3) {
    throw new RoundedPolyError(`A closed outline needs at least 3 corners; got ${vertices.length}.`);
  }
  const pts: V2[] = vertices.map(([x, y]) => ({ x, y }));
  const radii = vertices.map(([, , r]) => r ?? 0);
  const n = pts.length;

  const solved = pts.map((v, i) => {
    const r = radii[i]!;
    if (!(r >= 0)) throw new RoundedPolyError(`Corner ${i}: radius must be 0 or positive, got ${r}.`);
    return solveCorner(pts[(i - 1 + n) % n]!, v, pts[(i + 1) % n]!, r, i);
  });

  // A radius only fits if it and its neighbour leave room on the edge between
  // them. Catching it here names the edge and the numbers; letting it through
  // produces an outline that doubles back on itself and fails much later with
  // nothing to point at.
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const edge = len(sub(pts[j]!, pts[i]!));
    const need = (solved[i]?.setback ?? 0) + (solved[j]?.setback ?? 0);
    if (need > edge + 1e-9) {
      throw new RoundedPolyError(
        `Corner radii do not fit between corner ${i} (${pts[i]!.x}, ${pts[i]!.y}) and corner ${j} ` +
        `(${pts[j]!.x}, ${pts[j]!.y}): that edge is ${edge.toFixed(3)} mm, but R${radii[i]} and ` +
        `R${radii[j]} need ${need.toFixed(3)} mm of it. Reduce a radius or move a corner.`,
      );
    }
  }

  const segs: SketchSegment[] = [];
  for (let i = 0; i < n; i++) {
    const cur = solved[i];
    const prevIdx = (i - 1 + n) % n;
    const prev = solved[prevIdx];
    // Where the straight run into this corner begins and ends.
    const from = prev ? prev.t2 : pts[prevIdx]!;
    const to = cur ? cur.t1 : pts[i]!;
    if (len(sub(to, from)) > 1e-12) {
      segs.push({ kind: "line", x1: from.x, y1: from.y, x2: to.x, y2: to.y });
    }
    if (cur) {
      segs.push({ kind: "arc", cx: cur.centre.x, cy: cur.centre.y, r: cur.radius, a1: cur.a1, a2: cur.a2 });
    }
  }
  return segs;
}
