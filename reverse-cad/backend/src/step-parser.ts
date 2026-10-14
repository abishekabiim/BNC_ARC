/**
 * STEP (ISO 10303-21) and STL reference file parser.
 *
 * Reads CAD files from {category}/cad/ folders and extracts lightweight
 * metadata (product name, schema, face count, units) that the AI uses
 * as geometric grounding during DSL generation. Results are cached in
 * {category}/cad/cad-metadata.json to avoid re-parsing on every request.
 */

import * as fs from "fs";
import * as path from "path";

export interface CadFileMetadata {
  filename: string;
  format: "step" | "stl";
  productName?: string;
  subComponents?: string[];    // additional PRODUCT names (sub-parts)
  schema?: string;
  entityCount?: number;
  faceCount?: number;
  shellCount?: number;
  triangleCount?: number;
  units?: string;
  /** Approximate bounding box in mm (from CARTESIAN_POINT scan) */
  sizeApprox?: { w: number; d: number; h: number };
  fileSizeKb: number;
}

export interface CadCategoryContext {
  category: string;
  stepFiles: CadFileMetadata[];
  stlFiles: CadFileMetadata[];
}

const STEP_EXTS = new Set([".step", ".stp"]);
const STL_EXTS = new Set([".stl"]);
const METADATA_CACHE_FILE = "cad-metadata.json";
// Reference STEP files can be enormous (200+ MB full assemblies). Reading one
// fully into a JS string — then running several regex scans across it — blocks
// the event loop and can exhaust memory. Cap how much is actually read/scanned:
// product names, schema, and unit markers all appear early in a STEP file, so a
// bounded prefix captures the useful metadata without the cost of the whole
// file. Matches the existing sizeApprox cutoff below, so files under this size
// see no behavior change at all.
const MAX_SCAN_BYTES = 20 * 1024 * 1024;

/** Read up to `maxBytes` from the start of a file — avoids loading huge files fully into memory. */
function readBounded(filePath: string, maxBytes: number): string {
  const size = fs.statSync(filePath).size;
  if (size <= maxBytes) return fs.readFileSync(filePath, "utf8");
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(maxBytes);
    fs.readSync(fd, buf, 0, maxBytes, 0);
    return buf.toString("utf8");
  } finally {
    fs.closeSync(fd);
  }
}

/** Generic/noise names that aren't useful as component labels. */
const GENERIC_NAMES = new Set([
  "assembly", "part", "solid", "shape", "model", "object", "body",
  "pad", "cut", "pocket", "extrude", "revolve", "fillet", "chamfer",
  "1", "2", "3", "component", "feature", "product",
]);

function isUsefulName(name: string): boolean {
  const n = name.toLowerCase().trim();
  if (n.length <= 1) return false;
  if (GENERIC_NAMES.has(n)) return false;
  if (/^(pad|cut|body|part)\d*$/i.test(n)) return false;
  // Reject CAD tool version strings ("Open CASCADE STEP translator 7.4 1")
  if (/open\s*cascade|step\s*translator|spatial\s*interop/i.test(n)) return false;
  return true;
}

/** Estimate bounding box in mm from CARTESIAN_POINT entities.
 *
 * FreeCAD exports many shapes as revolved profiles: all CARTESIAN_POINT values
 * sit in the XZ plane (Y≈0). In that case the 3D diameter is 2×max(X).
 * We detect this and report the actual 3D footprint instead of the profile.
 */
function extractBoundingBox(content: string): { w: number; d: number; h: number } | undefined {
  const ptRe = /CARTESIAN_POINT\s*\(\s*'[^']*'\s*,\s*\(\s*([-\d.e+]+)\s*,\s*([-\d.e+]+)\s*,\s*([-\d.e+]+)\s*\)/gi;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let count = 0, ySignificant = 0;
  let m: RegExpExecArray | null;
  while ((m = ptRe.exec(content)) !== null && count < 3000) {
    const x = parseFloat(m[1]!), y = parseFloat(m[2]!), z = parseFloat(m[3]!);
    if (!isFinite(x) || !isFinite(y) || !isFinite(z)) continue;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    if (Math.abs(y) > 0.01) ySignificant++;
    count++;
  }
  if (count < 4 || !isFinite(minX)) return undefined;

  const xRange = maxX - minX;
  const yRange = maxY - minY;
  const zRange = maxZ - minZ;

  // Revolved geometry: Y range negligible, X range is the profile radius.
  // The actual 3D part is a cylinder-ish shape with diameter = 2 × max(|X|).
  const isRevolved = ySignificant < 2 && yRange < 0.1 && xRange > 0.1;
  if (isRevolved) {
    const diameter = Math.round(Math.max(Math.abs(maxX), Math.abs(minX)) * 2 * 10) / 10;
    const h = Math.round(zRange * 10) / 10;
    if (diameter <= 0 || h <= 0) return undefined;
    return { w: diameter, d: diameter, h };
  }

  const w = Math.round(xRange * 10) / 10;
  const d = Math.round(yRange * 10) / 10;
  const h = Math.round(zRange * 10) / 10;
  if (w <= 0 || d <= 0 || h <= 0) return undefined;
  return { w, d, h };
}

function parseStepFile(filePath: string): CadFileMetadata {
  const filename = path.basename(filePath);
  const fileSizeKb = Math.round(fs.statSync(filePath).size / 1024);
  const content = readBounded(filePath, MAX_SCAN_BYTES);

  // All PRODUCT names (sub-components and root)
  const allProductNames: string[] = [];
  const productRe = /PRODUCT\s*\(\s*'([^']{1,120})'/gi;
  let pm: RegExpExecArray | null;
  while ((pm = productRe.exec(content)) !== null) {
    const raw = pm[1]!
      .replace(/_HandSoldering$/i, "")
      .replace(/_Pad[\w.]+$/i, "")
      .replace(/_{2,}/g, "_")
      .trim();
    if (isUsefulName(raw)) allProductNames.push(raw);
  }

  const productName = allProductNames[0];
  // Unique sub-component names (skip root, cap at 6)
  const seen = new Set<string>([productName ?? ""]);
  const subComponents: string[] = [];
  for (const n of allProductNames.slice(1)) {
    if (!seen.has(n)) { seen.add(n); subComponents.push(n); }
    if (subComponents.length >= 6) break;
  }

  // Schema: simplify AUTOMOTIVE_DESIGN → AP214, etc.
  const schemaMatch = content.match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i);
  const rawSchema = schemaMatch?.[1] ?? "";
  const schema = rawSchema.includes("AUTOMOTIVE_DESIGN") ? "AP214"
    : rawSchema.includes("AP242") ? "AP242"
    : rawSchema.includes("MANIFOLD_SOLID") ? "AP203"
    : rawSchema.slice(0, 30) || undefined;

  // Entity count (lines starting with #N=)
  const entityCount = (content.match(/^#\d+\s*=/gm) ?? []).length;

  // Face count (ADVANCED_FACE entities = B-Rep faces)
  const faceCount = (content.match(/ADVANCED_FACE\s*\(\s*'/gi) ?? []).length || undefined;

  // Shell count (CLOSED_SHELL entities = solid bodies)
  const shellCount = (content.match(/CLOSED_SHELL\s*\(\s*'/gi) ?? []).length || undefined;

  // Units: .MILLI. = millimetres, .INCH. = inches
  const units = content.includes(".MILLI.") ? "mm"
    : content.includes(".INCH.") ? "inch"
    : undefined;

  // Bounding box (only for reasonably sized files)
  const sizeApprox = fileSizeKb < 20_000 ? extractBoundingBox(content) : undefined;

  return {
    filename, format: "step", productName,
    subComponents: subComponents.length > 0 ? subComponents : undefined,
    schema, entityCount, faceCount, shellCount, units, sizeApprox, fileSizeKb,
  };
}

function parseStlFile(filePath: string): CadFileMetadata {
  const filename = path.basename(filePath);
  const fileSizeKb = Math.round(fs.statSync(filePath).size / 1024);

  let triangleCount: number | undefined;
  try {
    const buf = fs.readFileSync(filePath);
    // ASCII STL starts with "solid"
    if (buf.slice(0, 6).toString("ascii").trimStart().startsWith("solid")) {
      // Count "facet normal" lines (limit read to first 1 MB for large files)
      const text = buf.toString("utf8", 0, Math.min(buf.length, 1024 * 1024));
      triangleCount = (text.match(/facet normal/gi) ?? []).length || undefined;
    } else {
      // Binary STL: bytes 80–83 = uint32 triangle count
      triangleCount = buf.readUInt32LE(80);
    }
  } catch {
    // unreadable — leave undefined
  }

  return { filename, format: "stl", triangleCount, fileSizeKb };
}

function loadCache(cacheFile: string): Record<string, CadFileMetadata> {
  try {
    return JSON.parse(fs.readFileSync(cacheFile, "utf8"));
  } catch {
    return {};
  }
}

function saveCache(cacheFile: string, cache: Record<string, CadFileMetadata>): void {
  try {
    fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2));
  } catch {
    // non-fatal
  }
}

/**
 * Parse and return CAD file metadata for a category's cad/ subfolder.
 * Returns null when no CAD files are found.
 */
export function getCadCategoryContext(categoryDir: string, category: string): CadCategoryContext | null {
  const cadDir = path.join(categoryDir, "cad");

  let files: string[];
  try {
    files = fs.readdirSync(cadDir);
  } catch {
    return null;
  }

  const stepFiles = files.filter((f) => STEP_EXTS.has(path.extname(f).toLowerCase()));
  const stlFiles = files.filter((f) => STL_EXTS.has(path.extname(f).toLowerCase()));

  if (stepFiles.length === 0 && stlFiles.length === 0) return null;

  const cacheFile = path.join(cadDir, METADATA_CACHE_FILE);
  const cache = loadCache(cacheFile);
  let cacheUpdated = false;

  const parsedStep: CadFileMetadata[] = [];
  for (const f of stepFiles.slice(0, 4)) {
    if (cache[f]) { parsedStep.push(cache[f]!); continue; }
    try {
      const meta = parseStepFile(path.join(cadDir, f));
      cache[f] = meta;
      parsedStep.push(meta);
      cacheUpdated = true;
    } catch { /* skip unreadable */ }
  }

  // Only parse STL when no STEP files exist (STEP carries more geometric info)
  const parsedStl: CadFileMetadata[] = [];
  if (stepFiles.length === 0) {
    for (const f of stlFiles.slice(0, 3)) {
      if (cache[f]) { parsedStl.push(cache[f]!); continue; }
      try {
        const meta = parseStlFile(path.join(cadDir, f));
        cache[f] = meta;
        parsedStl.push(meta);
        cacheUpdated = true;
      } catch { /* skip */ }
    }
  }

  if (cacheUpdated) saveCache(cacheFile, cache);
  if (parsedStep.length === 0 && parsedStl.length === 0) return null;

  return { category, stepFiles: parsedStep, stlFiles: parsedStl };
}

/** Format CadCategoryContext as a compact text block for the LLM prompt. */
export function formatCadContext(ctx: CadCategoryContext): string {
  const lines: string[] = [];

  if (ctx.stepFiles.length > 0) {
    lines.push(`STEP/B-Rep reference geometry for "${ctx.category}":`);
    // Deduplicate by product name to avoid showing the same part twice
    const seenProduct = new Set<string>();
    const uniqueStepFiles = ctx.stepFiles.filter((f) => {
      const key = f.productName ?? f.filename;
      if (seenProduct.has(key)) return false;
      seenProduct.add(key);
      return true;
    });
    for (const f of uniqueStepFiles) {
      const parts: string[] = [];
      if (f.productName) parts.push(`part="${f.productName}"`);
      if (f.sizeApprox) {
        const { w, d, h } = f.sizeApprox;
        const u = f.units ?? "mm";
        parts.push(`size≈${w}×${d}×${h}${u}`);
      } else if (f.units) {
        parts.push(`units=${f.units}`);
      }
      if (f.shellCount) parts.push(`${f.shellCount} solid${f.shellCount > 1 ? "s" : ""}`);
      if (f.faceCount) parts.push(`${f.faceCount} faces`);
      if (f.schema) parts.push(f.schema);
      lines.push(`  • ${parts.join(", ")}`);
      if (f.subComponents && f.subComponents.length > 0) {
        lines.push(`    sub-parts: ${f.subComponents.join(", ")}`);
      }
    }
  }

  if (ctx.stlFiles.length > 0) {
    lines.push(`STL mesh reference for "${ctx.category}":`);
    for (const f of ctx.stlFiles) {
      const parts: string[] = [];
      if (f.triangleCount) parts.push(`~${f.triangleCount.toLocaleString()} triangles`);
      parts.push(`${f.fileSizeKb} KB`);
      lines.push(`  • ${f.filename}: ${parts.join(", ")}`);
    }
  }

  return lines.join("\n");
}

const NOTES_EXTS = new Set([".txt", ".md"]);
// Per-file cap keeps one huge/misplaced text file from blowing out the prompt;
// authored reference notes (frame geometry tables, modeling workflow steps)
// are naturally short, so this is generous headroom, not a real constraint.
const MAX_NOTES_CHARS = 6000;

/**
 * Read any plain-text/markdown notes authored alongside a category's CAD
 * files — e.g. "mountain bike details.txt" listing real frame geometry
 * (wheelbase, reach, head/seat angles), wheel/drivetrain specs, and a
 * recommended build order. This is free-form domain knowledge a human wrote
 * specifically to guide reconstruction; it's often far more directly useful
 * to an LLM than measured bounding boxes alone, so it's folded into the same
 * grounding text (see formatCadContext / reference-library.ts matchCadContext).
 * Returns undefined when the category has no such notes.
 */
export function readCategoryNotes(categoryDir: string): string | undefined {
  const dirsToScan = [path.join(categoryDir, "cad"), categoryDir];
  const seen = new Set<string>();
  const parts: string[] = [];

  for (const dir of dirsToScan) {
    let files: string[];
    try {
      files = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const f of files) {
      if (!NOTES_EXTS.has(path.extname(f).toLowerCase())) continue;
      const key = f.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      try {
        const text = fs.readFileSync(path.join(dir, f), "utf8").trim().slice(0, MAX_NOTES_CHARS);
        if (text) parts.push(text);
      } catch {
        // skip unreadable file
      }
    }
  }

  return parts.length > 0 ? parts.join("\n\n") : undefined;
}
