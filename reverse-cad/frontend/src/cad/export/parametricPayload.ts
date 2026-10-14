/**
 * Payload for the Parametric (fully constrained sketches) FCStd export.
 *
 * The backend rebuilds the model inside the BNC CAD / FreeCAD kernel as sketch-driven
 * features. It can express most of the DSL with a sketch (box, cylinder, cone, sphere,
 * extrude, revolve, loft, patterns, booleans, holes, slots, pockets). Fillets, chamfers,
 * helices and ring sweeps become real features too, and are sent WITH their exact
 * geometry (STEP of that sub-tree) so the converter can check each one against it. A
 * fillet on chosen edges travels with its regions (`within`, `also`): the converter
 * builds them only to ask which edges lie in them.
 * Anything it cannot express — a shell, a spline loft, a general sweep — is sent only as
 * that exact geometry: the exported model is still exact and just that one feature
 * stays non-parametric.
 *
 * Shared by the app (browser kernel) and by mcp-server/src/parametric-cli.ts (node kernel).
 */
import type { CadNode, SketchDef } from "../dsl";

export interface ParametricBody { name: string; color?: string; node: unknown }

export interface ParametricPayload {
  name: string;
  /** The feature tree per body, or null to recognise features from `step` alone. */
  bodies: ParametricBody[] | null;
  /** rawId → base64 STEP of a sub-tree, in that sub-tree's own frame. */
  raws: Record<string, string>;
  /** base64 STEP of the whole model: the reference the result is verified against. */
  step: string | null;
}

/** Node types the converter always turns into sketch-driven features (or folds away). */
const NATIVE = new Set([
  "box", "cylinder", "sphere", "color", "union", "subtract", "intersect",
  "translate", "rotate", "scale", "mirror", "linearPattern", "circularPattern",
]);
/** Sketch-carrying leaves: native as long as every sketch segment is a line, arc, circle, rect or polygon. */
const SKETCH_LEAVES = new Set(["extrude", "revolve", "loft"]);
/**
 * Features that are an exact recipe of primitives and booleans (evaluate.ts builds them that way):
 * the converter writes the same recipe out as sketch-driven cuts, so they need no exact geometry.
 */
const RECIPES = new Set(["hole", "slot", "arcSlot", "counterbore", "countersink"]);
/**
 * Types the converter can often express — a torus sweep, a fillet as a real Fillet feature on the
 * parametric parent: send the node AND its exact geometry, which it checks its result against.
 */
const MAYBE = new Set(["sweep", "fillet", "chamfer", "helix"]);

const SIMPLE_SEGMENTS = new Set(["line", "arc", "circle", "rect", "polygon"]);

function sketchIsSimple(sd: SketchDef | undefined): boolean {
  return !!sd && sd.segments.every((s) => SIMPLE_SEGMENTS.has(s.kind));
}

function sketchLeafIsNative(node: CadNode): boolean {
  if (node.type === "extrude" || node.type === "revolve") return sketchIsSimple(node.sketch);
  if (node.type === "loft") return !node.guides?.length && node.sketches.every(sketchIsSimple);
  return false;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const g = globalThis as { Buffer?: { from(b: Uint8Array): { toString(enc: string): string } } };
  if (g.Buffer) return g.Buffer.from(bytes).toString("base64");
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

/**
 * Walk the bodies and attach exact geometry to every sub-tree the converter may not be
 * able to express. `exportStep` builds one sub-tree with the caller's OCCT kernel.
 */
export function buildParametricBodies(
  bodies: Array<{ name: string; color?: string; node: CadNode }>,
  exportStep: (node: CadNode) => Uint8Array,
): { bodies: ParametricBody[]; raws: Record<string, string>; rawCount: number } {
  const raws: Record<string, string> = {};
  let next = 1;

  const attach = (node: CadNode): number | undefined => {
    try {
      const id = next++;
      raws[String(id)] = bytesToBase64(exportStep(node));
      return id;
    } catch {
      return undefined; // the converter reports the feature it could not carry over
    }
  };

  const walk = (node: CadNode): unknown => {
    if (NATIVE.has(node.type)) {
      const n = node as CadNode & { a?: CadNode; b?: CadNode; child?: CadNode };
      const out: Record<string, unknown> = { ...n };
      if (n.a) out.a = walk(n.a);
      if (n.b) out.b = walk(n.b);
      if (n.child) out.child = walk(n.child);
      return out;
    }
    if (SKETCH_LEAVES.has(node.type) && sketchLeafIsNative(node)) return node;
    if (RECIPES.has(node.type) || (node.type === "pocket" && sketchIsSimple(node.sketch))) {
      const n = node as CadNode & { child: CadNode };
      return { ...n, child: walk(n.child) };
    }
    if (node.type === "boss" && !node.filletRadius) return node;
    if (MAYBE.has(node.type)) {
      const n = node as CadNode & { child?: CadNode };
      return n.child ? { ...n, child: walk(n.child), rawId: attach(node) } : { ...n, rawId: attach(node) };
    }
    // No sketch-based equivalent: keep only what identifies it, plus its exact geometry.
    return { type: node.type, rawId: attach(node) };
  };

  const out = bodies.map((b) => ({ name: b.name, color: b.color, node: walk(b.node) }));
  return { bodies: out, raws, rawCount: Object.keys(raws).length };
}

/** Report returned by POST /api/export/parametric (the fields the UI reads). */
export interface ParametricReport {
  ok: boolean;
  source?: string;
  /** How the model tree is written: PartDesign bodies (Pad, Pocket, Revolution …) or Part-workbench features. */
  format?: "PartDesign" | "Part";
  kernel?: string;
  error?: string;
  valid?: boolean;
  /** Every feature computed and every body has a shape. */
  computed?: boolean;
  /** exact · explained (differs for a stated reason) · differs · unverified · failed */
  match?: "exact" | "explained" | "differs" | "unverified" | "failed";
  match_reasons?: string[];
  /**
   * True of the result without being a difference in the part: hidden cracks inside the model
   * (faces lying on each other, no material between) that the features were drawn without.
   */
  notes?: string[];
  /**
   * The modelling standard the file was written to (a team's skill file, or the default): what
   * of it was applied, what the file does not meet, and what could not be done.
   */
  standards?: {
    name?: string; version?: string | null; applied?: string[]; violations?: string[]; notes?: string[];
    met?: boolean; source?: "default" | "loaded";
  };
  reference_valid?: boolean | null;
  /** STEP source only: how much of the volume ended up sketch-driven rather than fixed geometry. */
  parametric_volume_pct?: number | null;
  failed_features?: string[];
  area_deviation_pct?: number | null;
  volume_mm3?: number;
  reference_volume_mm3?: number;
  volume_deviation_pct?: number | null;
  mismatch_volume_mm3?: number;
  warnings?: string[];
  seconds?: number;
  stats?: {
    sketches: number;
    fully_constrained: number;
    all_fully_constrained: boolean;
    constraints: number;
    dimensions: number;
    extrusions: number;
    revolutions: number;
    lofts: number;
    booleans: number;
    helices?: number;
    blends?: number;
    blends_left_out?: number;
    arcs_recovered?: number;
    raw_leaves: number;
    raw_kinds?: string[];
    merged_coaxial: number;
    under_constrained: Array<{ sketch: string; dof: number }>;
    /** The PartDesign features the file is written with (the counts above are the model's own). */
    bodies?: number;
    helper_bodies?: number;
    pads?: number;
    pockets?: number;
    pd_revolutions?: number;
    grooves?: number;
    pd_lofts?: number;
    pd_helices?: number;
    pd_fillets?: number;
    pd_chamfers?: number;
    pd_booleans?: number;
    /** PolarPattern features: one slot / hole / boss repeated round an axis instead of drawn N times. */
    pd_patterns?: number;
    /** One free-form body minus another (a shell's outside minus its cavity), joined by a Part Cut. */
    part_cuts?: number;
    /** Blends whose sizes meet at a corner, each written as ONE Part Fillet / Chamfer: [kind, size, size …]. */
    mixed_blends?: Array<Array<string | number>>;
    /** Free-form pieces of an imported solid, rebuilt as lofts through sketches of their sections (closed splines). */
    section_lofts?: number;
    spline_sketches?: number;
    /** Cracks inside an imported solid that its outline was drawn without, and the area of their faces. */
    cracks_closed?: number;
    crack_area?: number;
    /** Bodies PartDesign could not reproduce: written as Part-workbench features instead. */
    part_workbench_bodies?: number;
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "1 PartDesign body (2 pads, 3 pockets, 1 fillet)" — what the model tree of the file holds. */
function partDesignFeatures(s: NonNullable<ParametricReport["stats"]>): string | null {
  if (!s.bodies) return null;
  const kinds: Array<[number | undefined, string, string?]> = [
    [s.pads, "pad"], [s.pockets, "pocket"], [s.pd_revolutions, "revolution"], [s.grooves, "groove"],
    [s.pd_lofts, "loft"], [s.pd_helices, "helix", "helices"], [s.pd_fillets, "fillet"],
    [s.pd_chamfers, "chamfer"], [s.pd_patterns, "polar pattern"], [s.pd_booleans, "boolean"],
  ];
  const list = kinds.filter(([n]) => !!n).map(([n, one, many]) => plural(n as number, one, many));
  // (a part written as its body minus a cut-out body is two bodies: the cut-out's features are in the list)
  const bodies = s.bodies + (s.part_cuts ? s.helper_bodies ?? 0 : 0);
  return plural(bodies, "PartDesign body", "PartDesign bodies") + (list.length ? ` (${list.join(", ")})` : "");
}

/**
 * What the file's modelling standard came to. A violation is always said; what was applied
 * only for a standard the team loaded (the default is how the converter behaves anyway).
 */
function standardsVerdict(r: ParametricReport): string {
  const s = r.standards;
  if (!s) return "";
  const which = `"${s.name ?? "standard"}"${s.version ? ` v${s.version}` : ""}`;
  if (s.violations?.length) return ` Does NOT meet the standard ${which}: ${s.violations.join("; ")}.`;
  if (s.source !== "loaded") return "";
  const applied = s.applied?.length ? `: ${s.applied.join(", ")}` : "";
  const notes = s.notes?.length ? ` (${s.notes.join("; ")})` : "";
  return ` Written to the standard ${which}${applied}${notes}.`;
}

/**
 * A parametric download is parametric or it is not a download (the user's rule, 2026-10-12: "if
 * user convert to parametric it only should download in parametric only"). -> null when every
 * piece of the file is driven by a sketch; otherwise why the file is not handed over.
 */
export function notParametric(r: ParametricReport): string | null {
  const s = r.stats;
  if (!s) return null;                                  // (an older backend that says nothing: its file is taken as it is)
  if (s.sketches === 0) {
    return "Not downloaded: nothing in this part could be written as a sketch-driven feature, so the file would hold " +
      "fixed geometry only - not a parametric model." + (r.error ? ` (${r.error})` : "");
  }
  if (s.raw_leaves > 0) {
    const share = typeof r.parametric_volume_pct === "number" ? ` (${r.parametric_volume_pct.toFixed(1)}% of the volume is sketch-driven)` : "";
    return `Not downloaded: ${plural(s.raw_leaves, "piece")} of this part could only be kept as fixed geometry${share}, ` +
      "so the file would not be fully parametric.";
  }
  return null;
}

/**
 * One line for the status bar. It says what was checked and what was not: a file whose
 * features did not compute, or that differs from the model, is never reported as a match.
 */
export function summariseParametricReport(r: ParametricReport): string {
  const s = r.stats;
  if (!s) return "Parametric FCStd exported.";
  // A model whose own feature tree does not compute in the CAD kernel is read from its solid, like a STEP.
  const treeFailed = r.source?.includes("feature tree does not compute") ?? false;
  if (s.sketches === 0) {
    // A shape that is neither turned nor prismatic: nothing to drive with a sketch.
    return `FCStd written, but NOT parametric: ${plural(s.raw_leaves, "solid")} kept as fixed geometry ` +
      "(no extruded or turned feature could be read out of it — free-form surfaces, for instance). " +
      (treeFailed
        ? "This model's feature tree does not compute in the CAD kernel, so its solid was read instead."
        : "A model built in ARC exports its full feature tree.");
  }
  const parts = [
    plural(s.sketches, "sketch", "sketches"),
    s.all_fully_constrained
      ? "all fully constrained (0 degrees of freedom)"
      : `${s.fully_constrained} of ${s.sketches} fully constrained`,
    plural(s.dimensions, "driving dimension"),
  ];
  const partDesign = partDesignFeatures(s);
  if (partDesign) parts.unshift(partDesign);
  else if (s.blends) parts.push(`${plural(s.blends, "fillet/chamfer feature")}`);
  if (s.part_workbench_bodies) {
    parts.push(`${plural(s.part_workbench_bodies, "body", "bodies")} written as Part features (PartDesign could not reproduce ${s.part_workbench_bodies === 1 ? "it" : "them"})`);
  }
  if (s.raw_leaves > 0) {
    // For a STEP file the share of the part that IS sketch-driven says more than a piece count.
    const share = typeof r.parametric_volume_pct === "number"
      ? ` (${r.parametric_volume_pct >= 99.95 ? "over 99.9" : r.parametric_volume_pct.toFixed(1)}% of the volume is sketch-driven)`
      : "";
    parts.push(`${plural(s.raw_leaves, "piece")} kept as fixed geometry${share}`);
  }

  const dev = typeof r.volume_deviation_pct === "number" ? r.volume_deviation_pct : null;
  const why = r.match_reasons?.length ? ` (${r.match_reasons.join("; ")})` : "";
  const fromStep = (r.source?.startsWith("STEP") ?? false) && !treeFailed;
  const original = fromStep ? "the STEP file" : "the model";
  let verdict: string;
  if (r.match === "failed" || r.computed === false) {
    const n = r.failed_features?.length ?? 0;
    verdict = `NOT verified — ${n > 0 ? plural(n, "feature") : "some features"} failed to compute in the CAD kernel`;
  } else if (dev === null) {
    verdict = "not compared with the model (no reference geometry)";
  } else if (r.match === "exact") {
    verdict = `geometry matches ${original}`;
  } else if (r.match === "explained") {
    verdict = `volume within ${dev.toFixed(3)}% of ${original}${why}`;
  } else {
    verdict = `volume DIFFERS from ${original} by ${dev.toFixed(3)}%${why}`;
  }
  const head = r.match === "failed" || r.computed === false
    ? "Parametric FCStd written with problems"
    : fromStep ? "STEP converted to parametric FCStd"
    : treeFailed ? "Parametric FCStd exported (features read from the model's solid — its feature tree does not compute in the CAD kernel)"
    : "Parametric FCStd exported";
  const notes = r.notes?.length ? ` ${r.notes.join(". ")}.` : "";
  return `${head}: ${parts.join(", ")}; ${verdict}.${notes}${standardsVerdict(r)}`;
}
