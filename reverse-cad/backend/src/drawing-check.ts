/**
 * A drawing check: the model on screen, as its script, is held against a 2D drawing by the
 * ARC engine — callout by callout — and corrected where the two differ.
 *
 * This is how a model that cannot be edited by hand is put right: a part that came in as a
 * STEP is first read into a script with parameters (/api/import/step-script), and a 2D → 3D
 * build that turned out wrong already is one. Either way the engine is not asked to build
 * the part again; it is asked what the drawing says that the model does not.
 *
 * The request travels like any other ARC request (/api/mcp-request, kind "drawing-check").
 * Two files lie beside the uploaded drawing for the run:
 *   <stem>-model.dsl    the model's script as it stood when the check was asked for
 *   <stem>-check.json   what the engine found — it writes this; the app shows it in the chat
 * (mcp-worker.ts composes the task; this module is the files.)
 *
 * The same table is what the app's REPORT button shows, and it has two more sources:
 *   <stem>-report.json  written by a 2D → 3D BUILD before its push: every callout of the
 *                       drawing against the model the run is about to show. It travels to the
 *                       browser with that push (POST /api/preview) and is filed in the
 *                       reference library beside the model (report.json).
 *   reportOnly          a drawing check that compares and changes nothing ("compare with the
 *                       drawing" in the report window): rows are ok / mismatch / missing.
 */
import * as fs from "fs";

/** A script longer than this is not a model anybody checks against one drawing. */
export const MAX_CHECK_MODEL_CHARS = 400_000;

/** One callout of the drawing, held against the model. */
export type DrawingCheckRow = {
  callout: string;
  what: string;
  /** The label of the parameter that says this callout, if one does. */
  parameter: string | null;
  model: number | string | null;
  drawing: number | string | null;
  /** ok · mismatch · missing · corrected · added · removed · unclear */
  status: string;
  /** How the engine knows the model's value: measured · parameter · derived (absent when it did not say). */
  basis?: string;
  /**
   * Where on the solid a length can be measured — between two of its flat faces (their positions
   * along `axis`, as build-cli --measure prints them), or its whole extent along `axis`. The app
   * measures the row there itself.
   */
  at?: { axis: "x" | "y" | "z"; overall?: boolean; from?: number; to?: number };
};

/**
 * The part the table is of — its name (the drawing's title block) and overall size in mm
 * (w = X, d = Y, h = Z), as POST /api/preview/target takes them. A 2D → 3D build writes it into
 * its report so that the model is named and sized even when that separate call does not happen.
 */
export type ReportPart = { name?: string; w?: number; d?: number; h?: number; massG?: number; material?: string; source?: string; note?: string };

export type DrawingCheck = {
  changed: boolean; summary: string; callouts: DrawingCheckRow[]; part?: ReportPart;
  /** The drawing sheets kept with a stored part, as URLs the app can show (added by the backend on a push). */
  sheets?: Array<{ name: string; url: string }>;
};

const STATUSES = ["ok", "mismatch", "missing", "corrected", "added", "removed", "unclear"];
const BASES = ["measured", "parameter", "derived"];

/** Where a check's two files lie, given the first page of its drawing as it was saved (…-p1.png). */
export function checkFiles(imagePath: string): { modelPath: string; checkPath: string } {
  const stem = imagePath.replace(/-p1\.[A-Za-z0-9]+$/, "").replace(/\.[A-Za-z0-9]+$/, "");
  return { modelPath: `${stem}-model.dsl`, checkPath: `${stem}-check.json` };
}

/** Where a 2D → 3D build writes its dimension report, beside the drawing it was given. */
export function reportFile(imagePath: string): string {
  return checkFiles(imagePath).checkPath.replace(/-check\.json$/, "-report.json");
}

/** Saves the model's script for the run. A report left over from an earlier check of the same drawing is cleared. */
export function saveCheckModel(imagePath: string, modelDsl: string): { modelPath: string; checkPath: string } {
  const files = checkFiles(imagePath);
  fs.writeFileSync(files.modelPath, modelDsl, "utf8");
  try { fs.writeFileSync(files.checkPath, "", "utf8"); } catch { /* the run writes it */ }
  return files;
}

/** Numbers finite and ≥ 0, strings trimmed — the same rules as a preview target. Undefined when nothing usable is there. */
function parsePart(raw: unknown): ReportPart | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const b = raw as Record<string, unknown>;
  const out: ReportPart = {};
  for (const k of ["w", "d", "h", "massG"] as const) {
    if (typeof b[k] === "number" && Number.isFinite(b[k]) && (b[k] as number) >= 0) out[k] = b[k] as number;
  }
  for (const k of ["name", "material", "source", "note"] as const) {
    if (typeof b[k] === "string" && (b[k] as string).trim()) out[k] = (b[k] as string).trim().slice(0, k === "name" ? 80 : 200);
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * A comparison as it came from the engine (or with a push), cleaned up for the app: null if
 * it is not the table that was asked for.
 */
export function parseDrawingCheck(raw: unknown): DrawingCheck | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as { changed?: unknown; summary?: unknown; callouts?: unknown; part?: unknown };
  if (!Array.isArray(r.callouts)) return null;
  const value = (v: unknown): number | string | null =>
    typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() ? v.slice(0, 60) : null;
  const callouts = r.callouts.slice(0, 200).map((c) => {
    const o = (typeof c === "object" && c !== null ? c : {}) as Record<string, unknown>;
    const status = String(o.status ?? "").toLowerCase();
    const basis = String(o.basis ?? "").toLowerCase();
    const row: DrawingCheckRow = {
      callout: String(o.callout ?? "").slice(0, 80),
      what: String(o.what ?? "").slice(0, 240),
      parameter: typeof o.parameter === "string" && o.parameter.trim() ? o.parameter.slice(0, 80) : null,
      model: value(o.model),
      drawing: value(o.drawing),
      // (a status nobody defined is not passed off as agreement)
      status: STATUSES.includes(status) ? status : "unclear",
    };
    if (BASES.includes(basis)) row.basis = basis;
    const at = (typeof o.at === "object" && o.at !== null ? o.at : null) as Record<string, unknown> | null;
    const axis = String(at?.axis ?? "").toLowerCase();
    if (at && (axis === "x" || axis === "y" || axis === "z")) {
      if (at.overall === true) row.at = { axis, overall: true };
      else if (typeof at.from === "number" && Number.isFinite(at.from) && typeof at.to === "number" && Number.isFinite(at.to)) row.at = { axis, from: at.from, to: at.to };
    }
    return row;
  });
  const part = parsePart(r.part);
  return { changed: r.changed === true, summary: String(r.summary ?? "").slice(0, 600), callouts, ...(part ? { part } : {}) };
}

/**
 * Why a 2D → 3D run's push must wait — or null when it may go.
 *
 * The run accounts for every callout of its drawing before it pushes (the report at
 * `reportPath`). A model is not shown while that account is missing, or while it says a
 * callout of the drawing was LEFT OUT: the user's rule (2026-10-12) is the same exact model
 * as the drawing, and a run that knows it skipped the draft angle has not finished. What the
 * kernel truly cannot build goes through as a "mismatch" row that says why.
 */
export function pushRefusal(report: DrawingCheck | null, reportPath: string | undefined): string | null {
  if (!reportPath) return null;
  if (!report) {
    return `Not pushed: the dimension report is not written yet, or is not the JSON table that was asked for. `
      + `Write it to ${reportPath} first (step 4a of your task: one row per callout of the drawing), then push again`;
  }
  const missing = report.callouts.filter((c) => c.status === "missing");
  if (missing.length === 0) return null;
  const list = missing.slice(0, 6).map((c) => `${c.callout}${c.what ? ` (${c.what.slice(0, 70)})` : ""}`).join("; ");
  return `Not pushed: your dimension report lists ${missing.length} callout${missing.length === 1 ? "" : "s"} of the drawing as MISSING from the model — `
    + `${list}${missing.length > 6 ? "; and more" : ""}. The model must be what the drawing shows. Build ${missing.length === 1 ? "it" : "them"} `
    + `(a draft angle is draft(shape, { angle, direction, neutral }); a logo is its outline in boxes and rings), run build-cli again, `
    + `correct the report, then push. Only where the kernel truly cannot build a feature: set that row to "mismatch" and say exactly why in "what"`;
}

/**
 * What a check wrote, cleaned up for the app: null until it exists, and null if it is not
 * the JSON that was asked for (the chat then says there is no report, not a wrong one).
 */
export function readDrawingCheck(file: string | undefined): DrawingCheck | null {
  if (!file) return null;
  try {
    const size = fs.statSync(file).size;
    if (size < 2 || size > 400_000) return null;
    return parseDrawingCheck(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    return null;
  }
}
