/**
 * DIRECT FIX — the mismatches of a dimension report, corrected in the model itself.
 *
 * The user's question (2026-10-13): "can we edit STP directly based on mismatches identified".
 * A part imported from a STEP file has no history to correct: where the report says it differs
 * from the drawing, the solid is edited as it stands. This module decides HOW, row by row, from
 * what the report knows — and says why not where it cannot:
 *
 *   parameter  the script holds the value in a Param.number            → the parameter is set
 *   face       a length between two flat faces the row names (`at`)    → one of them is moved
 *   stretch    the same, or an overall size, where moving a face would
 *              break another row — or the part has no flat end         → the part is cut where its
 *                                                                         cross-section is constant
 *                                                                         and made longer or shorter
 *   round      a diameter whose holes (or pins) the solid has, in the
 *              callout's count                                         → they are resized
 *
 * Nothing is edited by guess: a row that does not say where it is measured, a round between two
 * faces, an angle, a feature the model does not have — those are listed with the reason, and
 * stay mismatches. The edits are written into the script as offset(…) lines (cad/dsl.ts), so
 * they are visible, can be removed again, and are rebuilt by the same kernel as everything else
 * (OcctOps.moveFaces / stretch / resizeRound). What the solid measures afterwards is read off
 * the solid, at the places the rows name — a correction that did not land shows as a mismatch.
 */
import { bakeParamValues } from "./bake-params";
import { calloutCount, type CalloutPlace, type DimensionReport, type EngineComparison, type ReportRow } from "./dimension-report";
import { FACT_TOLERANCE, type Axis } from "./model-facts";
import type { ParamDef, ParamValues } from "./params";
import type { BBox, FaceRecord, TopologyMap, Vec3 } from "./topology/types";

/** Two figures agree within this (mm) — the report's own rule. */
const SAME = 0.05;
/** A wall runs straight along an axis within this many degrees: a stretch there is exact. */
const STRAIGHT_DEG = 0.5;
/** Up to this lean (mould draft) a part may still be LENGTHENED there: the piece put in is straight. */
const DRAFT_DEG = 5;
/** Kept clear of a zone's ends (mm): where a face ends is known to the mesh's accuracy only. */
const ZONE_MARGIN = 0.25;

export type DirectEdit =
  | { kind: "param"; label: string; newLabel: string; from: number; to: number }
  | { kind: "face"; axis: Axis; at: number; distance: number }
  | { kind: "stretch"; axis: Axis; at: number; distance: number; carry: "above" | "below"; leanDeg: number }
  | { kind: "round"; radius: number; delta: number; count: number; what: "hole" | "pin" | "round face" };

export interface PlannedFix {
  /** The report row this edit is for (its key: "c3", "o-w"). */
  key: string;
  callout: string;
  what: string;
  drawing: number;
  model: number;
  edit: DirectEdit;
  /** The edit in one line, for the person reading the plan. */
  says: string;
  /** Rows that come right with this same edit (their keys). */
  also: string[];
}
export interface SkippedFix { key: string; callout: string; what: string; why: string }
export interface FixPlan {
  fixes: PlannedFix[];
  skipped: SkippedFix[];
  /** Mismatching rows in all (fixes + rows that come right with another's edit + skipped). */
  mismatches: number;
  /**
   * An overall size is being corrected along an axis the part does not end in flat faces on, and
   * the size it was planned from is the report's - read off triangles, a few hundredths short on
   * a curve. Before the edit is made the solid's box is to be measured on its surfaces
   * (TopologyMap.exactBox) and the plan made again with it (FixInput.exactBox).
   */
  needsExactBox?: boolean;
}

/* ─── What the solid offers ───────────────────────────────────────────────── */

export interface SolidForFix {
  extent: Record<Axis, [number, number]>;
  /** Flat faces square to each axis: where, and how many. */
  flats: Record<Axis, Array<{ at: number; count: number; area: number }>>;
  /** Stretches along each axis where every wall the cross-section meets leans no more than `leanDeg`. */
  zones: Record<Axis, Array<{ from: number; to: number; leanDeg: number }>>;
  /** Round features: cylindrical faces on one axis that go all the way round between them. */
  rounds: Array<{ radius: number; hole: boolean }>;
}

const AXES: Axis[] = ["x", "y", "z"];
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
const lo = (f: FaceRecord, a: Axis) => (a === "x" ? f.bbox.xMin : a === "y" ? f.bbox.yMin : f.bbox.zMin);
const hi = (f: FaceRecord, a: Axis) => (a === "x" ? f.bbox.xMax : a === "y" ? f.bbox.yMax : f.bbox.zMax);

/** How far a face leans from running straight along an axis, in degrees (90: it does not run along it at all). */
function leanFrom(f: FaceRecord, a: Axis): number {
  const p = f.surfaceParams;
  const deg = (rad: number) => (rad * 180) / Math.PI;
  if (p?.type === "plane") return deg(Math.asin(Math.min(1, Math.abs(unit(p.normal)[a]))));
  if (p?.type === "cylinder") return deg(Math.acos(Math.min(1, Math.abs(unit(p.axis)[a]))));
  if (p?.type === "cone") return Math.abs(unit(p.axis)[a]) >= 0.99996 ? deg(Math.abs(p.semiAngle)) : 90;
  return 90;
}

export function describeSolid(topo: TopologyMap | null | undefined, exact?: BBox | null): SolidForFix | null {
  if (!topo) return null;
  const faces = topo.faces.filter((f) => !f.isDegenerate);
  if (faces.length === 0) return null;
  const extent = { x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: [Infinity, -Infinity] } as Record<Axis, [number, number]>;
  const flats: SolidForFix["flats"] = { x: [], y: [], z: [] };
  const zones: SolidForFix["zones"] = { x: [], y: [], z: [] };
  for (const a of AXES) {
    for (const f of faces) { extent[a][0] = Math.min(extent[a][0], lo(f, a)); extent[a][1] = Math.max(extent[a][1], hi(f, a)); }
    // (the kernel's own measurement of the solid's surfaces, where it was asked for one)
    if (exact) extent[a] = a === "x" ? [exact.xMin, exact.xMax] : a === "y" ? [exact.yMin, exact.yMax] : [exact.zMin, exact.zMax];
    // flat faces square to the axis, by position (as cad/model-facts.ts lists them)
    for (const f of faces) {
      const p = f.surfaceParams;
      if (p?.type !== "plane" || Math.abs(unit(p.normal)[a]) < 0.99996) continue;
      const at = f.centroid[a];
      const had = flats[a].find((e) => Math.abs(e.at - at) <= 0.005);
      if (had) { had.count++; had.area += f.area; } else flats[a].push({ at: Math.round(at * 1000) / 1000 + 0, count: 1, area: f.area });
    }
    flats[a].sort((p, q) => p.at - q.at);
    // (a bounding box is a hair wider than the solid - it allows for the tolerance of its edges: where the solid
    //  ends in a flat face, that face says where it ends)
    for (const end of [0, 1] as const) {
      const flat = flats[a].find((f) => Math.abs(f.at - extent[a][end]) <= SAME);
      if (flat) extent[a][end] = flat.at;
    }
    // stretches of constant cross-section: between two places where a face begins or ends, every face crossed runs along the axis
    const marks = [...new Set(faces.flatMap((f) => [lo(f, a), hi(f, a)]).map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);
    let open: { from: number; to: number; leanDeg: number } | null = null;
    const close = () => {
      if (open && open.to - open.from > 2 * ZONE_MARGIN + 1e-6) zones[a].push({ from: open.from + ZONE_MARGIN, to: open.to - ZONE_MARGIN, leanDeg: Math.round(open.leanDeg * 100) / 100 });
      open = null;
    };
    for (let i = 0; i + 1 < marks.length; i++) {
      const from = marks[i]!, to = marks[i + 1]!;
      if (to - from < 1e-6) continue;
      const mid = (from + to) / 2;
      const crossed = faces.filter((f) => lo(f, a) < mid && hi(f, a) > mid);
      const lean = crossed.length ? Math.max(...crossed.map((f) => leanFrom(f, a))) : Infinity;
      if (lean > DRAFT_DEG) { close(); continue; }
      // (a straight stretch and a drafted one beside it are two zones: only the first may be shortened)
      const cur = open as { from: number; to: number; leanDeg: number } | null;
      if (cur && (cur.leanDeg <= STRAIGHT_DEG) === (lean <= STRAIGHT_DEG)) { cur.to = to; cur.leanDeg = Math.max(cur.leanDeg, lean); }
      else { close(); open = { from, to, leanDeg: lean }; }
    }
    close();
  }
  // round features: cylindrical faces of one radius on one axis line, going all the way round between them
  type Run = { o: Vec3; d: Vec3; r: number; hole: boolean; turn: number };
  const runs: Run[] = [];
  for (const f of faces) {
    const p = f.surfaceParams;
    if (p?.type !== "cylinder" || !Number.isFinite(p.radius)) continue;
    const d = unit(p.axis);
    // (the surface looks away from its axis; a face laid on it the other way round is the wall of a hole)
    const hole = f.isReversed;
    const turn = Math.abs(f.uvBounds.uMax - f.uvBounds.uMin);
    const run = runs.find((q) => {
      if (q.hole !== hole || Math.abs(q.r - p.radius) > 0.005) return false;
      if (Math.abs(q.d.x * d.x + q.d.y * d.y + q.d.z * d.z) < 0.999999) return false;
      const w = { x: p.axisOrigin.x - q.o.x, y: p.axisOrigin.y - q.o.y, z: p.axisOrigin.z - q.o.z };
      const t = w.x * q.d.x + w.y * q.d.y + w.z * q.d.z;
      return Math.hypot(w.x - t * q.d.x, w.y - t * q.d.y, w.z - t * q.d.z) <= 1e-3;
    });
    if (run) run.turn += turn; else runs.push({ o: p.axisOrigin, d, r: p.radius, hole, turn });
  }
  const rounds = runs.filter((r) => r.turn >= 2 * Math.PI - 1e-3).map((r) => ({ radius: r.r, hole: r.hole }));
  return { extent, flats, zones, rounds };
}

/* ─── Planning ────────────────────────────────────────────────────────────── */

const f2 = (n: number) => (Math.abs(n) < 0.005 ? 0 : n).toFixed(2);
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${f2(Math.abs(n))}`;
/** A number as a script writes it: no more digits than it needs. */
const num = (n: number) => String(Math.round(n * 10000) / 10000 + 0);

/** Where the rows' places have got to, edit after edit. */
class Moved {
  private readonly edits: DirectEdit[] = [];
  constructor(readonly extent: Record<Axis, [number, number]>) {}
  clone(): Moved {
    const m = new Moved({ x: [...this.extent.x], y: [...this.extent.y], z: [...this.extent.z] } as Record<Axis, [number, number]>);
    for (const e of this.edits) m.edits.push(e);
    return m;
  }
  /** Where a position along an axis is now. */
  where(axis: Axis, v: number): number {
    let x = v;
    for (const e of this.edits) x = shift(e, axis, x);
    return x;
  }
  add(e: DirectEdit): void {
    if (e.kind === "face") {
      const ext = this.extent[e.axis];
      const at = e.at;
      // (the position as the solid has it NOW: earlier edits may have moved that face)
      if (Math.abs(at - ext[1]) <= SAME) ext[1] = at + e.distance;
      else if (Math.abs(at - ext[0]) <= SAME) ext[0] = at + e.distance;
    } else if (e.kind === "stretch") {
      this.extent[e.axis][e.carry === "above" ? 1 : 0] += e.distance;
    }
    this.edits.push(e);
  }
  size(axis: Axis): number { return this.extent[axis][1] - this.extent[axis][0]; }
}

/** One edit's effect on a position along an axis. */
function shift(e: DirectEdit, axis: Axis, x: number): number {
  if (e.kind === "face" && e.axis === axis) return Math.abs(x - e.at) <= SAME ? x + e.distance : x;
  if (e.kind === "stretch" && e.axis === axis) return (e.carry === "above" ? x > e.at - 1e-9 : x < e.at + 1e-9) ? x + e.distance : x;
  return x;
}

/** What a located row measures, the solid's places being where `moved` says. */
function measures(place: CalloutPlace, moved: Moved): number | null {
  if (place.overall) return moved.size(place.axis);
  if (typeof place.from === "number" && typeof place.to === "number") {
    return Math.abs(moved.where(place.axis, place.to) - moved.where(place.axis, place.from));
  }
  return null;
}

const OVERALL_AXIS: Record<string, Axis> = { "o-w": "x", "o-d": "y", "o-h": "z" };
/** Where a row is measured: the engine's `at`, or — for the app's own overall rows — the whole extent. */
export function placeOf(row: ReportRow): CalloutPlace | null {
  if (row.at) return row.at;
  const axis = OVERALL_AXIS[row.key];
  return axis ? { axis, overall: true } : null;
}

export interface FixInput {
  report: DimensionReport;
  topo: TopologyMap | null | undefined;
  paramDefs: ParamDef[];
  paramValues: ParamValues;
  /** The script is an assembly of bodies, or is not a script at all: only parameters can be set. */
  noGeometryEdits?: string | null;
  /** The solid's box measured on its surfaces (TopologyMap.exactBox), when it has been asked for. */
  exactBox?: BBox | null;
}

export function planDirectFix(input: FixInput): FixPlan {
  const rows = [...input.report.overall, ...input.report.callouts];
  const off = rows.filter((r) => r.status === "mismatch");
  const plan: FixPlan = { fixes: [], skipped: [], mismatches: off.length };
  if (off.length === 0) return plan;
  const exactBox = input.exactBox ?? input.topo?.exactBox ?? null;
  const solid = describeSolid(input.topo, exactBox);
  const skip = (r: ReportRow, why: string) => plan.skipped.push({ key: r.key, callout: r.callout, what: r.what, why });
  const located = rows.map((r) => ({ r, place: placeOf(r) })).filter((e): e is { r: ReportRow; place: CalloutPlace } => !!e.place && e.r.kind !== "angle");
  const start = solid ? new Moved({ x: [...solid.extent.x], y: [...solid.extent.y], z: [...solid.extent.z] } as Record<Axis, [number, number]>) : null;
  let now = start?.clone() ?? null;
  const settled = new Set<string>();     // rows an edit has been planned for (they must stay right)
  /**
   * What a located row measures once the solid is as `m` says. An overall size is the report's own
   * measurement plus what the edits add to it: a bounding box worked out from faces is a hair off
   * where the part ends in a curve, and the report has measured it.
   */
  const reads = (r: ReportRow, place: CalloutPlace, m: Moved): number | null =>
    place.overall && !exactBox && typeof r.model === "number" ? r.model + (m.size(place.axis) - start!.size(place.axis)) : measures(place, m);
  /** Does the part end in a flat face at both ends of an axis? (Then its size along it is known exactly as it is.) */
  const flatEnded = (axis: Axis): boolean =>
    [0, 1].every((end) => solid!.flats[axis].some((f) => Math.abs(f.at - solid!.extent[axis][end]!) <= SAME));
  /** How many located rows agree with the drawing once the solid is as `m` says — rows already settled count for much more. */
  const agreeing = (m: Moved): number => {
    let n = 0;
    for (const { r, place } of located) {
      const want = typeof r.drawing === "number" ? r.drawing : null;
      const got = reads(r, place, m);
      if (want === null || got === null) continue;
      const ok = Math.abs(got - want) <= SAME;
      if (settled.has(r.key)) n += ok ? 0 : -100;
      else if (ok) n += 1;
    }
    return n;
  };
  const params = new Map<string, number>();    // label → the value it is being set to

  for (const r of off) {
    const drawing = typeof r.drawing === "number" ? r.drawing : null;
    const model = typeof r.model === "number" ? r.model : null;
    if (r.key === "o-massG") { skip(r, "a weight follows from the volume and the material: correct the dimensions, or name the material"); continue; }
    if (drawing === null) { skip(r, "the drawing's value for this row is not a number"); continue; }
    if (model === null) { skip(r, "the model does not have this feature — a direct edit changes what is there, it does not add a feature (the ARC engine's “Correct the model” does)"); continue; }

    // 1. A parameter holds it.
    const label = r.parameter?.trim().toLowerCase();
    const def = label ? input.paramDefs.find((d) => d.label.trim().toLowerCase() === label) : undefined;
    if (def) {
      const current = input.paramValues[def.label] ?? def.defaultVal;
      const factor = Math.abs(current - model) <= SAME ? 1 : r.kind === "radius" && Math.abs(current - 2 * model) <= SAME ? 2 : r.kind === "diameter" && Math.abs(2 * current - model) <= SAME ? 0.5 : 0;
      if (factor) {
        const to = drawing * factor;
        const had = params.get(def.label);
        if (had !== undefined && Math.abs(had - to) > SAME) { skip(r, `parameter “${def.label}” is already being set to ${f2(had)} for another row — the two callouts cannot both be right`); continue; }
        if (had !== undefined) { plan.fixes.find((f) => f.edit.kind === "param" && f.edit.label === def.label)?.also.push(r.key); continue; }
        if (!(to > 0)) { skip(r, "the drawing's value is not a size a parameter can take"); continue; }
        params.set(def.label, to);
        const newLabel = relabel(def.label, current, to, input.paramDefs);
        plan.fixes.push({
          key: r.key, callout: r.callout, what: r.what, drawing, model, also: [],
          edit: { kind: "param", label: def.label, newLabel, from: current, to },
          says: `parameter “${def.label}”: ${f2(current)} → ${f2(to)}`,
        });
        continue;
      }
    }

    if (input.noGeometryEdits) { skip(r, input.noGeometryEdits); continue; }
    if (!solid || !start || !now) { skip(r, "the solid's faces are not at hand to edit (a model shown in several parts)"); continue; }

    // 2. A length the row says where to measure.
    const place = placeOf(r);
    if (place && r.kind !== "angle") {
      const has = reads(r, place, now);
      if (has !== null && Math.abs(has - drawing) <= SAME) {
        // an edit planned for another row has already put this one right
        plan.fixes[plan.fixes.length - 1]?.also.push(r.key);
        settled.add(r.key);
        continue;
      }
      const options = lengthOptions(place, drawing, has ?? model, solid, now);
      if (options.length === 0) { skip(r, whyNoLength(place, solid, now, drawing - (has ?? model))); continue; }
      let best: { edit: DirectEdit; says: string } | null = null, bestScore = -Infinity;
      for (const o of options) {
        const m = now.clone(); m.add(o.edit);
        const score = agreeing(m);
        if (score > bestScore) { best = o; bestScore = score; }
      }
      now.add(best!.edit);
      settled.add(r.key);
      if (place.overall && !exactBox && !flatEnded(place.axis)) plan.needsExactBox = true;
      plan.fixes.push({ key: r.key, callout: r.callout, what: r.what, drawing, model, also: [], edit: best!.edit, says: best!.says });
      continue;
    }

    // 3. A diameter the solid has, as full round faces, in the callout's count.
    //    (A RADIUS callout is a round between two faces, whatever else on the part has that radius: a
    //     "4X R2" on the edges of a boss is not the two Ø4 holes beside it.)
    if (r.kind === "radius") {
      skip(r, "a round between two faces cannot be given another radius by a direct edit — it is a blend, not a face of its own to move. Correct it in the script, or with the ARC engine's “Correct the model”");
      continue;
    }
    if (r.kind === "diameter") {
      const radius = model / 2, to = drawing / 2;
      const there = solid.rounds.filter((c) => Math.abs(c.radius - radius) <= FACT_TOLERANCE);
      const count = calloutCount(r.callout);
      if (there.length === 0) { skip(r, `the solid has no full round face of Ø${f2(model)} to resize (a hole or a pin whose faces go all the way round)`); continue; }
      if (there.length !== count) {
        skip(r, `the callout says ${count}, the solid has ${there.length} round face${there.length === 1 ? "" : "s"} of Ø${f2(model)} — which of them it means is not known`);
        continue;
      }
      if (!(to > 0)) { skip(r, "the drawing's value is not a size"); continue; }
      const what = there.every((c) => c.hole) ? "hole" : there.every((c) => !c.hole) ? "pin" : "round face";
      plan.fixes.push({
        key: r.key, callout: r.callout, what: r.what, drawing, model, also: [],
        edit: { kind: "round", radius: there[0]!.radius, delta: to - there[0]!.radius, count, what },
        says: `${count} ${what}${count === 1 ? "" : "s"} Ø${f2(model)} → Ø${f2(drawing)}`,
      });
      continue;
    }

    skip(r, r.kind === "angle"
      ? "an angle (a draft, a taper, a chamfer) is not changed by a direct edit — every wall would have to be tilted about its own line. Correct it in the script, or with the ARC engine's “Correct the model”"
      : r.kind === "length"
        ? "the comparison does not say between which two faces this length is measured (the row has no place) — compare with the drawing again, or correct it in the script"
        : "this row is not a size a direct edit can change");
  }
  return plan;
}

/**
 * "Hole diameter 3.5" set to 4 is "Hole diameter 4": a label that carries the value keeps carrying
 * it - unless another parameter already has that name (PARAMS tells them apart by label).
 */
function relabel(label: string, from: number, to: number, defs: ParamDef[]): string {
  const m = /^(.*?)(-?\d+(?:\.\d+)?)(\s*(?:mm)?)$/.exec(label);
  if (!m || Math.abs(Number(m[2]) - from) > 1e-6) return label;
  const next = `${m[1]}${num(to)}${m[3]}`;
  return defs.some((d) => d.label === next) ? label : next;
}

/** The ways a located length can be put right, the least change first. */
function lengthOptions(place: CalloutPlace, drawing: number, has: number, solid: SolidForFix, now: Moved): Array<{ edit: DirectEdit; says: string }> {
  const axis = place.axis, AX = axis.toUpperCase();
  const out: Array<{ edit: DirectEdit; says: string }> = [];
  /** The solid's own flat face at a position (as the solid stands NOW, after the edits planned so far) - or null. */
  const flatAt = (v: number): number | null => {
    let best: number | null = null;
    for (const f of solid.flats[axis]) {
      const at = now.where(axis, f.at);
      if (Math.abs(at - v) <= SAME && (best === null || Math.abs(at - v) < Math.abs(best - v))) best = at;
    }
    return best;
  };
  const face = (at: number, distance: number) => {
    out.push({
      edit: { kind: "face", axis, at: Math.round(at * 1000) / 1000 + 0, distance: Math.round(distance * 10000) / 10000 + 0 },
      says: `the flat face at ${AX} ${f2(at)} moves to ${AX} ${f2(at + distance)} (${signed(distance)})`,
    });
  };
  // the two ends of the length, as the solid stands now: a the one that stays, b the one that moves
  let a: number, b: number, delta: number;
  if (place.overall) {
    [a, b] = now.extent[axis];
    delta = drawing - has;
  } else {
    // (the engine's two decimals, put on the solid's own faces. A place the solid has no face at is
    //  not a length it has: nothing is moved for a row whose own measurement cannot be made)
    const from = flatAt(now.where(axis, place.from!)), to = flatAt(now.where(axis, place.to!));
    if (from === null || to === null || Math.abs(to - from) < 1e-6) return out;
    a = from; b = to;
    delta = drawing - Math.abs(b - a);
  }
  if (Math.abs(delta) <= 1e-9) return out;
  const dir = b >= a ? 1 : -1;
  if (flatAt(b) !== null) face(b, dir * delta);
  if (flatAt(a) !== null) face(a, -dir * delta);
  // A stretch between the two ends: the far end and everything beyond it move together.
  const [first, last] = [Math.min(a, b), Math.max(a, b)];
  const carry: "above" | "below" = dir > 0 ? "above" : "below";
  const zone = solid.zones[axis]
    .map((z) => ({ from: now.where(axis, z.from), to: now.where(axis, z.to), leanDeg: z.leanDeg }))
    .filter((z) => z.from > first && z.to < last && z.to - z.from > 1e-6)
    // (shorter: only where the cross-section is constant, and over more than what is taken out)
    .filter((z) => delta > 0 || (z.leanDeg <= STRAIGHT_DEG && z.to - z.from > Math.abs(delta) + 2 * ZONE_MARGIN))
    // the straightest first, then the longest: a part is made longer in its body, not in a land near its end
    .sort((p, q) => (p.leanDeg <= STRAIGHT_DEG ? 0 : 1) - (q.leanDeg <= STRAIGHT_DEG ? 0 : 1) || (q.to - q.from) - (p.to - p.from))[0];
  if (zone) {
    // (where in the zone is free: a round figure reads better in the script)
    const mid = Math.round(((zone.from + zone.to) / 2) * 100) / 100;
    const take = Math.abs(delta);
    // (the kernel takes what it removes from the side that stays, next to the cut: the cut is put so that this lies in the middle of the zone)
    const cut = delta > 0 ? mid : carry === "above" ? mid + take / 2 : mid - take / 2;
    out.push({
      edit: { kind: "stretch", axis, at: Math.round(cut * 1000) / 1000 + 0, distance: Math.round(dir * delta * 10000) / 10000 + 0, carry, leanDeg: zone.leanDeg },
      says: delta > 0
        ? `lengthened by ${f2(delta)} along ${AX}: cut at ${AX} ${f2(cut)}, everything ${carry} it moves${zone.leanDeg > STRAIGHT_DEG ? ` (the walls there lean up to ${zone.leanDeg}°: the piece put in is straight)` : ""}`
        : `shortened by ${f2(take)} along ${AX}: what lies between ${AX} ${f2(Math.min(cut, carry === "above" ? cut - take : cut + take))} and ${f2(Math.max(cut, carry === "above" ? cut - take : cut + take))} is taken out (the cross-section is constant there), everything ${carry} it moves`,
    });
  }
  return out;
}

function whyNoLength(place: CalloutPlace, solid: SolidForFix, now: Moved, delta: number): string {
  const AX = place.axis.toUpperCase();
  const at = solid.flats[place.axis].map((f) => now.where(place.axis, f.at));
  const have = `its flat faces square to ${AX}: ${at.map(f2).join(", ") || "none"}`;
  const stretch = delta > 0
    ? `it has no stretch along ${AX} where its walls run straight (or with draft up to ${DRAFT_DEG}°) to lengthen it in`
    : `it has no stretch of constant cross-section along ${AX} long enough to take ${f2(-delta)} out of`;
  if (place.overall) return `the part does not end in a flat face along ${AX} (${have}), and ${stretch}`;
  const missing = [place.from, place.to].filter((v): v is number => typeof v === "number" && !at.some((x) => Math.abs(x - now.where(place.axis, v)) <= SAME));
  if (missing.length) return `the solid has no flat face at ${AX} ${missing.map(f2).join(" or ")} (${have}) — the row's place is of another solid: compare with the drawing again`;
  return `the two faces are at one position along ${AX} — there is no length between them to change`;
}

/* ─── Writing the edits into the script ───────────────────────────────────── */

export interface AppliedFix {
  code: string;
  /** Parameter labels that changed with their value (“Hole diameter 3.5” → “Hole diameter 4”). */
  renamed: Record<string, string>;
  /** The lines added for the geometry edits, in order — one per fix of kind face / stretch / round. */
  lines: string[];
}

/** Why a script's solid cannot take offset(…) lines — or null. */
export function geometryEditBlock(code: string): string | null {
  const last = lastLine(code);
  if (!last) return "there is no model script to add the edit to";
  const text = stripComment(last.text);
  if (/\b(assembly|body)\s*\(/.test(text)) return "the model is an assembly of bodies — a direct edit is for one solid. Edit the body's own script";
  // (a result written over several lines ends in a line that is not an expression by itself)
  const depth = [...text].reduce((d, ch) => d + (ch === "(" || ch === "[" || ch === "{" ? 1 : ch === ")" || ch === "]" || ch === "}" ? -1 : 0), 0);
  if (depth !== 0) return "the script's result is written over several lines — give it a name (part = …) on one line and the edit can be added after it";
  return null;
}

const stripComment = (line: string) => line.replace(/\/\/.*$/, "").trim();

function lastLine(code: string): { index: number; text: string } | null {
  const lines = code.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const t = lines[i]!.trim();
    if (t && !t.startsWith("//") && !t.startsWith("#")) return { index: i, text: lines[i]! };
  }
  return null;
}

/** Param.number("label", default, min, max, step) with another default — min and max kept around it, the label keeping the value it carries. */
function setParam(code: string, label: string, newLabel: string, to: number): string {
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(Param\\.number\\(\\s*)"${esc}"(\\s*,\\s*)(-?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?)((?:\\s*,\\s*-?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?)*)`);
  return code.replace(re, (_whole, head: string, comma: string, _old: string, rest: string) => {
    const more = rest.split(",").map((s) => s.trim()).filter(Boolean).map(Number);
    if (more.length >= 1 && to < more[0]!) more[0] = Math.round(to * 0.2 * 1000) / 1000;
    if (more.length >= 2 && to > more[1]!) more[1] = Math.round(to * 3 * 1000) / 1000;
    return `${head}${JSON.stringify(newLabel)}${comma}${num(to)}${more.map((v) => `, ${num(v)}`).join("")}`;
  });
}

/**
 * The script with the plan's edits written in: parameters set (PARAMS as it stands baked in
 * first — the script is then the model on screen), and one offset(…) line per geometry edit
 * after the script's own result, each under a comment that says which callout it is for.
 */
export function applyDirectFix(code: string, fixes: PlannedFix[], paramValues: ParamValues = {}): AppliedFix {
  let out = bakeParamValues(code, paramValues);
  const renamed: Record<string, string> = {};
  for (const f of fixes) {
    if (f.edit.kind !== "param") continue;
    out = setParam(out, f.edit.label, f.edit.newLabel, f.edit.to);
    if (f.edit.newLabel !== f.edit.label) renamed[f.edit.label] = f.edit.newLabel;
  }
  const geometry = fixes.filter((f) => f.edit.kind !== "param");
  if (geometry.length === 0) return { code: out, renamed, lines: [] };
  const last = lastLine(out);
  if (!last) return { code: out, renamed, lines: [] };
  const lines = out.split(/\r?\n/);
  const text = stripComment(last.text).replace(/;$/, "");
  // what the script hands over: `return x`, a last assignment `x = …`, or a bare expression
  let root: string;
  const assign = /^(?:(?:const|let|var)\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)/.exec(text);
  if (/^return\b/.test(text)) { root = text.replace(/^return\s*/, ""); lines.splice(last.index, 1); }
  else if (assign) root = assign[1]!;
  else { root = text; lines.splice(last.index, 1); }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(root)) root = `(${root})`;
  while (lines.length && !lines[lines.length - 1]!.trim()) lines.pop();
  let n = 0;
  for (const l of lines) { const m = /^\s*fix(\d+)\s*=/.exec(l); if (m) n = Math.max(n, Number(m[1])); }
  const added: string[] = [];
  for (const f of geometry) {
    const e = f.edit;
    const name = `fix${++n}`;
    const call = e.kind === "face" ? `offset(${root}, ${num(e.distance)}, "${e.axis}", ${num(e.at)})`
      : e.kind === "stretch" ? `offset(${root}, ${num(e.distance)}, "${e.axis}", ${num(e.at)}, "${e.carry}")`
      : e.kind === "round" ? `offset(${root}, ${num(e.delta)}, "r", ${num(e.radius)})`
      : "";
    const line = `${name} = ${call}`;
    lines.push(`// direct edit — ${oneLine(f.callout)}${f.what ? ` (${oneLine(f.what)})` : ""}: drawing ${f2(f.drawing)}, model ${f2(f.model)} — ${f.says}`);
    lines.push(line);
    added.push(line);
    root = name;
  }
  lines.push(root);
  return { code: lines.join("\n") + "\n", renamed, lines: added };
}

export interface CheckedFix extends AppliedFix {
  /** The edits that are in the script: each one built, and built without the kernel noting a flaw. */
  applied: PlannedFix[];
  /** The edits left out, with what the kernel said. */
  failed: Array<{ fix: PlannedFix; why: string }>;
}

/**
 * The plan's edits written into the script — each proven by a build first.
 *
 * `build` builds a script and hands back the kernel's notes; it throws when the script does not
 * build. An edit is kept only if the script builds with it and the kernel notes nothing it did
 * not note before (`baseline`: a step left at a joint is a flaw, and a flawed correction is not
 * a correction). All of them are tried in one build first; only when that fails are they tried
 * one after another, so that one edit the kernel cannot make does not cost the others.
 */
export async function applyDirectFixChecked(
  code: string,
  plan: FixPlan,
  paramValues: ParamValues,
  build: (code: string) => Promise<string[]>,
  baseline: string[] = [],
): Promise<CheckedFix> {
  const fixes = plan.fixes;
  const known = new Set(baseline);
  const fresh = (notes: string[]) => notes.filter((n) => !known.has(n));
  if (fixes.length === 0) return { code, renamed: {}, lines: [], applied: [], failed: [] };
  const all = applyDirectFix(code, fixes, paramValues);
  try {
    if (fresh(await build(all.code)).length === 0) return { ...all, applied: fixes, failed: [] };
  } catch { /* one at a time, below: which of them is it */ }
  const kept: PlannedFix[] = [];
  const failed: CheckedFix["failed"] = [];
  const brokenAlong = new Set<Axis>();
  for (const f of fixes) {
    const e = f.edit;
    const along = e.kind === "face" || e.kind === "stretch" ? e.axis : null;
    if (along && brokenAlong.has(along)) {
      // (its place was worked out on top of the edit that failed)
      failed.push({ fix: f, why: `it was planned after an edit along ${along.toUpperCase()} that could not be made — fix again to plan it afresh` });
      continue;
    }
    try {
      const notes = fresh(await build(applyDirectFix(code, [...kept, f], paramValues).code));
      if (notes.length) throw new Error(notes[0]);
      kept.push(f);
    } catch (err) {
      failed.push({ fix: f, why: whySaid((err as Error).message) });
      if (along) brokenAlong.add(along);
    }
  }
  return { ...applyDirectFix(code, kept, paramValues), applied: kept, failed };
}

/** A kernel message without the script's own words in front of it, at a length a status line can carry. */
function whySaid(message: string): string {
  const said = message.replace(/^Runtime error in DSL:\s*/i, "").replace(/^offset\([^)]*\):\s*/, "").split("\n")[0]!.trim();
  return said.length > 260 ? `${said.slice(0, 257)}…` : said;
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").replace(/\*\//g, "").trim().slice(0, 80);

/* ─── The comparison, after the edits ─────────────────────────────────────── */

/**
 * The engine's comparison as it stands once the plan's edits are in the script: the rows that
 * were corrected say so (their `model` is the value BEFORE, as for the engine's own
 * corrections), every row's place is where the edits moved it to, and a renamed parameter is
 * found again. What the solid then measures at those places is the report's business, not this
 * function's: a correction that did not land is a mismatch there.
 */
export function comparisonAfterFix<C extends EngineComparison>(comparison: C, plan: FixPlan, renamed: Record<string, string> = {}): C {
  const edits = plan.fixes.map((f) => f.edit);
  const fixed = new Map<string, PlannedFix>();
  for (const f of plan.fixes) { fixed.set(f.key, f); for (const k of f.also) fixed.set(k, f); }
  const where = (axis: Axis, v: number) => edits.reduce((x, e) => shift(e, axis, x), v);
  const callouts = comparison.callouts.map((c, i) => {
    const key = `c${i}`;
    const at = c.at && !c.at.overall && typeof c.at.from === "number" && typeof c.at.to === "number"
      ? { ...c.at, from: Math.round(where(c.at.axis, c.at.from) * 1000) / 1000 + 0, to: Math.round(where(c.at.axis, c.at.to) * 1000) / 1000 + 0 }
      : c.at;
    const parameter = c.parameter && renamed[c.parameter] ? renamed[c.parameter]! : c.parameter;
    const f = fixed.get(key);
    if (!f) return { ...c, at, parameter };
    // (the row's own figure before the edit: what the report measured, where the engine's differed)
    const was = f.key === key ? f.model : typeof c.model === "number" ? c.model : f.model;
    return { ...c, at, parameter, model: was, status: "corrected", basis: f.edit.kind === "param" ? "parameter" : "measured" };
  });
  const n = callouts.filter((_c, i) => fixed.has(`c${i}`)).length;
  // (whatever else the comparison carries - the drawing's sheets, the part it names - stays with it)
  return {
    ...comparison,
    changed: comparison.changed || n > 0,
    summary: n > 0 ? `${comparison.summary.replace(/\s*—\s*\d+ corrected directly in the model\.?$/, "")} — ${n} corrected directly in the model.` : comparison.summary,
    callouts,
  } as C;
}

/** What a direct fix did, in a sentence — for the status line. */
export function summariseFix(plan: FixPlan, done: Pick<CheckedFix, "applied" | "failed">): string {
  const rows = done.applied.reduce((n, f) => n + 1 + f.also.length, 0);
  const parts: string[] = [];
  if (rows > 0) parts.push(`${rows} mismatch${rows === 1 ? "" : "es"} corrected directly in the model`);
  if (done.failed.length) parts.push(`${done.failed.length} could not be made (${done.failed.map((f) => `${f.fix.callout}: ${f.why}`).join("; ").slice(0, 320)})`);
  if (plan.skipped.length) parts.push(`${plan.skipped.length} cannot be corrected by a direct edit — the Report says why for each`);
  if (parts.length === 0) return "Nothing to correct: no row of the report is a mismatch.";
  return `Direct fix: ${parts.join(" · ")}.` + (rows > 0 ? " The rows are measured again on the edited solid; Export ▾ → STEP gives the corrected file." : "");
}
