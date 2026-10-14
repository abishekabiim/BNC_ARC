/**
 * Semantic index over reference-asset categories (assets/references/*).
 *
 * Keyword matching (see ../reference-library.ts) only fires when the prompt
 * contains one of a category's literal keyword strings — a prompt like
 * "titanium hardtail frame" never matches a "mountain cycle" category whose
 * only keyword is that exact phrase. This module embeds each category's
 * name/keywords once and lets the prompt be compared by meaning instead,
 * so it becomes the fallback when keyword matching finds nothing.
 *
 * Embeddings are cached to disk (assets/references/.category-embeddings.json)
 * keyed by the exact text embedded, so restarts don't re-run the model
 * unless a category's keywords actually changed.
 */

import * as fs from "fs";
import * as path from "path";
import { embed, cosineSimilarity } from "./embeddings";

export interface IndexableCategory {
  folder: string;
  keywords: string[];
  /**
   * Extra descriptive terms (e.g. real part names pulled from the category's
   * own CAD files — "frame", "fork", "disc brake") folded into the embedded
   * text. A folder name and a couple of keywords rarely carry enough signal
   * on their own for short-text embeddings to place them near a descriptive
   * prompt; the actual sub-component names close that gap.
   */
  extraTerms?: string[];
}

interface CacheEntry {
  text: string;
  vector: number[];
}

const CACHE_FILE_NAME = ".category-embeddings.json";

function categoryText(cat: IndexableCategory): string {
  return [cat.folder.replace(/-/g, " "), ...cat.keywords, ...(cat.extraTerms ?? [])].join(", ").toLowerCase();
}

function loadCache(cacheFile: string): Record<string, CacheEntry> {
  try {
    return JSON.parse(fs.readFileSync(cacheFile, "utf8"));
  } catch {
    return {};
  }
}

function saveCache(cacheFile: string, cache: Record<string, CacheEntry>): void {
  try {
    fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2));
  } catch {
    // non-fatal — index just gets rebuilt next process start
  }
}

let indexPromise: Promise<Map<string, number[]>> | null = null;
let indexedForCategories: IndexableCategory[] | null = null;

/**
 * Build (or reuse) a folder -> embedding-vector map for the given categories.
 * Cached in-memory per process; only recomputed if called with a different
 * categories array (module-init CATEGORIES never changes at runtime today).
 */
export function getCategoryIndex(categories: IndexableCategory[], assetsDir: string): Promise<Map<string, number[]>> {
  if (indexPromise && indexedForCategories === categories) return indexPromise;

  indexedForCategories = categories;
  indexPromise = (async () => {
    const cacheFile = path.join(assetsDir, CACHE_FILE_NAME);
    const cache = loadCache(cacheFile);
    let cacheChanged = false;
    const result = new Map<string, number[]>();

    for (const cat of categories) {
      const text = categoryText(cat);
      const cached = cache[cat.folder];
      if (cached && cached.text === text) {
        result.set(cat.folder, cached.vector);
        continue;
      }
      const vector = await embed(text);
      if (!vector) continue; // embedding unavailable — category just gets no semantic entry
      cache[cat.folder] = { text, vector };
      result.set(cat.folder, vector);
      cacheChanged = true;
    }

    if (cacheChanged) saveCache(cacheFile, cache);
    return result;
  })();

  return indexPromise;
}

/**
 * Rank categories by semantic similarity to the prompt. Returns [] when
 * embeddings are unavailable (offline first-run) or nothing clears the
 * similarity bar — callers should treat this purely as a fallback.
 */
export async function semanticRankCategories<T extends IndexableCategory>(
  prompt: string,
  categories: T[],
  assetsDir: string,
  // Empirically calibrated against the seed "mountain cycle" category
  // (all-MiniLM-L6-v2): a true paraphrase ("titanium hardtail frame with
  // disc brakes") scores ~0.18-0.44 depending on wording, while an unrelated
  // prompt ("a ceramic coffee mug") scores ~-0.05. 0.15 keeps real matches
  // while comfortably excluding unrelated ones; revisit once the library
  // has enough categories to risk cross-category false positives.
  minSimilarity = 0.15,
): Promise<T[]> {
  const promptVector = await embed(prompt.toLowerCase());
  if (!promptVector) return [];

  const index = await getCategoryIndex(categories, assetsDir);
  if (index.size === 0) return [];

  return categories
    .map((cat) => ({ cat, vector: index.get(cat.folder) }))
    .filter((r): r is { cat: T; vector: number[] } => r.vector !== undefined)
    .map((r) => ({ cat: r.cat, score: cosineSimilarity(promptVector, r.vector) }))
    .filter((r) => r.score >= minSimilarity)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.cat);
}
