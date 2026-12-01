/**
 * The dimension report: what the 2D drawing says, what the 3D model on screen measures, and —
 * callout by callout — whether the two agree.
 *
 * Four sources meet here, and the report keeps them apart so that "matches" never means more
 * than what was actually checked:
 *
 *   measured   read off the built solid by the kernel AT A KNOWN PLACE: its overall extents,
 *              the distance between two flat faces the row names (`at`), a hole whose count
 *              is the callout's (cad/dimensions.ts, cad/model-facts.ts)
 *   found      the solid has a face or an edge of the callout's radius — necessary for the
 *              callout to be there, but it does not say where on the part
 *   parameter  the script's own Param.number says the value — and the PARAMS panel's value as
 *              it stands NOW is what is compared, so an edit shows up as a mismatch at once
 *   engine     the ARC engine's statement in its comparison (it read the drawing; nothing in
 *              the app can read a drawing), not confirmed by any of the above
 *
 * A callout the engine reports as agreeing but whose own two figures differ is a mismatch
 * here, whatever its status says; so is one whose named faces measure another distance.
 */
import {
  compareToTarget, massGrams, densityKeyFor, DENSITIES, DEFAULT_DENSITY_KEY, DEFAULT_TOLERANCE,
  type DimsTarget, type ModelMetrics,
} from "./dimensions";
import { angleEvidence, radiusEvidence, FACT_TOLERANCE, type Axis, type ModelFacts } from "./model-facts";
import type { ParamDef, ParamValues } from "./params";

/**
 * Where on the solid a length can be measured: between two of its flat faces (their positions
 * along `axis`, as build-cli --measure prints them), or its whole extent along `axis`.
 */
export interface CalloutPlace { axis: Axis; overall?: boolean; from?: number; to?: number }

/** One callout as the engine compared it (mirrors DrawingCheck's rows in api.ts). */
export interface EngineCallout {
  callout: string;
  what: string;
  parameter: string | null;
  model: number | string | null;
  drawing: number | string | null;
  /** ok · mismatch · missing · corrected · added · removed · unclear */
  status: string;
  /** How the engine knows the model's value: measured · parameter · derived */
  basis?: string | null;
  at?: CalloutPlace | null;
}
export interface EngineComparison { changed: boolean; summary: string; callouts: EngineCallout[] }

export type ReportStatus = "match" | "mismatch" | "corrected" | "unclear";
export type Evidence = "measured" | "found" | "parameter" | "engine";
export type CalloutKind = "radius" | "diameter" | "angle" | "length" | "other";

export interface ReportRow {
  key: string;
  callout: string;
  what: string;
  kind: CalloutKind;
  drawing: number | string | null;
  model: number | string | null;
  /** model − drawing, when both are numbers. */
  delta: number | null;
  unit: string;
  status: ReportStatus;
  evidence: Evidence;
  /** What exactly the evidence is — "flat faces at Z 0.00 and 4.00: 4.00 apart", "PARAMS · Wall thickness 4 = 4.00". */
  evidenceNote: string;
  parameter: string | null;
  /** Where on the solid the row is measured, when the comparison says (cad/direct-fix.ts edits there). */
  at?: CalloutPlace | null;
}

export interface ReportVerdict {
  total: number;
  match: number;
  mismatch: number;
  corrected: number;
  unclear: number;
  /** Of the agreeing rows: how each is known. */
  measured: number;
  found: number;
  byParameter: number;
  byEngine: number;
  /** null: nothing to compare with. */
  ok: boolean | null;
  headline: string;
}

export interface DimensionReport {
  title: string;
  createdAt: number;
  drawing: {
    name: string | null;
    pages: number;
    partName: string | null;
    size: { w?: number; d?: number; h?: number };
    massG: number | null;
    material: string | null;
    source: string | null;
    note: string | null;
    calloutCount: number;
    kinds: Record<CalloutKind, number>;
  };
  model: {
    metrics: ModelMetrics | null;
    massG: number | null;
    material: string;
    facts: ModelFacts | null;
    params: Array<{ label: string; value: number; defaultVal: number; edited: boolean }>;
    /** What the kernel could not build as the script says. */
    kernelNotes: string[];
  };
  overall: ReportRow[];
  callouts: ReportRow[];
  verdict: ReportVerdict;
  engine: { kind: "build" | "check" | "compare" | "stored"; summary: string; changed: boolean; at: number | null } | null;
  /** The script has been edited since the engine made its comparison. */
  stale: boolean;
}

export interface ReportInput {
  title?: string | null;
  now?: number;
  metrics: ModelMetrics | null;
  target: DimsTarget | null;
  facts: ModelFacts | null;
  paramDefs: ParamDef[];
  paramValues: ParamValues;
  /** PARAMS as it stood when the engine made its comparison (absent: the script's own defaults). */
  paramValuesThen?: ParamValues;
  kernelNotes?: string[];
  comparison?: EngineComparison | null;
  comparisonKind?: "build" | "check" | "compare" | "stored";
  comparisonAt?: number | null;
  drawingName?: string | null;
  drawingPages?: number;
  stale?: boolean;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** Two figures of a drawing agree within this: 0.05 mm, the engine's own rule. */
const SAME = 0.05;
const same = (a: number, b: number) => Math.abs(a - b) <= SAME;
/** Past this the engine's "ok" is not believed: ±0.5 mm or ±2 %, the Dimensions check's tolerance. */
const plainlyOff = (model: number, drawing: number) =>
  Math.abs(model - drawing) > Math.max(DEFAULT_TOLERANCE.mm, (Math.abs(drawing) * DEFAULT_TOLERANCE.pct) / 100);

export const fmt = (n: number, dp = 2): string => n.toFixed(dp);
export const show = (v: number | string | null, unit = ""): string =>
  v === null ? "—" : typeof v === "number" ? `${fmt(v)}${unit ? (unit === "°" ? "°" : ` ${unit}`) : ""}` : v;

/** "2X R4.00" → radius; "Ø12 THRU" → diameter; "120.00°" → angle; "92.00" → length. */
export function calloutKind(callout: string, what = ""): CalloutKind {
  const c = callout.toUpperCase();
  if (/°|\bDEG\b/.test(c)) return "angle";
  if (/[Ø⌀∅]|\bDIA\b|\bDIAMETER\b/.test(c)) return "diameter";
  if (/(^|[^A-Z])S?R\s*\.?\d/.test(c)) return "radius";
  if (/\d/.test(c)) return /\b(ANGLE|DEGREES?)\b/i.test(what) ? "angle" : "length";
  return "other";
}

/** "4X Ø6" → 4; a callout with no count is one feature. */
export function calloutCount(callout: string): number {
  const m = /^\s*(\d+)\s*[xX×]/.exec(callout);
  return m ? Number(m[1]) : 1;
}

function statusOf(raw: string): ReportStatus {
  const s = raw.toLowerCase();
  if (s === "ok") return "match";
  if (s === "mismatch" || s === "missing") return "mismatch";
  if (s === "corrected" || s === "added" || s === "removed") return "corrected";
  return "unclear";
}

const BASIS_NOTE: Record<string, string> = {
  measured: "measured by the engine on its own build, not measured again here",
  parameter: "read by the engine from the script's parameter",
  derived: "derived by the engine from the script",
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * What the solid itself says about one callout.
 *   measured  at a known place — `value`, when given, is what the solid has there
 *   found     a face or an edge of the callout's radius exists on the solid
 *   absent    the row names faces that are not on the solid
 */
type Seen = { level: "measured" | "found" | "absent"; note: string; value?: number };

function seenOnSolid(c: EngineCallout, kind: CalloutKind, drawing: number | null, input: ReportInput): Seen | null {
  const { facts, metrics } = input;
  const at = c.at;
  if (at && kind !== "angle") {
    const AXIS = at.axis.toUpperCase();
    if (at.overall) {
      if (!metrics) return null;
      const extent = at.axis === "x" ? metrics.w : at.axis === "y" ? metrics.d : metrics.h;
      return { level: "measured", value: extent, note: `overall ${AXIS} extent of the solid: ${fmt(extent)}` };
    }
    if (typeof at.from === "number" && typeof at.to === "number") {
      if (!facts) return null;
      const face = (p: number) => facts.planes[at.axis].find((v) => Math.abs(v - p) <= FACT_TOLERANCE);
      const a = face(at.from), b = face(at.to);
      if (a === undefined || b === undefined) {
        return { level: "absent", note: `the engine names flat faces at ${AXIS} ${fmt(at.from)} and ${fmt(at.to)}; the solid has none at ${fmt(a === undefined ? at.from : at.to)}` };
      }
      return { level: "measured", value: Math.abs(b - a), note: `flat faces of the solid at ${AXIS} ${fmt(a)} and ${fmt(b)}: ${fmt(Math.abs(b - a))} apart` };
    }
  }
  if (kind === "angle" && drawing !== null && facts) {
    // A draft or taper is on the solid as faces that lean by that angle.
    const e = angleEvidence(facts, drawing);
    const flat = e.tilted.reduce((s, t) => s + t.count, 0);
    if (flat === 0 && e.cones === 0) return null;
    const from = [...new Set(e.tilted.map((t) => t.from.toUpperCase()))].join(" and ");
    const parts = [
      flat ? `${plural(flat, "flat face")} leaning ${fmt(drawing)}° from ${from}` : "",
      e.cones ? `${plural(e.cones, "conical face")} of that half-angle` : "",
    ].filter(Boolean);
    return { level: "found", note: `the solid has ${parts.join(", ")}` };
  }
  if ((kind === "radius" || kind === "diameter") && drawing !== null && facts) {
    const r = kind === "diameter" ? drawing / 2 : drawing;
    const e = radiusEvidence(facts, r, FACT_TOLERANCE);
    const parts = [
      e.cylinders ? plural(e.cylinders, "cylindrical face") : "",
      e.spheres ? plural(e.spheres, "spherical face") : "",
      e.cones ? plural(e.cones, "conical face") : "",
      e.circles ? plural(e.circles, "circular edge") : "",
    ].filter(Boolean);
    if (parts.length === 0) return null;
    const size = kind === "diameter" ? `Ø${fmt(drawing)}` : `R${fmt(drawing)}`;
    // A hole is counted: as many cylindrical faces as the callout says is a measurement of it.
    if (kind === "diameter" && e.cylinders === calloutCount(c.callout)) {
      return { level: "measured", note: `${plural(e.cylinders, "cylindrical face")} of ${size} on the solid — the callout's count` };
    }
    return { level: "found", note: `the solid has ${size}: ${parts.join(", ")}` };
  }
  return null;
}

function calloutRow(c: EngineCallout, i: number, input: ReportInput): ReportRow {
  const kind = calloutKind(c.callout, c.what);
  const unit = kind === "angle" ? "°" : kind === "other" ? "" : "mm";
  const drawingNum = num(c.drawing);
  const was = num(c.model);
  let model = c.model;
  let modelNum = was;
  let status = statusOf(c.status);
  let evidence: Evidence = "engine";
  let evidenceNote = BASIS_NOTE[String(c.basis ?? "").toLowerCase()] ?? "stated by the engine, not measured here";

  // The parameter that says this callout: what PARAMS holds now is what the model has.
  const label = c.parameter?.trim().toLowerCase();
  const def = label ? input.paramDefs.find((d) => d.label.trim().toLowerCase() === label) : undefined;
  // (a corrected row's `model` is the value BEFORE the correction: the script now holds the drawing's)
  const scriptValue = status === "corrected" ? drawingNum : modelNum;
  let paramNote: string | null = null;
  let edited = false;
  const then = def ? input.paramValuesThen?.[def.label] ?? def.defaultVal : null;
  if (def && then !== null && scriptValue !== null && same(then, scriptValue)) {
    const current = input.paramValues[def.label] ?? def.defaultVal;
    evidence = "parameter";
    paramNote = `PARAMS · ${def.label} = ${fmt(current)}`;
    if (!same(current, then)) {
      edited = true;
      model = current;
      modelNum = current;
      paramNote += ` (edited — it was ${fmt(then)} when compared)`;
      if (drawingNum !== null) status = same(current, drawingNum) ? "match" : "mismatch";
    }
    evidenceNote = paramNote;
  }

  // The engine's own two figures contradict its "ok".
  if (status === "match" && modelNum !== null && drawingNum !== null && plainlyOff(modelNum, drawingNum)) {
    status = "mismatch";
    evidenceNote = `reported as agreeing, but the two figures differ — ${evidenceNote}`;
  }

  // The solid itself, where it can speak.
  const seen = seenOnSolid(c, kind, drawingNum, input);
  const withParam = (note: string) => (paramNote ? `${note} · ${paramNote}` : note);
  const settled = status === "match" || status === "corrected";
  if (seen?.level === "measured" && seen.value !== undefined) {
    // A length measured where the row says it is: THAT is what the model has there. It can
    // turn an "ok" into a mismatch; it never turns the engine's mismatch into agreement.
    if (status !== "unclear") {
      if (drawingNum !== null && !same(seen.value, drawingNum)) {
        status = "mismatch"; model = seen.value; modelNum = seen.value;
      } else if (status !== "corrected") {
        model = seen.value; modelNum = seen.value;
      }
      evidence = "measured";
      evidenceNote = withParam(seen.note);
    }
  } else if (seen?.level === "measured" || seen?.level === "found") {
    if (settled) { evidence = seen.level; evidenceNote = withParam(seen.note); }
  } else if (seen?.level === "absent" && !edited && !input.stale) {
    // (after an edit the faces have moved: the row's place is of the earlier solid)
    if (settled) status = "unclear";
    evidenceNote = withParam(seen.note);
  }

  const corrected = status === "corrected";
  return {
    key: `c${i}`,
    callout: c.callout || "—",
    what: c.what,
    kind,
    drawing: c.drawing,
    model: corrected && was !== null && drawingNum !== null ? `${fmt(drawingNum)} (was ${fmt(was)})` : model,
    delta: !corrected && modelNum !== null && drawingNum !== null ? modelNum - drawingNum : null,
    unit,
    status,
    evidence,
    evidenceNote,
    parameter: c.parameter,
    at: c.at ?? null,
  };
}

function overallRows(input: ReportInput, massG: number | null): ReportRow[] {
  if (!input.metrics) return [];
  const label: Record<string, string> = { w: "Overall size along X", d: "Overall size along Y", h: "Overall size along Z", massG: "Weight" };
  return compareToTarget(input.metrics, input.target, massG).map((r) => ({
    key: `o-${r.key}`,
    callout: `${fmt(r.expected, r.unit === "g" ? 1 : 2)}${r.unit === "g" ? " g" : ""}`,
    what: label[r.key] ?? r.label,
    kind: "length" as const,
    drawing: r.expected,
    model: r.actual,
    delta: r.delta,
    unit: r.unit,
    status: r.ok ? "match" as const : "mismatch" as const,
    evidence: "measured" as const,
    evidenceNote: r.unit === "g" ? "volume of the solid × the material's density" : "bounding box of the solid on screen",
    parameter: null,
  }));
}

function verdictOf(rows: ReportRow[], kernelNotes: string[]): ReportVerdict {
  const count = (s: ReportStatus) => rows.filter((r) => r.status === s).length;
  const agreeing = rows.filter((r) => r.status === "match" || r.status === "corrected");
  const total = rows.length, mismatch = count("mismatch"), unclear = count("unclear");
  const built = kernelNotes.length;
  const dims = (n: number) => `${n} dimension${n === 1 ? "" : "s"}`;
  const headline =
    total === 0 ? (built ? `The kernel could not build ${plural(built, "feature")} as written` : "No drawing figures to compare with — the model's own measurements are below")
    : mismatch > 0 ? `${mismatch} of ${dims(total)} ${mismatch === 1 ? "does" : "do"} not match the drawing`
    : built > 0 ? `The dimensions match, but the kernel could not build ${plural(built, "feature")} as written`
    : unclear > 0 ? `${agreeing.length} of ${dims(total)} match the drawing · ${unclear} could not be settled`
    : total === 1 ? "The 1 dimension matches the drawing" : `All ${dims(total)} match the drawing`;
  return {
    total,
    match: count("match"),
    mismatch,
    corrected: count("corrected"),
    unclear,
    measured: agreeing.filter((r) => r.evidence === "measured").length,
    found: agreeing.filter((r) => r.evidence === "found").length,
    byParameter: agreeing.filter((r) => r.evidence === "parameter").length,
    byEngine: agreeing.filter((r) => r.evidence === "engine").length,
    ok: total === 0 && built === 0 ? null : mismatch === 0 && built === 0,
    headline,
  };
}

/** How the agreeing rows are known, in one line — under the verdict. */
export function verdictBreakdown(v: ReportVerdict): string {
  if (v.total === 0) return "Compare the model with its drawing to fill the table.";
  return [
    `${v.measured} measured on the solid`,
    v.found ? `${v.found} found on the solid` : "",
    `${v.byParameter} held by a parameter`,
    `${v.byEngine} stated by the engine`,
    v.corrected ? `${v.corrected} corrected` : "",
    v.unclear ? `${v.unclear} not settled` : "",
  ].filter(Boolean).join(" · ");
}

export function buildDimensionReport(input: ReportInput): DimensionReport {
  const kernelNotes = input.kernelNotes ?? [];
  const named = input.target?.material?.trim() || null;
  const knownKey = densityKeyFor(named);
  const densityKey = knownKey ?? DEFAULT_DENSITY_KEY;
  const density = DENSITIES[densityKey] ?? DENSITIES[DEFAULT_DENSITY_KEY]!;
  // Weight is only a statement about the part when the drawing names its material — and the app knows that
  // material. A named one it does not know is never weighed as the default (aluminium) and called a mismatch.
  const massG = input.metrics ? massGrams(input.metrics.volumeMm3, density.gPerCm3) : null;
  const overall = overallRows(input, named && knownKey ? massG : null);
  const callouts = (input.comparison?.callouts ?? []).map((c, i) => calloutRow(c, i, input));
  const kinds: Record<CalloutKind, number> = { radius: 0, diameter: 0, angle: 0, length: 0, other: 0 };
  for (const r of callouts) kinds[r.kind]++;
  const t = input.target;
  return {
    title: input.title?.trim() || t?.name || "Model",
    createdAt: input.now ?? Date.now(),
    drawing: {
      name: input.drawingName ?? null,
      pages: input.drawingPages ?? 0,
      partName: t?.name ?? null,
      size: { w: t?.w, d: t?.d, h: t?.h },
      massG: t?.massG ?? null,
      material: t?.material ?? null,
      source: t?.source ?? null,
      note: t?.note ?? null,
      calloutCount: callouts.length,
      kinds,
    },
    model: {
      metrics: input.metrics,
      massG,
      material: `${density.label} · ${density.gPerCm3} g/cm³${!named ? " (assumed — the drawing names no material)"
        : !knownKey ? ` (assumed — "${named}" is not a material this app knows, so the weight is not compared)` : ""}`,
      facts: input.facts,
      params: input.paramDefs.map((d) => {
        const value = input.paramValues[d.label] ?? d.defaultVal;
        return { label: d.label, value, defaultVal: d.defaultVal, edited: !same(value, d.defaultVal) };
      }),
      kernelNotes,
    },
    overall,
    callouts,
    verdict: verdictOf([...overall, ...callouts], kernelNotes),
    engine: input.comparison
      ? { kind: input.comparisonKind ?? "build", summary: input.comparison.summary, changed: input.comparison.changed, at: input.comparisonAt ?? null }
      : null,
    stale: input.stale === true,
  };
}

/**
 * How many rows of a comparison need attention — the top bar's flag. Nothing is measured for
 * it (that waits for the window to be opened), but PARAMS is read: a parameter edited away
 * from the drawing's value counts the moment it is edited.
 */
export function attentionCount(
  comparison: EngineComparison | null | undefined,
  kernelNotes: string[] = [],
  params?: { defs: ParamDef[]; values: ParamValues; then?: ParamValues },
): number {
  const input: ReportInput = {
    metrics: null, target: null, facts: null,
    paramDefs: params?.defs ?? [], paramValues: params?.values ?? {}, paramValuesThen: params?.then,
  };
  const rows = (comparison?.callouts ?? []).map((c, i) => calloutRow(c, i, input));
  return rows.filter((r) => r.status === "mismatch").length + kernelNotes.length;
}

/* ─── The report as files ─────────────────────────────────────────────────── */

export const STATUS_LABEL: Record<ReportStatus, string> = {
  match: "Match", mismatch: "MISMATCH", corrected: "Corrected", unclear: "Not settled",
};
export const EVIDENCE_LABEL: Record<Evidence, string> = {
  measured: "Measured", found: "On the solid", parameter: "Parameter", engine: "Engine",
};
/** What the four words mean — under the table, and at the foot of the printed report. */
export const LEGEND: Array<[string, string]> = [
  ["Measured", "read off the built solid by the geometry kernel at a known place: its overall size, the distance between two of its flat faces, a hole in the callout's count."],
  ["On the solid", "the kernel finds a face or an edge of that radius on the solid; it does not say where on the part."],
  ["Parameter", "the value the script's parameter holds now."],
  ["Engine", "stated by the ARC engine from its reading of the drawing, not confirmed by a measurement here."],
];
export const TOLERANCE_NOTE = `Agreement is within ${SAME} mm; overall size within ±${DEFAULT_TOLERANCE.mm} mm or ±${DEFAULT_TOLERANCE.pct} %.`;

/** A difference with its sign; one that rounds to nothing is +0.00, never -0.00. */
export const signed = (n: number): string => {
  const v = Math.abs(n) < 0.005 ? 0 : n;
  return `${v >= 0 ? "+" : ""}${fmt(v)}`;
};

function csvCell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Every compared row, for a spreadsheet. */
export function reportToCsv(r: DimensionReport): string {
  const head = ["#", "Callout", "What it dimensions", "Drawing", "Model", "Difference", "Unit", "Result", "Checked by", "Evidence", "Parameter"];
  const rows = [...r.overall, ...r.callouts].map((row, i) => [
    String(i + 1), row.callout, row.what,
    row.drawing === null ? "" : String(typeof row.drawing === "number" ? fmt(row.drawing) : row.drawing),
    row.model === null ? "" : String(typeof row.model === "number" ? fmt(row.model) : row.model),
    row.delta === null ? "" : signed(row.delta),
    row.unit, STATUS_LABEL[row.status], EVIDENCE_LABEL[row.evidence], row.evidenceNote, row.parameter ?? "",
  ]);
  return [head, ...rows].map((line) => line.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
