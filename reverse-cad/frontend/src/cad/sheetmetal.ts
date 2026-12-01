/**
 * Sheet metal, as arithmetic: the folded outline of a bent profile, its flat pattern, and the flat
 * pattern as a DXF file. Pure 2-D — no three.js, no OCCT — so every case is unit-tested
 * (sheetmetal.test.ts); the solids are built from these numbers in dsl.ts (SheetPart).
 *
 * A BENT PROFILE is the way a press brake makes a part: a strip of constant thickness T, bent at
 * each corner of a polyline with the inside radius R, and as long as `width` across the bends. The
 * polyline is one face of the sheet (its "reference face", as a CAD program's base-flange sketch
 * is), given by its virtual-sharp corners; the thickness lies to its left or right as you walk it.
 *
 * At a corner where the polyline turns by A (the bend angle, 90 for a right angle):
 *   the reference face is the bend's INSIDE (radius R) when the sheet lies on the outside of the
 *   turn, and its OUTSIDE (radius R + T) when the sheet lies on the inside of the turn;
 *   setback (along the reference face)   = rRef · tan(A/2)
 *   bend allowance (along the K-factor neutral line)   BA = rad(A) · (R + K·T)
 * and the flat length is the sum of the straight runs plus every BA. That is exact by
 * construction, the same arithmetic every sheet-metal CAD program uses, and it needs no unfolding
 * of surfaces — which is why a formed part (an emboss, a louver, a drawn cup), whose metal
 * stretches, has no flat pattern here at all.
 */
import type { SketchSegment } from "./dsl";
import { flatDimensions, type Polyline } from "./flatDimensions";

export type SheetSide = "left" | "right";
type V2 = { x: number; y: number };

const sub = (a: V2, b: V2): V2 => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: V2, b: V2): V2 => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: V2, k: number): V2 => ({ x: a.x * k, y: a.y * k });
const len = (a: V2): number => Math.hypot(a.x, a.y);
const unit = (a: V2): V2 => { const l = len(a); return { x: a.x / l, y: a.y / l }; };
const cross = (a: V2, b: V2): number => a.x * b.y - a.y * b.x;
const dot = (a: V2, b: V2): number => a.x * b.x + a.y * b.y;
const deg = (r: number): number => (r * 180) / Math.PI;
const rad = (d: number): number => (d * Math.PI) / 180;

/** An arc between two points about a centre, as the DSL's arc() takes it: counter-clockwise, the minor way. */
function arcSeg(centre: V2, r: number, p: V2, q: V2): SketchSegment {
  const ap = Math.atan2(p.y - centre.y, p.x - centre.x);
  const aq = Math.atan2(q.y - centre.y, q.x - centre.x);
  const ccw = (aq - ap + 4 * Math.PI) % (2 * Math.PI);
  const [a1, a2] = ccw <= Math.PI ? [ap, ap + ccw] : [aq, aq + (2 * Math.PI - ccw)];
  return { kind: "arc", cx: centre.x, cy: centre.y, r, a1: deg(a1), a2: deg(a2) };
}

/** An arc about a centre from angle a1 counter-clockwise to a2 (radians, a2 > a1): any length under a full turn (a curl). */
function curlArc(centre: V2, r: number, a1: number, a2: number): SketchSegment {
  return { kind: "arc", cx: centre.x, cy: centre.y, r, a1: deg(a1), a2: deg(a2) };
}

export interface ProfileSpec {
  /**
   * Virtual-sharp corners of the reference face, in the sketch's (x, y) — world (X, Z) for a part bent about Y.
   * A corner may carry its own inside bend radius as a third value ([x, y, r]); else `radius` applies.
   */
  points: Array<[number, number] | [number, number, number]>;
  thickness: number;
  /** Inside bend radius (of every corner that does not give its own). */
  radius: number;
  kFactor: number;
  /** Which side of the reference face the metal lies on, walking from the first point to the last. */
  side: SheetSide;
}

export interface ProfileBend {
  /** The corner (index into points) the bend is at. */
  vertex: number;
  /** Bend angle in degrees: how far the strip turns there (90 = a right angle). */
  angle: number;
  /** The reference face is the bend's inside (true) or its outside (false). */
  refInside: boolean;
  centre: V2;
  /** Inside radius of this bend. */
  radius: number;
  /** Radius of the reference face / the opposite face at this bend. */
  rRef: number;
  rOpp: number;
  /** How far back from the virtual-sharp corner the bend starts, along the reference face. */
  setback: number;
  /** Bend allowance: the length the bend takes in the flat. */
  ba: number;
  /**
   * The strip runs straight on into the next bend, round the same centre, with no flat between: the two are
   * one curl (a hinge knuckle written as three 100° corners is one 300° bend). Built as one arc, one bend.
   */
  continues: boolean;
}

export interface ProfileSolution {
  /** The closed outline of the bent strip's cross-section, ready for a sketch. */
  outline: SketchSegment[];
  bends: ProfileBend[];
  /** Per segment: unit direction, the normal pointing into the metal, its length corner to corner. */
  dirs: V2[];
  intoMetal: V2[];
  lengths: number[];
  /** Per segment: setback at its start and end corners (0 at the free ends). */
  setbackStart: number[];
  setbackEnd: number[];
  /** Per segment: length of its flat (straight) run. */
  straight: number[];
  /** Per segment: where its straight run starts in the flat pattern. */
  flatStart: number[];
  flatLength: number;
}

/** Solve a bent profile: the cross-section outline, every bend, and the flat length. */
export function solveProfile(spec: ProfileSpec): ProfileSolution {
  const { thickness: T, radius: R, kFactor: K } = spec;
  if (!(T > 0)) throw new Error("sheet thickness must be greater than 0");
  if (!(R >= 0)) throw new Error("sheet bend radius must be 0 or more");
  if (!(K >= 0 && K <= 1)) throw new Error("sheet K-factor must lie between 0 and 1");
  const P = spec.points.map(([x, y]) => ({ x, y }));
  const radiusAt = (i: number): number => {
    const r = spec.points[i]![2];
    if (r === undefined) return R;
    if (!(r >= 0)) throw new Error(`sheet profile corner ${i}: the bend radius must be 0 or more, got ${r}`);
    return r;
  };
  if (P.length < 2) throw new Error("a sheet profile needs at least two points");
  const n = P.length - 1;
  const s = spec.side === "right" ? -1 : 1;
  const dirs: V2[] = [];
  const lengths: number[] = [];
  for (let k = 0; k < n; k++) {
    const d = sub(P[k + 1]!, P[k]!);
    const l = len(d);
    if (l < 1e-9) throw new Error(`sheet profile points ${k} and ${k + 1} are the same point`);
    dirs.push(unit(d));
    lengths.push(l);
  }
  // the normal from the reference face into the metal: left of the walking direction for side "left"
  const intoMetal = dirs.map((d) => mul({ x: -d.y, y: d.x }, s));

  const bends: ProfileBend[] = [];
  for (let i = 1; i < n; i++) {
    const din = dirs[i - 1]!, dout = dirs[i]!;
    const c = cross(din, dout);
    const A = Math.acos(Math.max(-1, Math.min(1, dot(din, dout))));
    if (A < 1e-6) throw new Error(`sheet profile point ${i} is on a straight line: remove it (a bend needs a corner)`);
    if (A > Math.PI - rad(1)) throw new Error(`sheet profile bends back on itself at point ${i}: a 180 degree hem is not supported`);
    // The metal lies on the inside of the turn when it is on the side the strip turns towards.
    const turnsLeft = c > 0;
    const metalInsideTurn = turnsLeft === (s === 1);
    const Ri = radiusAt(i);
    const rRef = metalInsideTurn ? Ri + T : Ri;
    const rOpp = metalInsideTurn ? Ri : Ri + T;
    const setback = rRef * Math.tan(A / 2);
    const u = mul(din, -1), w = dout;
    const bis = unit(add(u, w));
    const centre = add(P[i]!, mul(bis, rRef / Math.cos(A / 2)));
    bends.push({ vertex: i, angle: deg(A), refInside: !metalInsideTurn, centre, radius: Ri, rRef, rOpp, setback, ba: A * (Ri + K * T), continues: false });
  }

  const setbackStart = lengths.map((_, k) => (k > 0 ? bends[k - 1]!.setback : 0));
  const setbackEnd = lengths.map((_, k) => (k < n - 1 ? bends[k]!.setback : 0));
  const straight = lengths.map((l, k) => l - setbackStart[k]! - setbackEnd[k]!);
  // A curl: two bends turned the same way about one centre with (next to) no flat between them. Corner points
  // written to three decimals leave a run of a few hundredths of a millimetre - that is no flat, it is one bend
  // going on, and it is built as one: a flat sliver would put a line across the curl and split it in the flat.
  const snap = Math.max(0.05, 0.02 * T);
  for (let j = 0; j + 1 < bends.length; j++) {
    const p = bends[j]!, q = bends[j + 1]!, k = j + 1;
    if (Math.abs(straight[k]!) < snap && p.refInside === q.refInside && Math.abs(p.radius - q.radius) < 1e-9 && p.radius > 0
      && len(sub(p.centre, q.centre)) < 2 * snap) {
      p.continues = true;
      straight[k] = 0;
    }
  }
  for (let j = 0; j < bends.length; j++) {
    if (j > 0 && bends[j - 1]!.continues) continue;
    let total = 0;
    for (let m = j; m < bends.length; m++) { total += bends[m]!.angle; if (!bends[m]!.continues) break; }
    if (total >= 359) throw new Error(`sheet profile curls a full turn or more from point ${j + 1}: a curl must stay under 360 degrees`);
  }
  // (the same at the free ends: a strip that starts or ends a few hundredths before / after a bend - the end of
  // a curl written to three decimals - starts or ends where the bend does, with no sliver)
  const trimStart = n >= 2 && Math.abs(straight[0]!) < snap;
  const trimEnd = n >= 2 && Math.abs(straight[n - 1]!) < snap;
  if (trimStart) straight[0] = 0;
  if (trimEnd) straight[n - 1] = 0;
  straight.forEach((v, k) => {
    if (v < -1e-9) {
      throw new Error(`sheet profile segment ${k} (${lengths[k]!.toFixed(2)} long) is too short for its bends: they need ` +
        `${(setbackStart[k]! + setbackEnd[k]!).toFixed(2)} of it with these bend radii and thickness ${T}`);
    }
  });
  const flatStart: number[] = [];
  let x = 0;
  for (let k = 0; k < n; k++) {
    flatStart.push(x);
    x += Math.max(0, straight[k]!) + (k < n - 1 ? bends[k]!.ba : 0);
  }

  // The outline: along the reference face, across the far end, back along the opposite face, across the start.
  const off = (p: V2, k: number): V2 => add(p, mul(intoMetal[k]!, T));
  const ref: SketchSegment[] = [];
  const opp: SketchSegment[] = [];
  let a = P[0]!, b = off(P[0]!, 0);
  if (trimStart) { a = add(P[1]!, mul(dirs[0]!, -bends[0]!.setback)); b = off(a, 0); }
  const start = a, startOff = b;
  for (let i = 1; i < n;) {
    const bend = bends[i - 1]!;
    let last = i;                                                  // a curl: the bends it is made of, as one
    while (bends[last - 1]!.continues && last < n - 1) last++;
    const t1 = add(P[i]!, mul(dirs[i - 1]!, -bend.setback));
    let t2 = add(P[last]!, mul(dirs[last]!, bends[last - 1]!.setback));
    const o1 = off(t1, i - 1);
    let o2 = off(t2, last);
    if (len(sub(t1, a)) > 1e-9) ref.push({ kind: "line", x1: a.x, y1: a.y, x2: t1.x, y2: t1.y });
    if (len(sub(o1, b)) > 1e-9) opp.push({ kind: "line", x1: b.x, y1: b.y, x2: o1.x, y2: o1.y });
    if (last === i) {
      if (bend.rRef > 1e-9) ref.push(arcSeg(bend.centre, bend.rRef, t1, t2));
      if (bend.rOpp > 1e-9) opp.push(arcSeg(bend.centre, bend.rOpp, o1, o2));
    } else {
      // ONE arc round the first bend's centre, through the whole turn of the curl, so that it leaves in the
      // direction the strip goes on in (the centres of a curl written with rounded corners differ by hundredths
      // of a millimetre: that difference goes into the straight after it, not into a sliver or a kink)
      const C = bend.centre;
      let total = 0;
      for (let m = i - 1; m <= last - 1; m++) total += rad(bends[m]!.angle);
      const ccw = cross(dirs[i - 1]!, dirs[i]!) > 0;
      const from = Math.atan2(t1.y - C.y, t1.x - C.x), to = ccw ? from + total : from - total;
      const at = (r: number): V2 => ({ x: C.x + r * Math.cos(to), y: C.y + r * Math.sin(to) });
      t2 = at(bend.rRef); o2 = at(bend.rOpp);
      ref.push(curlArc(C, bend.rRef, Math.min(from, to), Math.max(from, to)));
      opp.push(curlArc(C, bend.rOpp, Math.min(from, to), Math.max(from, to)));
    }
    a = t2; b = o2;
    i = last + 1;
  }
  // (a strip that ends where its last bend does ends there, across its thickness)
  const end = trimEnd ? a : P[n]!, endOff = trimEnd ? b : off(P[n]!, n - 1);
  if (len(sub(end, a)) > 1e-9) ref.push({ kind: "line", x1: a.x, y1: a.y, x2: end.x, y2: end.y });
  if (len(sub(endOff, b)) > 1e-9) opp.push({ kind: "line", x1: b.x, y1: b.y, x2: endOff.x, y2: endOff.y });
  const outline: SketchSegment[] = [
    ...ref,
    { kind: "line", x1: end.x, y1: end.y, x2: endOff.x, y2: endOff.y },
    ...opp.reverse().map((sg) => (sg.kind === "line" ? { kind: "line" as const, x1: sg.x2, y1: sg.y2, x2: sg.x1, y2: sg.y1 } : sg)),
    { kind: "line", x1: startOff.x, y1: startOff.y, x2: start.x, y2: start.y },
  ];

  return { outline, bends, dirs, intoMetal, lengths, setbackStart, setbackEnd, straight, flatStart, flatLength: x };
}

// ── The flat pattern, as 2-D drawing data ─────────────────────────────────────────────────────────

export type FlatEdge =
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number }
  | { kind: "arc"; cx: number; cy: number; r: number; a1: number; a2: number };

export interface FlatBendLine {
  x1: number; y1: number; x2: number; y2: number;
  /** Bend angle in degrees, its direction seen from the flat's top face, the inside radius, and the allowance. */
  angle: number;
  direction: "up" | "down";
  radius: number;
  ba: number;
}

/** A flat pattern in millimetres: the blank's outline, what is cut out of it, and where it is bent. */
export interface FlatPattern {
  name: string;
  thickness: number;
  radius: number;
  kFactor: number;
  /** Overall size of the blank. */
  length: number;
  width: number;
  /** Closed outer boundary of the blank. */
  outline: FlatEdge[];
  /** Round holes. */
  circles: Array<{ x: number; y: number; r: number }>;
  /** Other cut-outs (slots, rectangles), each a closed loop. */
  cutouts: FlatEdge[][];
  bends: FlatBendLine[];
}

/** A closed polygon as flat edges. */
export function polygonEdges(pts: Array<[number, number]>): FlatEdge[] {
  const out: FlatEdge[] = [];
  const clean = pts.filter((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length]!;
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9;
  });
  for (let i = 0; i < clean.length; i++) {
    const p = clean[i]!, q = clean[(i + 1) % clean.length]!;
    out.push({ kind: "line", x1: p[0], y1: p[1], x2: q[0], y2: q[1] });
  }
  return out;
}

/** An obround slot (centre, length end to end, width, angle of its long axis in degrees) as flat edges. */
export function slotEdges(cx: number, cy: number, length: number, width: number, angleDeg = 0): FlatEdge[] {
  const r = width / 2;
  const half = Math.max(0, length / 2 - r);
  const a = rad(angleDeg);
  const ax = { x: Math.cos(a), y: Math.sin(a) }, nx = { x: -Math.sin(a), y: Math.cos(a) };
  const p = (u: number, v: number) => ({ x: cx + ax.x * u + nx.x * v, y: cy + ax.y * u + nx.y * v });
  const A = p(-half, -r), B = p(half, -r), C = p(half, r), D = p(-half, r);
  const e1 = p(half, 0), e2 = p(-half, 0);
  return [
    { kind: "line", x1: A.x, y1: A.y, x2: B.x, y2: B.y },
    { kind: "arc", cx: e1.x, cy: e1.y, r, a1: deg(a) - 90, a2: deg(a) + 90 },
    { kind: "line", x1: C.x, y1: C.y, x2: D.x, y2: D.y },
    { kind: "arc", cx: e2.x, cy: e2.y, r, a1: deg(a) + 90, a2: deg(a) + 270 },
  ];
}

// ── DXF ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Flat patterns as an ASCII DXF (AutoCAD R12, which every laser, punch and CAD program reads), in
 * millimetres. Layers: OUTLINE (the blank), CUT (holes and cut-outs), BEND_UP / BEND_DOWN (bend
 * centre lines, red / blue, dashed), CENTER (magenta: the axis lines of holes and cut-outs, dash-dot),
 * DIMENSIONS (yellow) and NOTES (green: the bend notes "↑ ∠90° R2" and the title block). Dimensions and notes are drawn as lines (flatDimensions.ts) and the dashes
 * of a bend line are LINE pieces: the CAD program the owner opens DXFs in skips TEXT and DIMENSION
 * entities and ignores line types, and it shows these as they are. A laser shop switches the
 * DIMENSIONS and NOTES layers off. Several patterns are laid side by side, each clear of the last
 * one's dimensions.
 */
export function flatPatternsToDxf(patterns: FlatPattern[]): string {
  const out: string[] = [];
  const g = (code: number, value: string | number) => {
    out.push(String(code));
    out.push(typeof value === "number" ? fmt(value) : value);
  };
  const fmt = (v: number) => (Math.abs(v) < 5e-7 ? "0" : String(Math.round(v * 1e6) / 1e6));

  g(0, "SECTION"); g(2, "HEADER");
  g(9, "$ACADVER"); g(1, "AC1009");
  g(9, "$MEASUREMENT"); g(70, 1);
  g(0, "ENDSEC");

  g(0, "SECTION"); g(2, "TABLES");
  g(0, "TABLE"); g(2, "LTYPE"); g(70, 1);
  g(0, "LTYPE"); g(2, "CONTINUOUS"); g(70, 0); g(3, "Solid line"); g(72, 65); g(73, 0); g(40, 0);
  g(0, "ENDTAB");
  // The blank, its cuts, its bend lines (dashed as drawn pieces), and its dimensions and notes as lines (the
  // owner, 2026-10-22: asked back "like you done before", with symbols for up and down, and dashed bend lines).
  const layers: Array<[string, number, string]> = [
    ["OUTLINE", 7, "CONTINUOUS"], ["CUT", 7, "CONTINUOUS"], ["BEND_UP", 1, "CONTINUOUS"], ["BEND_DOWN", 5, "CONTINUOUS"],
    ["CENTER", 6, "CONTINUOUS"], ["DIMENSIONS", 2, "CONTINUOUS"], ["NOTES", 3, "CONTINUOUS"],
  ];
  g(0, "TABLE"); g(2, "LAYER"); g(70, layers.length);
  for (const [name, colour, ltype] of layers) { g(0, "LAYER"); g(2, name); g(70, 0); g(62, colour); g(6, ltype); }
  g(0, "ENDTAB");
  g(0, "ENDSEC");

  g(0, "SECTION"); g(2, "ENTITIES");
  const edge = (e: FlatEdge, layer: string, dx: number, dy: number) => {
    if (e.kind === "line") {
      g(0, "LINE"); g(8, layer); g(10, e.x1 + dx); g(20, e.y1 + dy); g(30, 0); g(11, e.x2 + dx); g(21, e.y2 + dy); g(31, 0);
    } else {
      g(0, "ARC"); g(8, layer); g(10, e.cx + dx); g(20, e.cy + dy); g(30, 0); g(40, e.r); g(50, norm360(e.a1)); g(51, norm360(e.a2));
    }
  };
  const polyline = (pl: Polyline, layer: string, dx: number, dy: number) => {
    g(0, "POLYLINE"); g(8, layer); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, pl.closed ? 1 : 0);
    for (const [x, y] of pl.points) { g(0, "VERTEX"); g(8, layer); g(10, x + dx); g(20, y + dy); g(30, 0); }
    g(0, "SEQEND"); g(8, layer);
  };
  // the first blank with its lower-left corner at the origin (as laser software expects; its dimensions reach
  // below and left of it), each next one clear of the last one's dimensions
  let rightEdge: number | null = null;
  for (const p of patterns) {
    const box = boundsOf(p);
    const { dims, notes, reach, axes } = flatDimensions(p, box);
    const dx: number = rightEdge === null ? -box.x0 : rightEdge + Math.max(20, (box.x1 - box.x0) * 0.15) - reach.x0;
    const dy = -box.y0;
    for (const e of p.outline) edge(e, "OUTLINE", dx, dy);
    for (const c of p.circles) { g(0, "CIRCLE"); g(8, "CUT"); g(10, c.x + dx); g(20, c.y + dy); g(30, 0); g(40, c.r); }
    for (const loop of p.cutouts) for (const e of loop) edge(e, "CUT", dx, dy);
    const size = Math.max(box.x1 - box.x0, box.y1 - box.y0);
    for (const b of p.bends) {
      for (const [x1, y1, x2, y2] of dashesOf(b, size)) {
        edge({ kind: "line", x1, y1, x2, y2 }, b.direction === "up" ? "BEND_UP" : "BEND_DOWN", dx, dy);
      }
    }
    for (const pl of axes) {
      const [[x1, y1], [x2, y2]] = pl.points as [[number, number], [number, number]];
      edge({ kind: "line", x1, y1, x2, y2 }, "CENTER", dx, dy);
    }
    for (const pl of dims) polyline(pl, "DIMENSIONS", dx, dy);
    for (const pl of notes) polyline(pl, "NOTES", dx, dy);
    rightEdge = reach.x1 + dx;
  }
  g(0, "ENDSEC");
  g(0, "EOF");
  return out.join("\n") + "\n";
}

const norm360 = (a: number) => ((a % 360) + 360) % 360;

/**
 * A bend line as its dashes, each a separate line: dash and gap scaled to the blank (a dash is 1/40 of its
 * larger side, 1.5 to 5 mm; the gap half that), stretched a little so that the line starts and ends with a dash.
 */
export function dashesOf(b: { x1: number; y1: number; x2: number; y2: number }, size: number): Array<[number, number, number, number]> {
  const L = Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
  const dash = Math.max(1.5, Math.min(5, size / 40)), gap = dash / 2;
  if (L <= 2 * dash + gap) return [[b.x1, b.y1, b.x2, b.y2]];
  const n = Math.max(2, Math.round((L + gap) / (dash + gap)));
  const k = L / (n * dash + (n - 1) * gap);
  const ux = (b.x2 - b.x1) / L, uy = (b.y2 - b.y1) / L;
  const out: Array<[number, number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t0 = i * (dash + gap) * k, t1 = t0 + dash * k;
    out.push([b.x1 + ux * t0, b.y1 + uy * t0, b.x1 + ux * Math.min(t1, L), b.y1 + uy * Math.min(t1, L)]);
  }
  return out;
}

/** Bounding box of a pattern's outline. */
export function boundsOf(p: FlatPattern): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const take = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const e of p.outline) {
    if (e.kind === "line") { take(e.x1, e.y1); take(e.x2, e.y2); }
    else { take(e.cx - e.r, e.cy - e.r); take(e.cx + e.r, e.cy + e.r); }
  }
  if (!Number.isFinite(x0)) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return { x0, y0, x1, y1 };
}
