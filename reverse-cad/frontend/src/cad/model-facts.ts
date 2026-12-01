/**
 * What the built solid is made of, read off the kernel's own topology: which radii its round
 * faces and circular edges have, and where its flat faces lie along each axis.
 *
 * This is the "3D details" half of the dimension report (cad/dimension-report.ts) and the
 * `--measure` block of build-cli — one module, so the app and the ARC engine's build check
 * read the same numbers off the same solid. Nothing here is taken from the script: a radius
 * is listed because a face or an edge of the solid has it.
 */
import type { TopologyMap } from "./topology/types";

export interface RadiusCount { radius: number; count: number }
export interface ConeFact { baseRadius: number; topRadius: number; halfAngleDeg: number; count: number }
export type Axis = "x" | "y" | "z";
/** Flat faces that lean `angleDeg` away from running parallel to an axis: a draft, a taper, a chamfer. */
export interface TiltFact { from: Axis; angleDeg: number; count: number }

export interface ModelFacts {
  faceCount: number;
  edgeCount: number;
  bodyCount: number;
  /** Faces by surface type, most numerous first. */
  surfaces: Array<{ type: string; count: number }>;
  /** Cylindrical faces by radius — holes, bosses, pins, straight fillets. */
  cylinders: RadiusCount[];
  spheres: RadiusCount[];
  cones: ConeFact[];
  /** Circular edges by radius — hole rims, arc ends of rounds, turned shoulders. */
  circles: RadiusCount[];
  /** Positions (mm) of the flat faces square to each axis, ascending. */
  planes: Record<Axis, number[]>;
  /**
   * Flat faces that are NOT square to the axes: how far each leans from running along an axis
   * (0.05° to 45°). A wall with 1.5° of mould draft along Z is "1.5 from z"; a 45° chamfer
   * between an X face and a Z face is "45 from x" and "45 from z".
   */
  tilted: TiltFact[];
  /**
   * Edges where two faces still meet at an angle — measured on the solid. `count` of `total`
   * edges; `room`, the width (mm) of face the roomiest of them has beside it — a few tenths is
   * the step of a shallow groove, too small for a round; millimetres is an edge nobody rounded
   * (null when not measured); and the middles of the first few, the roomiest first. Null when
   * the kernel did not work it out. `threadForm`: sharp edges of a thread's form, left as they
   * are (a thread is not broken) and not in `count`.
   */
  sharp: { count: number; total: number; at: Array<[number, number, number]>; room: number | null; threadForm?: number } | null;
}

/** Radii closer than this (mm) are one feature — kernel radii are floats. */
export const FACT_TOLERANCE = 0.05;
/** A flat face counts as square to an axis within this (the dot product of unit vectors). */
const AXIS_ALIGNED = 0.99996;      // ~0.5°

function tally(values: number[]): RadiusCount[] {
  const out: RadiusCount[] = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.radius - v) <= 0.005) last.count++;
    else out.push({ radius: Math.round(v * 1000) / 1000, count: 1 });
  }
  return out.sort((a, b) => b.radius - a.radius);
}

function distinct(values: number[]): number[] {
  const out: number[] = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    if (out.length === 0 || Math.abs(out[out.length - 1]! - v) > 0.005) out.push(Math.round(v * 1000) / 1000);
  }
  // (-0 reads as a different number in a report)
  return out.map((v) => (v === 0 ? 0 : v));
}

/** Null when the topology is not there to read (a multi-part model shown without its merged solid). */
export function modelFacts(topo: TopologyMap | null | undefined): ModelFacts | null {
  if (!topo || topo.faces.length === 0) return null;
  const byType = new Map<string, number>();
  const cyl: number[] = [], sph: number[] = [];
  const cones = new Map<string, ConeFact>();
  const planes: Record<Axis, number[]> = { x: [], y: [], z: [] };
  const tilts = new Map<string, TiltFact>();
  for (const f of topo.faces) {
    if (f.isDegenerate) continue;
    byType.set(f.surfaceType, (byType.get(f.surfaceType) ?? 0) + 1);
    const p = f.surfaceParams;
    if (p?.type === "cylinder" && Number.isFinite(p.radius)) cyl.push(p.radius);
    else if (p?.type === "sphere" && Number.isFinite(p.radius)) sph.push(p.radius);
    else if (p?.type === "cone") {
      const key = `${p.baseRadius.toFixed(2)}|${p.topRadius.toFixed(2)}|${p.semiAngle.toFixed(4)}`;
      const had = cones.get(key);
      if (had) had.count++;
      else cones.set(key, {
        baseRadius: Math.round(p.baseRadius * 1000) / 1000,
        topRadius: Math.round(p.topRadius * 1000) / 1000,
        halfAngleDeg: Math.round(Math.abs(p.semiAngle) * (180 / Math.PI) * 100) / 100,
        count: 1,
      });
    } else if (p?.type === "plane") {
      const n = p.normal;
      const len = Math.hypot(n.x, n.y, n.z) || 1;
      for (const axis of ["x", "y", "z"] as const) {
        // (the face's own centroid says where it lies; `d` carries a sign convention)
        if (Math.abs(n[axis]) / len >= AXIS_ALIGNED) planes[axis].push(f.centroid[axis]);
        // (the face runs along the axis when its normal is square to it: the lean is what is left of that)
        const lean = Math.asin(Math.min(1, Math.abs(n[axis]) / len)) * (180 / Math.PI);
        if (lean >= 0.05 && lean <= 45.0001) {
          const angleDeg = Math.round(lean * 100) / 100;
          const key = `${axis}|${angleDeg.toFixed(2)}`;
          const had = tilts.get(key);
          if (had) had.count++;
          else tilts.set(key, { from: axis, angleDeg, count: 1 });
        }
      }
    }
  }
  const circ: number[] = [];
  for (const e of topo.edges) {
    if (e.isDegenerate || e.isSeam) continue;
    if (e.curveType === "circle" && typeof e.radius === "number" && Number.isFinite(e.radius) && e.radius > 0) circ.push(e.radius);
  }
  return {
    faceCount: [...byType.values()].reduce((s, n) => s + n, 0),
    edgeCount: topo.edges.filter((e) => !e.isDegenerate && !e.isSeam).length,
    bodyCount: Math.max(topo.bodies.length, 1),
    surfaces: [...byType.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    cylinders: tally(cyl),
    spheres: tally(sph),
    cones: [...cones.values()].sort((a, b) => b.baseRadius - a.baseRadius),
    circles: tally(circ),
    planes: { x: distinct(planes.x), y: distinct(planes.y), z: distinct(planes.z) },
    tilted: [...tilts.values()].sort((a, b) => a.angleDeg - b.angleDeg || a.from.localeCompare(b.from)),
    sharp: topo.sharp ? { count: topo.sharp.count, total: topo.sharp.total, at: topo.sharp.at.map((p) => [p.x, p.y, p.z]), room: topo.sharp.room ?? null, threadForm: topo.sharp.threadForm ?? 0 } : null,
  };
}

/** Angles closer than this (degrees) are the same angle. */
export const ANGLE_TOLERANCE = 0.05;

/** The faces of the solid that have this angle: flat faces leaning by it, cones of that half-angle. */
export function angleEvidence(facts: ModelFacts, angleDeg: number, tol = ANGLE_TOLERANCE): { tilted: TiltFact[]; cones: number } {
  return {
    tilted: facts.tilted.filter((t) => Math.abs(t.angleDeg - angleDeg) <= tol),
    cones: facts.cones.filter((c) => Math.abs(c.halfAngleDeg - angleDeg) <= tol).reduce((s, c) => s + c.count, 0),
  };
}

/** "1.5° from Z × 4 · 45° from X × 2" */
export function describeTilts(tilted: TiltFact[], most = 8): string {
  if (tilted.length === 0) return "none";
  const shown = tilted.slice(0, most).map((t) => `${t.angleDeg}° from ${t.from.toUpperCase()} × ${t.count}`).join("  ·  ");
  return tilted.length > most ? `${shown}  ·  and ${tilted.length - most} more` : shown;
}

export interface RadiusEvidence { cylinders: number; spheres: number; cones: number; circles: number }

/** How many faces and edges of the solid have this radius. */
export function radiusEvidence(facts: ModelFacts, radius: number, tol = FACT_TOLERANCE): RadiusEvidence {
  const near = (list: RadiusCount[]) => list.filter((r) => Math.abs(r.radius - radius) <= tol).reduce((s, r) => s + r.count, 0);
  return {
    cylinders: near(facts.cylinders),
    spheres: near(facts.spheres),
    cones: facts.cones
      .filter((c) => Math.abs(c.baseRadius - radius) <= tol || Math.abs(c.topRadius - radius) <= tol)
      .reduce((s, c) => s + c.count, 0),
    circles: near(facts.circles),
  };
}

const mm = (n: number) => (Math.round(n * 100) / 100).toString();

/** The sharp edges of a solid in words, for the report: how many, and how much room the roomiest has. */
export function describeSharp(sharp: ModelFacts["sharp"]): string {
  if (!sharp) return "not counted";
  const form = sharp.threadForm ? ` (and ${sharp.threadForm} on a thread's form, left as they are)` : "";
  if (sharp.count === 0) return `none — all ${sharp.total} edges are rounded or smooth${form}`;
  const room = sharp.room === null ? "" : ` — the roomiest has ${mm(sharp.room)} mm of face beside it`;
  return `${sharp.count} of ${sharp.total}${room}${form}`;
}

/**
 * A sharp edge with this many radii of face beside it has room for a round. The "break" pass
 * (fillet(part, r, "break")) rounds an edge at r/2 from 1.11 r of room on; the margin is what
 * reading the room off sampled points costs.
 */
export const SHARP_ROOM_FACTOR = 1.2;

/**
 * NO SHARP EDGES as a gate (build-cli --min-radius=r). The user's rule, 2026-10-12: "don't
 * maintain sharp edges, add minimum radius for all the parts". It passes when no edge is sharp,
 * or when every sharp edge left is a step too small for a round (the roomiest has less than
 * SHARP_ROOM_FACTOR × r of face beside it: a 0.2 deep groove, raised lettering). It fails when
 * a sharp edge has room for a round and did not get one. The edges of a thread's form are not
 * counted (the engine prompt: a thread's form is left as it is); the text says how many there are.
 */
export function sharpEdgeCheck(sharp: ModelFacts["sharp"], minRadius: number): { ok: boolean; text: string } {
  const head = (word: string) => `SHARP EDGE CHECK ${word} (minimum radius R${mm(minRadius)})`;
  if (!sharp) return { ok: true, text: `${head("NOT DONE")}\n  the kernel did not count this solid's edges (more than 6000 of them)` };
  const form = sharp.threadForm ? `\n  ok   ${sharp.threadForm} sharp edges on a thread's form (its crest, its groove's ends), left as they are` : "";
  if (sharp.count === 0) return { ok: true, text: `${head("PASSED")}\n  ok   no ${form ? "other " : ""}edge of this solid is sharp (${sharp.total} edges)${form}` };
  if (sharp.room === null) return { ok: true, text: `${head("NOT DONE")}\n  ${sharp.count} of ${sharp.total} edges are sharp; how much room they have was not measured (too many)` };
  const where = sharp.at.slice(0, 5).map((p) => `(${p.map(mm).join(", ")})`).join(" ");
  if (sharp.room < SHARP_ROOM_FACTOR * minRadius) {
    return {
      ok: true,
      text: `${head("PASSED")}\n  ok   ${sharp.count} of ${sharp.total} edges are sharp, every one a step too small for a round: ` +
        `the roomiest has ${mm(sharp.room)} mm of face beside it${form}`,
    };
  }
  return {
    ok: false,
    text: `${head("FAILED")}\n  FAIL ${sharp.count} of ${sharp.total} edges are sharp, and there is room for a round: ` +
      `${mm(sharp.room)} mm of face beside the roomiest\n  the roomiest first: ${where}\n` +
      `  -> round them. fillet(part, ${mm(minRadius)}, "break") rounds every sharp edge that has the room: put it on each simple\n` +
      `     solid BEFORE features smaller than the radius are cut into it (a round cannot end at a 0.2 step), and once\n` +
      `     more on the finished part for the edges its last cut made.${form}`,
  };
}

/** The block build-cli prints under `--measure`: what the engine may write as "measured". */
export function formatFacts(facts: ModelFacts): string {
  const list = (rs: RadiusCount[]) => (rs.length ? rs.map((r) => `R${mm(r.radius)}x${r.count}`).join(", ") : "none");
  const at = (v: number[]) => (v.length ? v.map(mm).join(", ") : "none");
  return [
    "MEASURED on the built solid (radius x how many):",
    `  cylindrical faces   ${list(facts.cylinders)}`,
    `  spherical faces     ${list(facts.spheres)}`,
    `  conical faces       ${facts.cones.length ? facts.cones.map((c) => `R${mm(c.baseRadius)}>R${mm(c.topRadius)} half-angle ${mm(c.halfAngleDeg)}deg x${c.count}`).join(", ") : "none"}`,
    `  circular edges      ${list(facts.circles)}`,
    `  flat faces at X     ${at(facts.planes.x)}`,
    `  flat faces at Y     ${at(facts.planes.y)}`,
    `  flat faces at Z     ${at(facts.planes.z)}`,
    `  tilted flat faces   ${facts.tilted.length ? facts.tilted.map((t) => `${mm(t.angleDeg)}deg from ${t.from.toUpperCase()} x${t.count}`).join(", ") : "none"}   (a draft or taper: how far the face leans from running along that axis)`,
    `  sharp edges         ${facts.sharp ? `${facts.sharp.count} of ${facts.sharp.total}${facts.sharp.count ? `   — ${facts.sharp.room === null ? "the first" : `the roomiest has ${mm(facts.sharp.room)} mm of face beside it,`} at ${facts.sharp.at.slice(0, 5).map((p) => `(${p.map(mm).join(", ")})`).join(" ")}` : "   — no edge of this solid is sharp"}` : "not counted"}`,
    `  ${facts.faceCount} faces (${facts.surfaces.map((s) => `${s.type} ${s.count}`).join(", ")}), ${facts.edgeCount} edges`,
  ].join("\n");
}
