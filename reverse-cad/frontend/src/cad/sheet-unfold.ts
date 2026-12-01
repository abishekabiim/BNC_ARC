/**
 * Sheet metal, read from the solid itself: which CLASS of part it is, and — for a part that can be
 * unfolded — its flat pattern, unrolled from the faces as they are.
 *
 *   bent     constant thickness, flat walls joined by cylindrical bends: NORMAL sheet metal. Unfolds.
 *   flat     constant thickness and no bend at all (a laser-cut blank). Its flat pattern is itself.
 *   formed   constant thickness with doubly curved faces (an emboss, a louver, a drawn or stamped
 *            shape): SHEET METAL FORMING. The metal is stretched, so there is no flat pattern.
 *   none     not sheet metal (its thickness varies: a machined or moulded part).
 *
 * Why from the solid and not from the script: a script makes sheet parts and then joins, mirrors and
 * cuts them (ears welded to a band, slots cut through a bend). The part that is made is the solid on
 * screen; its flat pattern has to have every one of those cuts in it, and only the solid has them.
 *
 * How (the way a sheet-metal CAD program unfolds an imported part):
 *   1. thickness T: the distance most of the area's parallel face pairs are apart;
 *   2. sheet faces: planes with a parallel partner T away, cylinders with a coaxial partner T larger or
 *      smaller (a bend's inside and outside) — everything else is a cut edge, a hole wall or a form;
 *   3. the sides: the sheet faces joined by tangent edges fall into two groups, one per side;
 *   4. unroll one side from its largest flat face across each bend: a flat wall moves rigidly, a bend
 *      unrolls to the length of its NEUTRAL line, angle × (R + K·T), R its inside radius;
 *   5. the outline is every edge of that side that does not lead to another face of it — the blank's
 *      boundary, and every hole, slot and cut-out, wherever it was cut.
 * Tested against the bend-table pattern of the same parts (sheet-unfold.kernel.test.ts).
 */
import type { TopologyMap, FaceRecord, EdgeRecord, Vec3 } from "./topology/types";
import type { FlatEdge, FlatPattern } from "./sheetmetal";
import type { CadNode, SheetInfo, SketchSegment } from "./dsl";

export type SheetClass = "bent" | "flat" | "formed" | "none";

export interface SheetReading {
  class: SheetClass;
  /** In words, for the user: what it is and why (or why it cannot unfold). */
  reason: string;
  thickness: number | null;
  kFactor: number;
  /** The flat pattern, for "bent" and "flat". */
  flat: FlatPattern | null;
  /** The flat blank as closed loops (outer first) and round holes, to build a solid from. */
  loops: Array<Array<[number, number]>>;
  /** The same loops as the lines, arcs and curves they are made of — the blank is built from these, so a
   *  rounded corner is one smooth face and not a fan of flat ones. */
  loopSegments: SketchSegment[][];
  holes: Array<{ x: number; y: number; r: number }>;
  /** What could not be unrolled (faces left over), when something was. */
  warning: string | null;
  /** The face the part was unfolded from (a face ordinal of the folded solid): it stays where it is. */
  fixedFace: number | null;
  /** Why the face asked for could not be the fixed one (then the largest wall was used). */
  fixedFaceRefused: string | null;
  /** Where the flat blank sits so that the fixed face stays in place: the flat's (x, y, z) goes to
   *  origin + x·X + y·Y + (z − T)·Z — its top face (z = T) is the fixed face's side. */
  placement: { origin: Vec3; x: Vec3; y: Vec3; z: Vec3 } | null;
}

type V2 = [number, number];
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const mul = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const len = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
const unit = (a: Vec3): Vec3 => { const l = len(a) || 1; return mul(a, 1 / l); };
const perp = (v: Vec3, n: Vec3): Vec3 => sub(v, mul(n, dot(v, n)));

/** How a face's points land in the flat. */
type FaceMap =
  | { kind: "plane"; p0: Vec3; u3: Vec3; v3: Vec3; f0: V2; U: V2; V: V2 }
  | { kind: "cyl"; e0: Vec3; o: Vec3; a3: Vec3; r0: Vec3; s: number; rN: number; f0: V2; U: V2; V: V2 };

function mapPoint(m: FaceMap, p: Vec3): V2 {
  if (m.kind === "plane") {
    const d = sub(p, m.p0);
    const a = dot(d, m.u3), b = dot(d, m.v3);
    return [m.f0[0] + m.U[0] * a + m.V[0] * b, m.f0[1] + m.U[1] * a + m.V[1] * b];
  }
  const a = dot(sub(p, m.e0), m.a3);
  const phi = angleOf(m, p);
  return [m.f0[0] + m.U[0] * a + m.V[0] * phi * m.rN, m.f0[1] + m.U[1] * a + m.V[1] * phi * m.rN];
}

/** Angle of a point round a bend's axis, from where the bend was entered, in the direction it runs. */
function angleOf(m: Extract<FaceMap, { kind: "cyl" }>, p: Vec3): number {
  const rq = unit(perp(sub(p, m.o), m.a3));
  const sin = m.s * dot(cross(m.r0, rq), m.a3), cos = dot(m.r0, rq);
  let phi = Math.atan2(sin, cos);
  if (phi < -1e-6) phi += 2 * Math.PI;
  return Math.max(0, phi);
}

const norm2 = (v: V2): V2 => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const diff2 = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]];

const isCurvedForm = (f: FaceRecord) => f.surfaceType === "sphere" || f.surfaceType === "torus" || f.surfaceType === "bspline"
  || f.surfaceType === "cone" || f.surfaceType === "other";

const span = (f: FaceRecord) => Math.max(f.bbox.xMax - f.bbox.xMin, f.bbox.yMax - f.bbox.yMin, f.bbox.zMax - f.bbox.zMin);

export interface SheetHints {
  /** The script's own sheet thickness / K-factor, when it made sheet parts. */
  thickness?: number;
  kFactor?: number;
  /** The script says a part is formed (an emboss, formedSheet()…): then it is, whatever the faces say. */
  formedReason?: string | null;
  /** The face to unfold from (an ordinal of the folded solid's faces), as picked by the user: a flat wall of
   *  the sheet. It stays fixed, and the flat is read from its side. Without it, the largest wall. */
  baseFace?: number | null;
}

const NOTHING_FLAT = { flat: null, loops: [], loopSegments: [], holes: [], warning: null, fixedFace: null, fixedFaceRefused: null, placement: null };
const NONE = (reason: string, thickness: number | null = null, kFactor = 0.44): SheetReading =>
  ({ class: "none", reason, thickness, kFactor, ...NOTHING_FLAT });

/** Read a solid's topology: its sheet-metal class, and its flat pattern when it unfolds. */
export function readSheetMetal(topo: TopologyMap | null, hints: SheetHints = {}, name = "Sheet part"): SheetReading {
  const K = hints.kFactor ?? 0.44;
  if (!topo || topo.faces.length === 0) return NONE("no solid to read", null, K);
  if (topo.faces.length > 4000) return NONE("too many faces to read as sheet metal", null, K);
  const faces = topo.faces;
  const total = faces.reduce((s, f) => s + Math.max(0, f.area), 0) || 1;
  const size = Math.max(...faces.map((f) => Math.max(f.bbox.xMax, f.bbox.yMax, f.bbox.zMax))) -
    Math.min(...faces.map((f) => Math.min(f.bbox.xMin, f.bbox.yMin, f.bbox.zMin)));

  // ── 1. thickness: what most of the area's parallel planar faces are apart ─────────────────────────
  const planes = faces.filter((f) => f.surfaceType === "plane" && f.surfaceParams?.type === "plane");
  const votes = new Map<number, number>();
  const pairOf = new Map<number, number[]>();               // plane ordinal → partner ordinals at T (filled below)
  const distances: Array<{ i: number; j: number; d: number; w: number }> = [];
  for (let a = 0; a < planes.length; a++) {
    const fa = planes[a]!, pa = fa.surfaceParams as { normal: Vec3; d: number };
    for (let b = a + 1; b < planes.length; b++) {
      const fb = planes[b]!, pb = fb.surfaceParams as { normal: Vec3; d: number };
      const c = dot(pa.normal, pb.normal);
      if (Math.abs(c) < 0.99995) continue;
      const d = Math.abs(dot(pa.normal, sub(fb.centroid, fa.centroid)));
      if (d < 1e-4 || d > 0.25 * size) continue;
      // facing each other: the one's centroid, moved across, lands within the other's box
      const across = add(fb.centroid, mul(pa.normal, -dot(pa.normal, sub(fb.centroid, fa.centroid))));
      const pad = 1e-3 * size + d;
      if (across.x < fa.bbox.xMin - pad || across.x > fa.bbox.xMax + pad || across.y < fa.bbox.yMin - pad || across.y > fa.bbox.yMax + pad
        || across.z < fa.bbox.zMin - pad || across.z > fa.bbox.zMax + pad) continue;
      const w = Math.min(fa.area, fb.area);
      distances.push({ i: fa.ordinal, j: fb.ordinal, d, w });
      const key = Math.round(d * 100) / 100;
      votes.set(key, (votes.get(key) ?? 0) + w);
    }
  }
  let T = hints.thickness ?? null;
  if (T === null) {
    let best = 0;
    for (const [d, w] of votes) if (w > best) { best = w; T = d; }
  }
  if (T === null || !(T > 0)) return NONE("no two faces of it are parallel and close: it is not sheet metal", null, K);
  const tol = Math.max(0.01, T * 0.02);
  for (const { i, j, d } of distances) {
    if (Math.abs(d - T) > tol) continue;
    pairOf.set(i, [...(pairOf.get(i) ?? []), j]);
    pairOf.set(j, [...(pairOf.get(j) ?? []), i]);
  }

  // ── 2. sheet faces: paired planes, and cylinders with a coaxial partner T apart (a bend's two sides) ─
  const cyls = faces.filter((f) => f.surfaceType === "cylinder" && f.surfaceParams?.type === "cylinder");
  const partnerR = new Map<number, number>();
  for (let a = 0; a < cyls.length; a++) {
    const ca = cyls[a]!.surfaceParams as { axis: Vec3; radius: number; axisOrigin: Vec3 };
    for (let b = a + 1; b < cyls.length; b++) {
      const cb = cyls[b]!.surfaceParams as { axis: Vec3; radius: number; axisOrigin: Vec3 };
      if (Math.abs(Math.abs(dot(ca.axis, cb.axis)) - 1) > 1e-6) continue;
      if (len(perp(sub(cb.axisOrigin, ca.axisOrigin), ca.axis)) > tol) continue;
      if (Math.abs(Math.abs(ca.radius - cb.radius) - T) > tol) continue;
      partnerR.set(cyls[a]!.ordinal, cb.radius);
      partnerR.set(cyls[b]!.ordinal, ca.radius);
    }
  }
  const sheet = new Set<number>([...pairOf.keys(), ...partnerR.keys()]);
  const sheetArea = faces.filter((f) => sheet.has(f.ordinal)).reduce((s, f) => s + f.area, 0);

  // ── a form: doubly curved faces of real size, on a part of one thickness ──────────────────────────
  const forms = faces.filter((f) => isCurvedForm(f) && f.area > 0.005 * total && span(f) > 2 * T);
  const formArea = forms.reduce((s, f) => s + f.area, 0);
  if (hints.formedReason || (forms.length && (sheetArea + formArea) / total > 0.6)) {
    return {
      class: "formed", thickness: T, kFactor: K, ...NOTHING_FLAT,
      reason: hints.formedReason
        ? `formed sheet metal: ${hints.formedReason}`
        : `formed sheet metal: ${forms.length} of its faces are curved two ways (an emboss, a louver, a drawn or stamped shape) — the metal is stretched, so it has no flat pattern`,
    };
  }
  if (sheetArea / total < 0.7) {
    return NONE(`its thickness is not constant (only ${Math.round((100 * sheetArea) / total)} % of its surface is ${round(T)} mm sheet): it is not sheet metal`, T, K);
  }

  // ── 3. the two sides: sheet faces joined by tangent edges ─────────────────────────────────────────
  const edgesOf = new Map<number, EdgeRecord[]>();
  for (const e of topo.edges) for (const fo of e.faceOrdinals) edgesOf.set(fo, [...(edgesOf.get(fo) ?? []), e]);
  const smooth = (e: EdgeRecord) => e.faceOrdinals.length === 2 && !e.isSeam && (e.convexity === "smooth" || e.dihedralAngle < (Math.PI / 180) * 1);
  const comp = new Map<number, number>();
  const comps: number[][] = [];
  for (const f of sheet) {
    if (comp.has(f)) continue;
    const id = comps.length, list: number[] = [];
    const stack = [f];
    comp.set(f, id);
    while (stack.length) {
      const g = stack.pop()!;
      list.push(g);
      for (const e of edgesOf.get(g) ?? []) {
        if (!smooth(e)) continue;
        const h = e.faceOrdinals[0] === g ? e.faceOrdinals[1]! : e.faceOrdinals[0]!;
        if (sheet.has(h) && !comp.has(h)) { comp.set(h, id); stack.push(h); }
      }
    }
    comps.push(list);
  }
  const areaOf = (list: number[]) => list.reduce((s, o) => s + faces[o]!.area, 0);
  comps.sort((a, b) => areaOf(b) - areaOf(a));
  // Of the two sides, read the one most bends turn towards (its bends are "up"), as a flat is read in the shop.
  const insideBends = (list: number[]) => list.filter((o) => faces[o]!.surfaceType === "cylinder"
    && (partnerR.get(o) ?? 0) > (faces[o]!.surfaceParams as { radius: number }).radius).length;
  // The face the user picked to unfold from fixes both: its side is read, and it stays where it is.
  const asked = hints.baseFace ?? null;
  let fixedFaceRefused: string | null = null;
  if (asked !== null) {
    const f = faces[asked];
    if (!f) fixedFaceRefused = "that face is not on this part";
    else if (!sheet.has(asked)) fixedFaceRefused = "that face is a cut edge of the sheet (its thickness), not a wall — pick a flat face of the sheet";
    else if (f.surfaceType !== "plane") fixedFaceRefused = "that face is a bend — pick a flat face of the sheet";
  }
  const pickedSide = asked !== null && !fixedFaceRefused ? comps.find((c) => c.includes(asked)) : undefined;
  const side = pickedSide
    ?? (comps[1] && areaOf(comps[1]) > 0.8 * areaOf(comps[0]!) && insideBends(comps[1]) > insideBends(comps[0]!) ? comps[1] : comps[0]!);
  const inSide = new Set(side);

  // ── 4. unroll that side from the fixed face: the picked one, else its largest flat face ───────────
  const sidePlanes = side.filter((o) => faces[o]!.surfaceType === "plane").sort((a, b) => faces[b]!.area - faces[a]!.area);
  if (!sidePlanes.length) return NONE("no flat wall to unfold from", T, K);
  const base = faces[pickedSide ? asked! : sidePlanes[0]!]!;
  const bp = base.surfaceParams as { normal: Vec3; d: number };
  // the base's normal pointing out of the metal: away from its partner face
  const partner = faces[(pairOf.get(base.ordinal) ?? [])[0] ?? -1];
  let nOut = unit(bp.normal);
  if (partner && dot(nOut, sub(base.centroid, partner.centroid)) < 0) nOut = mul(nOut, -1);
  // x along the base's longest straight edge, so the pattern lies square
  let u3: Vec3 | null = null, longest = 0;
  for (const e of edgesOf.get(base.ordinal) ?? []) {
    if (e.curveType !== "line" || e.polyline.length < 2) continue;
    const d = sub(e.polyline[e.polyline.length - 1]!, e.polyline[0]!);
    if (len(d) > longest) { longest = len(d); u3 = unit(perp(d, nOut)); }
  }
  if (!u3) u3 = unit(perp(Math.abs(nOut.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 }, nOut));
  const maps = new Map<number, FaceMap>();
  maps.set(base.ordinal, { kind: "plane", p0: base.centroid, u3, v3: cross(nOut, u3), f0: [0, 0], U: [1, 0], V: [0, 1] });
  const queue = [base.ordinal];
  while (queue.length) {
    const f = queue.shift()!;
    const mf = maps.get(f)!;
    const F = faces[f]!;
    for (const e of edgesOf.get(f) ?? []) {
      if (!smooth(e)) continue;
      const g = e.faceOrdinals[0] === f ? e.faceOrdinals[1]! : e.faceOrdinals[0]!;
      if (!inSide.has(g) || maps.has(g)) continue;
      const G = faces[g]!;
      const e0 = e.polyline[0]!;
      if (G.surfaceType === "plane") {
        if (mf.kind === "plane") { maps.set(g, mf); queue.push(g); continue; }      // the same wall, split in two
        const gn = unit((G.surfaceParams as { normal: Vec3 }).normal);
        const into = unit(perp(perp(sub(G.centroid, e0), mf.a3), gn));
        maps.set(g, { kind: "plane", p0: e0, u3: mf.a3, v3: into, f0: mapPoint(mf, e0), U: mf.U, V: mf.V });
        queue.push(g);
        continue;
      }
      if (G.surfaceType !== "cylinder") continue;
      const cp = G.surfaceParams as { axis: Vec3; radius: number; axisOrigin: Vec3 };
      const a3 = unit(cp.axis);
      if (mf.kind === "cyl" && Math.abs(Math.abs(dot(mf.a3, a3)) - 1) < 1e-6 && len(perp(sub(cp.axisOrigin, mf.o), mf.a3)) < tol
        && Math.abs((partnerR.get(g) ?? 0) - (partnerR.get(f) ?? -1)) < tol) {
        // the same bend, split in two (a loop made of quarter turns): it goes on unrolling round the same axis
        maps.set(g, mf); queue.push(g);
        continue;
      }
      // a bend starts here — from a flat wall, or straight out of another bend (an S, or a reverse bend
      // running into a loop): the tangent line they share is where it starts
      const inside = partnerR.get(g)! > cp.radius ? cp.radius : cp.radius - T;
      const rN = inside + K * T;
      const fe0 = mapPoint(mf, e0);
      let U: V2, V: V2;
      if (mf.kind === "cyl") {
        U = dot(a3, mf.a3) > 0 ? mf.U : [-mf.U[0], -mf.U[1]];
        V = mf.V;
      } else {
        U = norm2(diff2(mapPoint(mf, add(e0, a3)), fe0));
        const plane = F.surfaceParams as { normal: Vec3 };
        const away = unit(perp(perp(sub(G.centroid, e0), a3), unit(plane.normal)));
        V = norm2(diff2(mapPoint(mf, add(e0, away)), fe0));
      }
      const r0 = unit(perp(sub(e0, cp.axisOrigin), a3));
      const probe = unit(perp(sub(G.centroid, cp.axisOrigin), a3));
      const s = dot(cross(r0, probe), a3) >= 0 ? 1 : -1;
      maps.set(g, { kind: "cyl", e0, o: cp.axisOrigin, a3, r0, s, rN, f0: fe0, U, V });
      queue.push(g);
    }
  }
  const unmapped = side.filter((o) => !maps.has(o));

  // ── 5. the outline: every edge of the side that leads off it ───────────────────────────────────────
  // Each edge becomes ONE piece — a line, an arc, or (a curve that is neither) the points it runs through —
  // never a fan of the tessellation's short chords: those made a rounded corner of the blank a row of
  // flat faces with a line between each, and the DXF hundreds of little lines.
  const fitTol = Math.max(1e-6, 2e-5 * size);
  // A curve that is neither (a slot cut through a bend after bending) is drawn as arcs within this — far
  // below what a laser or punch holds — so the blank and its DXF are lines and arcs only.
  const cutTol = Math.min(0.05, Math.max(fitTol, 5e-4 * size));
  const edges: Seg[] = [];
  const holes: Array<{ x: number; y: number; r: number }> = [];
  for (const o of side) {
    const m = maps.get(o);
    if (!m) continue;
    for (const e of edgesOf.get(o) ?? []) {
      if (e.isSeam || e.isDegenerate) continue;
      const other = e.faceOrdinals.find((x) => x !== o);
      if (other !== undefined && inSide.has(other) && maps.has(other)) continue;
      const pts = e.polyline.map((p) => mapPoint(m, p));
      if (pts.length < 2) continue;
      if (e.curveType === "circle" && e.isClosed && m.kind === "plane" && e.radius) {
        const c = pts.slice(0, -1).reduce((s, p) => [s[0] + p[0], s[1] + p[1]] as V2, [0, 0] as V2);
        holes.push({ x: c[0] / (pts.length - 1), y: c[1] / (pts.length - 1), r: e.radius });
        continue;
      }
      if (e.curveType === "line" || pts.length === 2) { edges.push(line(pts[0]!, pts[pts.length - 1]!)); continue; }
      const fitted = fitCurve(pts, fitTol);
      edges.push(...(fitted.kind === "poly" ? arcSpline(pts, cutTol) : [fitted]));
    }
  }

  // bend lines: one per BEND, at its neutral middle, across its length. A bend is every face unrolled round
  // the same axis in one go (they share one map): a loop of two quarter turns, or a hinge curl made of three
  // 100° arcs about one centre, is ONE bend - its whole angle (300°), one line at the middle of its whole
  // allowance - as a drawing calls it out (the owner, 2026-10-22: three "∠100°" lines on the hinge's knuckle
  // were wrong; the drawing has one "∠300°").
  const bendFaces = side.filter((o) => faces[o]!.surfaceType === "cylinder" && maps.get(o)?.kind === "cyl");
  const byBend = new Map<FaceMap, number[]>();
  for (const o of bendFaces) { const m = maps.get(o)!; byBend.set(m, [...(byBend.get(m) ?? []), o]); }
  const bends: FlatPattern["bends"] = [];
  const bendAxis: Array<{ a3: Vec3; o: Vec3 }> = [];               // (each bend's axis, for joinCurls)
  for (const [mapOf, group] of byBend) {
    const m = mapOf as Extract<FaceMap, { kind: "cyl" }>;
    let aMin = Infinity, aMax = -Infinity, pMin = Infinity, pMax = -Infinity;
    for (const o of group) for (const e of edgesOf.get(o) ?? []) for (const p of e.polyline) {
      const a = dot(sub(p, m.e0), m.a3), phi = angleOf(m, p);
      aMin = Math.min(aMin, a); aMax = Math.max(aMax, a); pMin = Math.min(pMin, phi); pMax = Math.max(pMax, phi);
    }
    if (!Number.isFinite(aMin) || pMax - pMin < 1e-4) continue;
    const mid = (pMin + pMax) / 2;
    const at = (a: number): V2 => [m.f0[0] + m.U[0] * a + m.V[0] * mid * m.rN, m.f0[1] + m.U[1] * a + m.V[1] * mid * m.rN];
    const o = group[0]!;
    const cp = faces[o]!.surfaceParams as { radius: number };
    const inner = partnerR.get(o)! > cp.radius;
    const [p1, p2] = [at(aMin), at(aMax)];
    bends.push({ x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], angle: ((pMax - pMin) * 180) / Math.PI,
      direction: inner ? "up" : "down", radius: inner ? cp.radius : cp.radius - T, ba: (pMax - pMin) * m.rN });
    bendAxis.push({ a3: m.a3, o: m.o });
  }
  joinCurls(bends, bendAxis, tol, T);

  // lay the pattern square: bend lines along y, the blank from the origin
  const turn = bends.length ? Math.atan2(bends[0]!.x2 - bends[0]!.x1, bends[0]!.y2 - bends[0]!.y1) : 0;
  const rot = (p: V2): V2 => [p[0] * Math.cos(turn) - p[1] * Math.sin(turn), p[0] * Math.sin(turn) + p[1] * Math.cos(turn)];
  let flatHoles = holes.map((h) => { const c = rot([h.x, h.y]); return { x: c[0], y: c[1], r: h.r }; });
  let flatBends = bends.map((b) => { const a = rot([b.x1, b.y1]), c = rot([b.x2, b.y2]); return { ...b, x1: a[0], y1: a[1], x2: c[0], y2: c[1] }; });
  // (end points of neighbouring edges land on the same point to ~1e-9; points along one unrolled curve are
  // a tenth of a millimetre apart — the tolerance has to sit far below that)
  const loops = chainLoops(edges.map((e) => moveSeg(e, rot, (turn * 180) / Math.PI)), 1e-5 * Math.max(1, size), fitTol);
  if (!loops.length) return NONE("its outline could not be closed when unfolded", T, K);
  const area = (l: V2[]) => Math.abs(l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  loops.sort((a, b) => area(b.points) - area(a.points));
  const box = boundsOfSegs(loops[0]!.segs);
  const [x0, y0, x1, y1] = [box.x0, box.y0, box.x1, box.y1];
  const shift = (p: V2): V2 => [p[0] - x0, p[1] - y0];
  const shifted = loops.map((l) => l.segs.map((s) => moveSeg(s, shift, 0)));
  flatHoles = flatHoles.map((h) => ({ ...h, x: h.x - x0, y: h.y - y0 }));
  flatBends = flatBends.map((b) => ({ ...b, x1: b.x1 - x0, y1: b.y1 - y0, x2: b.x2 - x0, y2: b.y2 - y0 }));

  const flat: FlatPattern = {
    name, thickness: T, radius: flatBends[0]?.radius ?? 0, kFactor: K,
    length: x1 - x0, width: y1 - y0,
    outline: shifted[0]!.flatMap(asFlatEdges),
    circles: flatHoles,
    cutouts: shifted.slice(1).map((l) => l.flatMap(asFlatEdges)),
    bends: flatBends,
  };
  // Where the blank sits so the fixed face stays put: a flat point q is the base map's point rot⁻¹(q + (x0, y0)).
  const c = Math.cos(turn), s = Math.sin(turn);
  const bm = maps.get(base.ordinal) as Extract<FaceMap, { kind: "plane" }>;
  const X3 = sub(mul(bm.u3, c), mul(bm.v3, s)), Y3 = add(mul(bm.u3, s), mul(bm.v3, c));
  const placement = { origin: add(add(bm.p0, mul(X3, x0)), mul(Y3, y0)), x: X3, y: Y3, z: nOut };
  const cls: SheetClass = flatBends.length ? "bent" : "flat";
  return {
    class: cls, thickness: T, kFactor: K, flat,
    loops: loops.map((l) => l.points.map(shift)), loopSegments: shifted.map((l) => l.map(asSketchSegment)), holes: flatHoles,
    reason: cls === "bent"
      ? `bent sheet metal, ${round(T)} mm, ${flatBends.length} bend${flatBends.length === 1 ? "" : "s"}: it unfolds to ${round(flat.length)} x ${round(flat.width)} mm (K ${round(K)})`
      : `flat sheet, ${round(T)} mm, no bends: it is its own flat pattern (${round(flat.length)} x ${round(flat.width)} mm)`,
    warning: unmapped.length ? `${unmapped.length} face${unmapped.length === 1 ? "" : "s"} of its side could not be unrolled` : null,
    fixedFace: base.ordinal, fixedFaceRefused, placement,
  };
}

const round = (v: number) => String(Math.round(v * 100) / 100);
const line = (a: V2, b: V2): FlatEdge => ({ kind: "line", x1: a[0], y1: a[1], x2: b[0], y2: b[1] });

/**
 * Bends that are one bend: turned the same way about one axis (within tol), with one radius, lying edge to
 * edge in the flat. A hinge's 300° curl drawn as three 100° corners about one centre comes out of the solid as
 * three cylinder faces with slivers of flat between them (0.02 mm wide where the script's corner points were
 * rounded), so it unrolls as three bends side by side; a drawing calls it ONE bend, "∠300°" (the owner,
 * 2026-10-22, on the steel hinge). Joined: the angles and allowances add up, the line goes to the middle of
 * the whole allowance and runs as far as either did. In place; `axes` runs alongside `bends`.
 */
export function joinCurls(bends: FlatPattern["bends"], axes: Array<{ a3: Vec3; o: Vec3 }>, tol: number, T: number): void {
  const sliver = Math.max(0.1, 0.05 * T);
  for (let joined = true; joined;) {
    joined = false;
    search: for (let i = 0; i < bends.length; i++) {
      for (let j = i + 1; j < bends.length; j++) {
        const A = bends[i]!, B = bends[j]!, ax = axes[i]!, bx = axes[j]!;
        if (A.direction !== B.direction || Math.abs(A.radius - B.radius) > tol) continue;
        if (Math.abs(Math.abs(dot(ax.a3, bx.a3)) - 1) > 1e-6 || len(perp(sub(bx.o, ax.o), ax.a3)) > tol) continue;
        const da = norm2([A.x2 - A.x1, A.y2 - A.y1]), db = norm2([B.x2 - B.x1, B.y2 - B.y1]);
        if (Math.abs(da[0] * db[1] - da[1] * db[0]) > 1e-3) continue;                // not parallel in the flat
        const n: V2 = [-da[1], da[0]];
        const sA = A.x1 * n[0] + A.y1 * n[1], sB = B.x1 * n[0] + B.y1 * n[1];
        if (Math.abs(Math.abs(sB - sA) - (A.ba + B.ba) / 2) > sliver) continue;      // not edge to edge
        const along = (b: typeof A): [number, number] => {
          const t1 = b.x1 * da[0] + b.y1 * da[1], t2 = b.x2 * da[0] + b.y2 * da[1];
          return [Math.min(t1, t2), Math.max(t1, t2)];
        };
        const [a0, a1] = along(A), [b0, b1] = along(B);
        if (Math.min(a1, b1) - Math.max(a0, b0) < 0.5 * Math.min(a1 - a0, b1 - b0)) continue;   // not one strip
        const lo = Math.min(sA - A.ba / 2, sB - B.ba / 2), hi = Math.max(sA + A.ba / 2, sB + B.ba / 2), s = (lo + hi) / 2;
        const t0 = Math.min(a0, b0), t1 = Math.max(a1, b1);
        const at = (t: number): V2 => [da[0] * t + n[0] * s, da[1] * t + n[1] * s];
        const [p, q] = [at(t0), at(t1)];
        bends[i] = { ...A, x1: p[0], y1: p[1], x2: q[0], y2: q[1], angle: A.angle + B.angle, ba: A.ba + B.ba };
        bends.splice(j, 1); axes.splice(j, 1);
        joined = true;
        break search;
      }
    }
  }
}

/** The circle arc through three points, as the minor counter-clockwise arc from one end to the other. */
function arcThrough(a: V2, m: V2, b: V2): FlatEdge | null {
  const d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1]));
  if (Math.abs(d) < 1e-12) return null;
  const sq = (p: V2) => p[0] * p[0] + p[1] * p[1];
  const cx = (sq(a) * (m[1] - b[1]) + sq(m) * (b[1] - a[1]) + sq(b) * (a[1] - m[1])) / d;
  const cy = (sq(a) * (b[0] - m[0]) + sq(m) * (a[0] - b[0]) + sq(b) * (m[0] - a[0])) / d;
  const r = Math.hypot(a[0] - cx, a[1] - cy);
  const ang = (p: V2) => (Math.atan2(p[1] - cy, p[0] - cx) * 180) / Math.PI;
  const [aa, am, ab] = [ang(a), ang(m), ang(b)];
  const ccw = (x: number, y: number) => ((y - x) % 360 + 360) % 360;
  // going counter-clockwise from a, is m reached before b? then a → b is the arc; else b → a
  return ccw(aa, am) <= ccw(aa, ab)
    ? { kind: "arc", cx, cy, r, a1: aa, a2: aa + ccw(aa, ab) }
    : { kind: "arc", cx, cy, r, a1: ab, a2: ab + ccw(ab, aa) };
}

/** A piece of the flat outline: a line, an arc, or a curve that is neither (the points it runs through). */
type Seg = FlatEdge | { kind: "poly"; pts: V2[] };

/** One edge's unrolled points as ONE piece: a line when they run straight, an arc when they lie on a circle. */
function fitCurve(pts: V2[], tol: number): Seg {
  const a = pts[0]!, b = pts[pts.length - 1]!;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L > 10 * tol) {
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    let off = 0, outside = false;
    for (const p of pts) {
      const dx = p[0] - a[0], dy = p[1] - a[1];
      off = Math.max(off, Math.abs(dx * uy - dy * ux));
      const t = dx * ux + dy * uy;
      if (t < -tol || t > L + tol) outside = true;
    }
    if (off <= tol && !outside) return line(a, b);
    if (pts.length >= 3) {
      const arc = arcThrough(a, pts[Math.floor(pts.length / 2)]!, b);
      if (arc && arc.kind === "arc") {
        let dev = 0;
        for (const p of pts) dev = Math.max(dev, Math.abs(Math.hypot(p[0] - arc.cx, p[1] - arc.cy) - arc.r));
        if (dev <= tol) return arc;
      }
    }
  }
  return { kind: "poly", pts };
}

/** A free curve as a few arcs (and lines) that stay within tol of it: halved until each half fits one. */
function arcSpline(pts: V2[], tol: number, depth = 0): Seg[] {
  const a = pts[0]!, b = pts[pts.length - 1]!;
  const closed = Math.hypot(b[0] - a[0], b[1] - a[1]) <= tol;
  if (!closed) {
    const f = fitCurve(pts, tol);
    if (f.kind !== "poly") return [f];
  }
  if (pts.length <= 3 || depth > 12) return pts.slice(1).map((p, i) => line(pts[i]!, p));
  const mid = Math.floor(pts.length / 2);
  return [...arcSpline(pts.slice(0, mid + 1), tol, depth + 1), ...arcSpline(pts.slice(mid), tol, depth + 1)];
}

/** A piece moved point by point (rot/shift); an arc's angles turn by dA degrees with it. */
function moveSeg(e: Seg, f: (p: V2) => V2, dA: number): Seg {
  if (e.kind === "line") return line(f([e.x1, e.y1]), f([e.x2, e.y2]));
  if (e.kind === "poly") return { kind: "poly", pts: e.pts.map(f) };
  const c = f([e.cx, e.cy]);
  return { kind: "arc", cx: c[0], cy: c[1], r: e.r, a1: e.a1 + dA, a2: e.a2 + dA };
}

const onArc = (e: Extract<FlatEdge, { kind: "arc" }>, deg: number): V2 =>
  [e.cx + e.r * Math.cos((deg * Math.PI) / 180), e.cy + e.r * Math.sin((deg * Math.PI) / 180)];

function ends(e: Seg): [V2, V2] {
  if (e.kind === "line") return [[e.x1, e.y1], [e.x2, e.y2]];
  if (e.kind === "poly") return [e.pts[0]!, e.pts[e.pts.length - 1]!];
  return [onArc(e, e.a1), onArc(e, e.a2)];
}

/** Points along a piece, for areas (arcs every 8 degrees). */
function sample(e: Seg): V2[] {
  if (e.kind === "line") return ends(e);
  if (e.kind === "poly") return e.pts;
  const n = Math.max(6, Math.ceil((e.a2 - e.a1) / 8));
  return Array.from({ length: n + 1 }, (_, i) => onArc(e, e.a1 + ((e.a2 - e.a1) * i) / n));
}

/** A piece as it is walked: from one end to the other. */
interface Walked { seg: Seg; from: V2; to: V2 }

/** Two pieces walked one after the other as one, when they are: a line running straight on, the same arc. */
function joinWalked(a: Walked, b: Walked, tol: number): Walked | null {
  if (a.seg.kind === "line" && b.seg.kind === "line") {
    const L = Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]);
    if (L < 1e-12) return null;
    const ux = (a.to[0] - a.from[0]) / L, uy = (a.to[1] - a.from[1]) / L;
    const dx = b.to[0] - a.from[0], dy = b.to[1] - a.from[1];
    if (Math.abs(dx * uy - dy * ux) > tol || dx * ux + dy * uy <= L) return null;
    return { seg: line(a.from, b.to), from: a.from, to: b.to };
  }
  if (a.seg.kind === "arc" && b.seg.kind === "arc") {
    const p = a.seg, q = b.seg;
    if (Math.hypot(p.cx - q.cx, p.cy - q.cy) > tol || Math.abs(p.r - q.r) > tol) return null;
    const same = (x: number, y: number) => Math.abs((((x - y) % 360) + 540) % 360 - 180) < (tol / p.r) * (180 / Math.PI) + 1e-9;
    const ext = p.a2 - p.a1 + (q.a2 - q.a1);
    if (ext >= 359.999) return null;
    if (same(p.a2, q.a1)) return { seg: { ...p, a2: p.a1 + ext }, from: a.from, to: b.to };
    if (same(q.a2, p.a1)) return { seg: { ...q, a2: q.a1 + ext }, from: a.from, to: b.to };
  }
  return null;
}

/** Join pieces end to end into closed loops — each loop its pieces in order (straight runs and arcs that
 *  were cut in two made one again) and a polygon through it. */
function chainLoops(segs: Seg[], tol: number, fitTol: number): Array<{ segs: Seg[]; points: V2[] }> {
  const loops: Array<{ segs: Seg[]; points: V2[] }> = [];
  const near = (p: V2, q: V2) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol;
  const left: Seg[] = [];
  for (const e of segs) {
    const [a, b] = ends(e);
    if (e.kind === "poly" && near(a, b) && e.pts.length > 3) loops.push({ segs: [e], points: e.pts.slice(0, -1) });
    else if (!near(a, b) || e.kind === "arc") left.push(e);
  }
  const used = new Array<boolean>(left.length).fill(false);
  for (let i = 0; i < left.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const [start, firstEnd] = ends(left[i]!);
    const walked: Walked[] = [{ seg: left[i]!, from: start, to: firstEnd }];
    let at = firstEnd;
    let guard = 0;
    while (!near(at, start) && guard++ < left.length) {
      let found = -1, best = Infinity;
      for (let j = 0; j < left.length; j++) {
        if (used[j]) continue;
        const [a, b] = ends(left[j]!);
        const d = Math.min(Math.hypot(a[0] - at[0], a[1] - at[1]), Math.hypot(b[0] - at[0], b[1] - at[1]));
        if (d <= tol && d < best) { best = d; found = j; }
      }
      if (found < 0) break;
      used[found] = true;
      const [a, b] = ends(left[found]!);
      const forward = Math.hypot(a[0] - at[0], a[1] - at[1]) <= Math.hypot(b[0] - at[0], b[1] - at[1]);
      walked.push({ seg: left[found]!, from: forward ? a : b, to: forward ? b : a });
      at = forward ? b : a;
    }
    if (!near(at, start) || walked.length < 2 && walked[0]!.seg.kind !== "arc") continue;
    // straight runs and arcs that meet edge to edge on the blank (a wall's edge, then the bend's, then the
    // next wall's) are one line or one arc of the outline
    const merged: Walked[] = [];
    for (const w of walked) {
      const j = merged.length ? joinWalked(merged[merged.length - 1]!, w, fitTol) : null;
      if (j) merged[merged.length - 1] = j; else merged.push(w);
    }
    while (merged.length > 1) {
      const j = joinWalked(merged[merged.length - 1]!, merged[0]!, fitTol);
      if (!j) break;
      merged[0] = j;
      merged.pop();
    }
    const points: V2[] = [];
    for (const w of merged) {
      let p = sample(w.seg);
      if (Math.hypot(p[0]![0] - w.from[0], p[0]![1] - w.from[1]) > Math.hypot(p[p.length - 1]![0] - w.from[0], p[p.length - 1]![1] - w.from[1])) p = [...p].reverse();
      points.push(...p.slice(points.length ? 1 : 0));
    }
    if (points.length >= 3) loops.push({ segs: merged.map((w) => w.seg), points: points.slice(0, -1) });
  }
  return loops;
}

/** The exact box of a loop: an arc reaches out at its quarter points. */
function boundsOfSegs(segs: Seg[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const take = (p: V2) => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); };
  for (const e of segs) {
    for (const p of e.kind === "arc" ? ends(e) : sample(e)) take(p);
    if (e.kind === "arc") for (let q = Math.ceil(e.a1 / 90) * 90; q <= e.a2; q += 90) take(onArc(e, q));
  }
  return { x0, y0, x1, y1 };
}

/** For the DXF and the drawing: lines and arcs (a free curve as the short lines through its points). */
function asFlatEdges(e: Seg): FlatEdge[] {
  if (e.kind !== "poly") return [e];
  return e.pts.slice(1).map((p, i) => line(e.pts[i]!, p));
}

/** For the solid: lines, arcs, and a free curve as one smooth spline through its points. */
function asSketchSegment(e: Seg): SketchSegment {
  if (e.kind === "poly") return e.pts.length === 2 ? { kind: "line", x1: e.pts[0]![0], y1: e.pts[0]![1], x2: e.pts[1]![0], y2: e.pts[1]![1] } : { kind: "spline", points: e.pts };
  return e;
}

/** The flat blank as a solid, for the viewer's Unfold: the outline, its cut-outs and holes, each bend line scored.
 *  It is built from the outline's own lines and arcs, so a rounded corner is one smooth face. */
export function flatSolidOf(r: SheetReading): CadNode | null {
  if (!r.flat || !r.loopSegments.length || !r.thickness) return null;
  const T = r.thickness;
  const prism = (segments: SketchSegment[], z0: number, h: number): CadNode => ({
    type: "translate", x: 0, y: 0, z: z0,
    child: { type: "extrude", sketch: { plane: "xy", offset: 0, segments }, depth: h },
  });
  let node = prism(r.loopSegments[0]!, 0, T);
  for (const inner of r.loopSegments.slice(1)) node = { type: "subtract", a: node, b: prism(inner, -2, T + 4) };
  for (const h of r.holes) {
    node = { type: "subtract", a: node, b: { type: "translate", x: h.x, y: h.y, z: -2, child: { type: "cylinder", h: T + 4, rBottom: h.r, rTop: h.r } } };
  }
  const depth = Math.min(0.2, T * 0.12);
  for (const b of r.flat.bends) {
    const L = Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
    const groove: CadNode = {
      type: "translate", x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2, z: b.direction === "up" ? T - depth : -0.01,
      child: { type: "rotate", axis: "z", deg: (Math.atan2(b.y2 - b.y1, b.x2 - b.x1) * 180) / Math.PI, child: { type: "box", w: L, d: 0.6, h: depth + 0.01 } },
    };
    node = { type: "subtract", a: node, b: groove };
  }
  return node;
}

/** The flat blank where the part is: the fixed face stays where it was and the rest lies flat beside it, as a
 *  sheet-metal CAD program unfolds a part from the face picked. */
export function placedFlatSolid(r: SheetReading): CadNode | null {
  const flat = flatSolidOf(r);
  if (!flat || !r.placement || !r.thickness) return null;
  const { origin, x: X, y: Y, z: Z } = r.placement;
  // the rotation whose columns are X, Y, Z, as turns about x, then y, then z (R = Rz·Ry·Rx)
  const deg = (v: number) => (v * 180) / Math.PI;
  const beta = Math.asin(Math.max(-1, Math.min(1, -X.z)));
  let alpha: number, gamma: number;
  if (Math.cos(beta) > 1e-6) { alpha = Math.atan2(Y.z, Z.z); gamma = Math.atan2(X.y, X.x); }
  else { alpha = 0; gamma = Math.atan2(-Y.x, Y.y); }
  let node: CadNode = { type: "translate", x: 0, y: 0, z: -r.thickness, child: flat };
  node = { type: "rotate", axis: "x", deg: deg(alpha), child: node };
  node = { type: "rotate", axis: "y", deg: deg(beta), child: node };
  node = { type: "rotate", axis: "z", deg: deg(gamma), child: node };
  return { type: "translate", x: origin.x, y: origin.y, z: origin.z, child: node };
}

/** The reading in the form the app keeps a sheet part's facts in (the script's own sheet parts use the same). */
export function sheetInfoFromReading(r: SheetReading, name: string): SheetInfo {
  const unfolds = r.class === "bent" || r.class === "flat";
  return {
    name, kind: r.class === "formed" ? "formed" : "profile", thickness: r.thickness ?? 0,
    radius: r.flat?.bends[0]?.radius ?? null, kFactor: r.kFactor,
    unfoldable: unfolds, reason: unfolds ? null : r.reason, flat: r.flat, flatNode: unfolds ? flatSolidOf(r) : null,
  };
}

/** A reading's reason without the class words it starts with — for a message that names the class itself. */
export const reasonOnly = (reason: string | null | undefined): string =>
  (reason ?? "").replace(/^(bent sheet metal|flat sheet|formed sheet metal)\s*[,:]\s*/i, "");

/** The class in words, for the sheet-metal bar. */
export const SHEET_CLASS_NAME: Record<SheetClass, string> = {
  bent: "Bent sheet metal", flat: "Flat sheet", formed: "Formed sheet metal", none: "Not sheet metal",
};
