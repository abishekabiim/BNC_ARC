/**
 * Real B-Rep geometry analysis for curated reference STEP files.
 *
 * step-parser.ts extracts lightweight *text* metadata (product names, face
 * counts, a rough overall bounding box from CARTESIAN_POINT scanning). This
 * module goes further: it actually loads the STEP file into OpenCascade and
 * walks its solid bodies, so the AI is grounded in the reference's real
 * sub-part sizes and layout instead of a single guessed bounding box.
 *
 * Results are cached per-file (geometry-cache.json next to the STEP file) —
 * OCCT parsing a multi-MB STEP file takes real time, so this should only
 * happen once per reference file, not once per generation request.
 */

import * as fs from "fs";
import * as path from "path";
import { loadOcctNode } from "./kernel/load-node";
import { OcctNodeOps } from "./kernel/occt-node-ops";

export interface StepGeometrySummary {
  overall: { w: number; d: number; h: number };
  solidCount: number;
  /** Largest solids first, capped — a reference file can have hundreds of tiny fasteners. */
  solids: Array<{ size: { w: number; d: number; h: number }; center: { x: number; y: number; z: number } }>;
}

const CACHE_FILE = "geometry-cache.json";
// Kept modest — this text is prepended to every generation prompt, and small
// providers (e.g. Groq's free tier) pre-check total tokens (prompt + max
// completion) against a hard cap before generating at all. A verbose summary
// steals budget a complex multi-part model (a full bike, an engine) badly
// needs for its own CadQuery code, causing truncated/invalid output.
const MAX_SOLIDS_REPORTED = 6;

function loadCache(cacheFile: string): Record<string, StepGeometrySummary> {
  try {
    return JSON.parse(fs.readFileSync(cacheFile, "utf8"));
  } catch {
    return {};
  }
}

/**
 * Analyze a reference STEP file's real geometry. Returns null on any failure
 * (malformed file, OCCT error) — callers should fall back to text-only
 * metadata rather than failing the whole generation request.
 */
export async function analyzeReferenceGeometry(stepFilePath: string): Promise<StepGeometrySummary | null> {
  const cacheFile = path.join(path.dirname(stepFilePath), CACHE_FILE);
  const cacheKey = path.basename(stepFilePath);

  const cache = loadCache(cacheFile);
  if (cache[cacheKey]) return cache[cacheKey];

  let ops: OcctNodeOps | undefined;
  try {
    const oc = await loadOcctNode();
    ops = new OcctNodeOps(oc);

    const bytes = fs.readFileSync(stepFilePath);
    const shape = ops.readSTEP(bytes);

    const overall = ops.boundingBoxOf(shape);
    const solids = ops.analyzeSolids(shape);
    solids.sort((a, b) => b.size.w * b.size.d * b.size.h - a.size.w * a.size.d * a.size.h);

    const summary: StepGeometrySummary = {
      overall,
      solidCount: solids.length,
      solids: solids.slice(0, MAX_SOLIDS_REPORTED).map(({ size, center }) => ({ size, center })),
    };

    cache[cacheKey] = summary;
    try {
      fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2));
    } catch {
      // non-fatal — just means we re-analyze next time
    }
    return summary;
  } catch (err) {
    console.warn(`[step-geometry] analysis failed for ${stepFilePath}: ${(err as Error).message}`);
    return null;
  } finally {
    ops?.dispose();
  }
}

/** Round to whole mm — sub-mm precision isn't meaningful for LLM grounding and wastes tokens. */
function r(n: number): number {
  return Math.round(n);
}

/**
 * Format a geometry summary as a compact text block for the LLM prompt. Kept
 * terse (whole-mm rounding, few words) — see MAX_SOLIDS_REPORTED for why.
 */
export function formatGeometrySummary(category: string, summary: StepGeometrySummary): string {
  const lines: string[] = [];
  const { overall, solidCount, solids } = summary;

  lines.push(`Measured reference for "${category}" (mm, real STEP file — use as ground truth, not a guess):`);
  lines.push(`overall ${r(overall.w)}×${r(overall.d)}×${r(overall.h)} (X×Y×Z), ${solidCount} solid bodies` +
    (solidCount > solids.length ? `, ${solids.length} largest shown` : "") + ":");
  for (const s of solids) {
    lines.push(`  ${r(s.size.w)}×${r(s.size.d)}×${r(s.size.h)} @ (${r(s.center.x)}, ${r(s.center.y)}, ${r(s.center.z)})`);
  }
  lines.push("Match these sizes/positions; use loops or _make_wheel/_tube_xz for repeated parts, never union(a,b,c,...).");

  return lines.join("\n");
}
