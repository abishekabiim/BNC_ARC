/**
 * Reference image library — maps prompt keywords to backend image folders.
 *
 * The category → keyword map lives in assets/references/categories.json, written
 * by scripts/download-references.mjs (the single source of truth). This module
 * loads it once at startup and matches a prompt to the most relevant categories,
 * then returns a few base64-encoded images from each to feed the AI as visual
 * context during generation. Returns [] when nothing matches (graceful fallback).
 *
 * Matching is phrase-aware and scored: multi-word keywords ("ball bearing") match
 * as substrings, single words match on word boundaries, and longer/more specific
 * keyword hits rank a category higher so the best-fitting folders win.
 *
 * When no keyword matches at all, a local-embedding semantic fallback (see
 * ./rag/category-index) compares the prompt's meaning against each category's
 * name/keywords — e.g. "titanium hardtail frame" has no keyword overlap with
 * the "mountain cycle" category but is semantically close to it.
 */

import * as fs from "fs";
import * as path from "path";
import { getCadCategoryContext, formatCadContext, readCategoryNotes } from "./step-parser";
import { semanticRankCategories } from "./rag/category-index";

const ASSETS_DIR = path.join(__dirname, "..", "assets", "references");
const CATEGORIES_JSON = path.join(ASSETS_DIR, "categories.json");

const SUPPORTED_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);

export interface RefImage {
  base64: string;
  mimeType: string;
  /** Category folder name — used for logging. */
  category: string;
}

interface Category {
  folder: string;
  keywords: string[];
}

/**
 * Loaded once at module init, but mutable (not const) — the Training module
 * (an image build saved by the ARC engine, index.ts) adds a new category folder +
 * categories.json entry at runtime and calls refreshCategories() so a newly
 * uploaded object is matchable immediately, with no server restart.
 */
let CATEGORIES: Category[] = loadCategories();

/** Re-read categories.json (+ folder fallback) after training data changes on disk. */
export function refreshCategories(): void {
  CATEGORIES = loadCategories();
}

/** Snapshot of every known category (curated + user-trained) for UI listing. */
export function listCategories(): Category[] {
  return CATEGORIES.map((c) => ({ folder: c.folder, keywords: [...c.keywords] }));
}

function loadCategories(): Category[] {
  // Preferred: the generated keyword map.
  try {
    const raw = fs.readFileSync(CATEGORIES_JSON, "utf8");
    const map = JSON.parse(raw) as Record<string, string[]>;
    const cats = Object.entries(map).map(([folder, keywords]) => ({
      folder,
      keywords: (keywords ?? []).map((k) => k.toLowerCase()),
    }));
    if (cats.length > 0) return cats;
  } catch {
    // fall through to folder scan
  }
  // Fallback: derive categories from existing folders, folder name = keyword.
  try {
    return fs
      .readdirSync(ASSETS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => ({ folder: d.name, keywords: [d.name.replace(/-/g, " ").toLowerCase()] }));
  } catch {
    return [];
  }
}

function extToMime(ext: string): string {
  const map: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
  };
  return map[ext] ?? "image/jpeg";
}

/**
 * Score how well a category matches the prompt.
 * - multi-word keyword present as a phrase → strong score (weighted by word count)
 * - single-word keyword present as a whole word → score 1
 * Returns 0 when nothing matches.
 */
function scoreCategory(cat: Category, promptLower: string, words: Set<string>): number {
  let score = 0;
  for (const kw of cat.keywords) {
    if (kw.includes(" ")) {
      if (promptLower.includes(kw)) score += kw.split(/\s+/).length * 2; // phrase match is specific
    } else if (words.has(kw)) {
      score += 1;
    }
  }
  return score;
}

/** Strip noise like "fork (2)" -> "fork"; drop CAD feature-tree/assembly names ("CUT-EXTRUDE14", "assembly1"). */
function cleanSemanticTerm(raw: string): string | undefined {
  const t = raw.replace(/\s*\(\d+\)\s*$/, "").trim();
  if (t.length === 0) return undefined;
  if (/^assembly\d*$/i.test(t)) return undefined;
  if (/^[a-z]+-[a-z]+\d+$/i.test(t)) return undefined; // e.g. CUT-EXTRUDE14, BOSS-EXTRUDE6
  if (/^[a-z]+\d+$/i.test(t)) return undefined; // e.g. MIRROR8100
  return t.toLowerCase();
}

/**
 * Real part/sub-component names pulled from a category's own CAD files
 * (e.g. "frame", "fork", "back frame" for mountain cycle) — folded into that
 * category's embedded text so semantic matching has more to go on than a
 * bare folder name and a keyword or two.
 */
function extraSemanticTerms(cat: Category): string[] {
  const ctx = getCadCategoryContext(path.join(ASSETS_DIR, cat.folder), cat.folder);
  if (!ctx) return [];
  const terms = new Set<string>();
  for (const f of [...ctx.stepFiles, ...ctx.stlFiles]) {
    for (const raw of [f.productName, ...(f.subComponents ?? [])]) {
      const cleaned = raw ? cleanSemanticTerm(raw) : undefined;
      if (cleaned) terms.add(cleaned);
    }
  }
  return Array.from(terms);
}

/**
 * Rank categories against a prompt, best match first.
 *
 * Keyword scoring runs first and wins outright whenever anything scores
 * above 0 — this preserves the exact existing ranking behavior. Only when
 * NO category has a single keyword hit does this fall back to semantic
 * similarity (local embeddings), so a prompt naming a category by a synonym
 * or description instead of its literal keyword still finds it.
 */
async function rankCategories(prompt: string, maxCategories = CATEGORIES.length): Promise<Category[]> {
  if (CATEGORIES.length === 0) return [];

  const promptLower = prompt.toLowerCase();
  const words = new Set(promptLower.match(/[a-z0-9]+/g) ?? []);

  const keywordRanked = CATEGORIES
    .map((cat) => ({ cat, score: scoreCategory(cat, promptLower, words) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCategories)
    .map((r) => r.cat);

  if (keywordRanked.length > 0) return keywordRanked;

  const enriched = CATEGORIES.map((cat) => ({ ...cat, extraTerms: extraSemanticTerms(cat) }));
  const semantic = await semanticRankCategories(prompt, enriched, ASSETS_DIR);
  return semantic.slice(0, maxCategories);
}

/**
 * Find reference images for the categories best matching the prompt.
 * @param maxCategories how many distinct categories to draw from (default 2)
 * @param maxPerCategory images per matched category (default 2)
 * @param maxTotal hard cap on returned images (default 4)
 */
export async function matchReferenceImages(
  prompt: string,
  maxCategories = 2,
  maxPerCategory = 2,
  maxTotal = 4,
): Promise<RefImage[]> {
  if (CATEGORIES.length === 0) return [];

  const ranked = await rankCategories(prompt, maxCategories);
  if (ranked.length === 0) return [];

  const results: RefImage[] = [];
  for (const cat of ranked) {
    if (results.length >= maxTotal) break;

    // Images live in {category}/image/; fall back to the category root for any
    // not-yet-migrated folders so matching keeps working during the transition.
    let folder = path.join(ASSETS_DIR, cat.folder, "image");
    if (!fs.existsSync(folder)) folder = path.join(ASSETS_DIR, cat.folder);
    let files: string[] = [];
    try {
      files = fs.readdirSync(folder).filter((f) => SUPPORTED_EXTS.has(path.extname(f).toLowerCase()));
    } catch {
      continue;
    }

    for (const file of files.slice(0, maxPerCategory)) {
      if (results.length >= maxTotal) break;
      try {
        const data = fs.readFileSync(path.join(folder, file));
        const ext = path.extname(file).toLowerCase();
        results.push({ base64: data.toString("base64"), mimeType: extToMime(ext), category: cat.folder });
      } catch {
        // skip unreadable file
      }
    }
  }

  return results;
}

const STEP_FILE_EXTS = new Set([".step", ".stp"]);
// A curated reference file gets base64-encoded and streamed to the frontend
// whole (direct passthrough) or fully parsed by OCCT (geometry grounding) —
// both are fine for a typical tens-of-MB STEP file but not for a 200+ MB full
// assembly, which can exhaust memory / time out the request. Prefer the
// largest file within this cap (richest detail that's still safe to handle);
// only reach for an oversized file when nothing smaller exists.
const MAX_REFERENCE_STEP_BYTES = 40 * 1024 * 1024;

export interface ReferenceStepMatch {
  category: string;
  /** Absolute path to the largest/most detailed STEP file for this category. */
  filePath: string;
}

/**
 * Find a curated, ready-made reference STEP file for a strongly-matched
 * category. When found, the caller should load this file's geometry directly
 * instead of asking the LLM to (re)invent the shape from scratch — the LLM
 * only ever sees lightweight text metadata (see matchCadContext), so freeform
 * generation cannot reproduce the actual reference geometry.
 */
export async function findReferenceStepMatch(prompt: string): Promise<ReferenceStepMatch | undefined> {
  if (CATEGORIES.length === 0) return undefined;

  // Same bar as matchReferenceImages/matchCadContext (keyword hit, or semantic
  // fallback when nothing keyword-matches) so this applies uniformly across
  // the whole library, not just categories with distinctive multi-word keywords.
  const ranked = await rankCategories(prompt);

  for (const cat of ranked) {
    const cadDir = path.join(ASSETS_DIR, cat.folder, "cad");
    let files: string[];
    try {
      files = fs.readdirSync(cadDir);
    } catch {
      continue;
    }

    const stepFiles = files.filter((f) => STEP_FILE_EXTS.has(path.extname(f).toLowerCase()));
    if (stepFiles.length === 0) continue;

    // Prefer the largest file — larger STEP files carry richer B-Rep detail —
    // but stay within MAX_REFERENCE_STEP_BYTES. Only fall back to an oversized
    // file (picking the smallest of those, to minimize the damage) when every
    // file in the category exceeds the cap.
    const sized = stepFiles.map((f) => ({ f, size: fs.statSync(path.join(cadDir, f)).size }));
    const withinCap = sized.filter((s) => s.size <= MAX_REFERENCE_STEP_BYTES);
    const best = withinCap.length > 0
      ? withinCap.sort((a, b) => b.size - a.size)[0]!
      : sized.sort((a, b) => a.size - b.size)[0]!;

    return { category: cat.folder, filePath: path.join(cadDir, best.f) };
  }

  return undefined;
}

/**
 * Find CAD reference geometry (STEP/STL metadata) for the categories best
 * matching the prompt. Returns a formatted text block describing available
 * reference geometry, or undefined when no CAD files are found.
 */
export async function matchCadContext(prompt: string, maxCategories = 2): Promise<string | undefined> {
  if (CATEGORIES.length === 0) return undefined;

  const ranked = await rankCategories(prompt, maxCategories);
  if (ranked.length === 0) return undefined;

  const parts: string[] = [];
  for (const cat of ranked) {
    const catDir = path.join(ASSETS_DIR, cat.folder);
    const ctx = getCadCategoryContext(catDir, cat.folder);
    if (ctx) parts.push(formatCadContext(ctx));

    // Authored reference notes (real frame geometry, part specs, a build
    // sequence — see readCategoryNotes) take priority over measured/guessed
    // data: a human wrote them specifically to guide reconstruction.
    const notes = readCategoryNotes(catDir);
    if (notes) {
      parts.push(
        `Authored reference notes for "${cat.folder}" (human-provided — treat as ground truth, follow the build order if one is given):\n${notes}`,
      );
    }
  }

  return parts.length > 0 ? parts.join("\n\n") : undefined;
}
