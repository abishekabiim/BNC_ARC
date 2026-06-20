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
 */

import * as fs from "fs";
import * as path from "path";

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

/** Loaded once at module init. Each entry: folder + its match keywords. */
const CATEGORIES: Category[] = loadCategories();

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

/**
 * Find reference images for the categories best matching the prompt.
 * @param maxCategories how many distinct categories to draw from (default 2)
 * @param maxPerCategory images per matched category (default 2)
 * @param maxTotal hard cap on returned images (default 4)
 */
export function matchReferenceImages(
  prompt: string,
  maxCategories = 2,
  maxPerCategory = 2,
  maxTotal = 4,
): RefImage[] {
  if (CATEGORIES.length === 0) return [];

  const promptLower = prompt.toLowerCase();
  const words = new Set(promptLower.match(/[a-z0-9]+/g) ?? []);

  const ranked = CATEGORIES
    .map((cat) => ({ cat, score: scoreCategory(cat, promptLower, words) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCategories);

  if (ranked.length === 0) return [];

  const results: RefImage[] = [];
  for (const { cat } of ranked) {
    if (results.length >= maxTotal) break;

    const folder = path.join(ASSETS_DIR, cat.folder);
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
