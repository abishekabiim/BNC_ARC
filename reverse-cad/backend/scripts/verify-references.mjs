/**
 * Vision-verified reference-image curator.
 *
 * Wikimedia keyword search returns false positives for short/ambiguous category
 * names (e.g. "cam" → a sea worm, a train). This script uses Claude vision to
 * confirm every reference image actually DEPICTS its category, deletes the ones
 * that don't, and refills each category up to target with verified photos.
 *
 * Needs ANTHROPIC_API_KEY (loaded from backend/.env). Reads scripts/taxonomy-full.json
 * (generated via `node scripts/download-references.mjs --dump-taxonomy`).
 *
 * Run:  node scripts/verify-references.mjs                 (all categories)
 *       node scripts/verify-references.mjs cam ring bus    (only these)
 *       node scripts/verify-references.mjs --target 10 --concurrency 6
 */

import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") });

const ASSETS_DIR = path.join(__dirname, "..", "assets", "references");
const TAXONOMY = JSON.parse(fs.readFileSync(path.join(__dirname, "taxonomy-full.json"), "utf8"));

const API_KEY = process.env.ANTHROPIC_API_KEY;
if (!API_KEY) { console.error("ANTHROPIC_API_KEY missing in backend/.env"); process.exit(1); }

// Best-effort batch job: a stray network/async error must NOT kill the whole run.
process.on("unhandledRejection", (e) => console.warn("unhandledRejection (ignored):", e?.message ?? e));
process.on("uncaughtException", (e) => console.warn("uncaughtException (ignored):", e?.message ?? e));

const USER_AGENT = "BNC-ARC-ReferenceLibrary/1.0 (CAD reference verify; contact: nithishkumar.s@bncmotors.in)";
const THUMB_WIDTH = 900;
const SEARCH_LIMIT = 50;
const SEARCH_PAGES = 2;
const VERIFY_BATCH = 4;            // images per vision call
const ALLOWED_EXT = new Set([".jpg", ".jpeg", ".png"]);

let TARGET = 10;
let CONCURRENCY = 6;
let VISION_MODEL = "claude-haiku-4-5-20251001"; // fast; falls back to sonnet on model error
let modelFellBack = false;

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function mimeOf(ext) { return ext.toLowerCase() === ".png" ? "image/png" : "image/jpeg"; }

// ── Wikimedia helpers (for refilling) ────────────────────────────────────────
async function apiGet(params) {
  const url = "https://commons.wikimedia.org/w/api.php?" +
    new URLSearchParams({ format: "json", origin: "*", ...params }).toString();
  // Retry with backoff on rate-limit / transient server errors so a throttled
  // search doesn't silently return empty (which would leave a category unfilled).
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (res.ok) return res.json();
    if (res.status === 429 || res.status >= 500) { await sleep(1200 * (attempt + 1)); continue; }
    throw new Error(`API ${res.status}`);
  }
  throw new Error("API retries exhausted");
}
async function searchFiles(query) {
  const titles = [];
  for (let page = 0; page < SEARCH_PAGES; page++) {
    try {
      const data = await apiGet({
        action: "query", list: "search",
        srsearch: `${query} filetype:bitmap`, srnamespace: "6",
        srlimit: String(SEARCH_LIMIT), sroffset: String(page * SEARCH_LIMIT),
      });
      const hits = (data?.query?.search ?? []).map((s) => s.title);
      titles.push(...hits);
      if (hits.length < SEARCH_LIMIT) break;
      await sleep(200);
    } catch { break; }
  }
  return titles;
}
async function imageInfo(titles) {
  if (titles.length === 0) return [];
  const data = await apiGet({
    action: "query", titles: titles.join("|"), prop: "imageinfo",
    iiprop: "url|size|mime", iiurlwidth: String(THUMB_WIDTH),
  });
  const pages = data?.query?.pages ?? {};
  return Object.values(pages).map((p) => {
    const ii = p?.imageinfo?.[0];
    if (!ii) return null;
    return { title: p.title, thumburl: ii.thumburl, width: ii.width, height: ii.height, mime: ii.mime };
  }).filter(Boolean);
}
function isGoodPhoto(info) {
  if (!info.thumburl || !["image/jpeg", "image/png"].includes(info.mime)) return false;
  if (info.width < 300 || info.height < 230) return false;
  const ar = info.width / info.height;
  if (ar < 0.33 || ar > 3.4) return false;
  const t = info.title.toLowerCase();
  if (/(icon|logo|chart|\bmap\b|flag|seal|coat of arms|\.svg|patent)/.test(t)) return false;
  return true;
}
function extFromUrl(url, mime) {
  if (mime === "image/png") return ".png";
  const m = url.toLowerCase().match(/\.(jpe?g|png)(?:\/|$|\?)/);
  return m && m[1] === "png" ? ".png" : ".jpg";
}
async function downloadImage(url, destPath) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 5000) throw new Error("too small");
      fs.writeFileSync(destPath, buf);
      return;
    }
    if (res.status === 429 || res.status >= 500) { await sleep(1000 * (attempt + 1)); continue; }
    throw new Error(`dl ${res.status}`);
  }
  throw new Error("dl retries exhausted");
}

// ── Vision verification ───────────────────────────────────────────────────────
function describe(folder, def) {
  const name = folder.replace(/-/g, " ");
  const aka = (def.kw ?? []).filter((k) => k !== name).slice(0, 5).join(", ");
  return aka ? `${name} (also called: ${aka})` : name;
}

async function callVision(content) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: VISION_MODEL, max_tokens: 200, messages: [{ role: "user", content }] }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    if (!modelFellBack && (res.status === 404 || res.status === 400) && /model/i.test(t)) {
      modelFellBack = true; VISION_MODEL = "claude-sonnet-4-5";
      return callVision(content);
    }
    throw new Error(`vision ${res.status}`);
  }
  const data = await res.json();
  return (data.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
}

/**
 * Returns boolean[] aligned with paths: true = image clearly shows the object.
 * Fail-open (true) on any error so we never mass-delete on a transient failure.
 */
async function verifyBatch(folder, def, paths) {
  const subject = describe(folder, def);
  const instruction =
    `You curate reference photos for a CAD/engineering parts library. The target object is: "${subject}".\n` +
    `I will show ${paths.length} image(s), labelled Image 1..${paths.length}. For EACH image decide: is the MAIN SUBJECT this physical object/part, shown as a real photograph or a realistic product/3D render?\n` +
    `Answer FALSE if the image mainly shows something unrelated — an animal, insect, person, plant, landscape, building, vehicle that is not the target, food, a logo, a 2D diagram/schematic/blueprint/chart, or text.\n` +
    `Reply with ONLY a JSON array of ${paths.length} booleans in order, e.g. ${JSON.stringify(paths.map((_, i) => i % 2 === 0))}. No other text.`;
  const content = [{ type: "text", text: instruction }];
  for (let i = 0; i < paths.length; i++) {
    let b64;
    try { b64 = fs.readFileSync(paths[i]).toString("base64"); }
    catch { return paths.map(() => true); } // unreadable → fail-open
    content.push({ type: "text", text: `Image ${i + 1}:` });
    content.push({ type: "image", source: { type: "base64", media_type: mimeOf(path.extname(paths[i])), data: b64 } });
  }
  try {
    const text = await callVision(content);
    const m = text.match(/\[[^\]]*\]/);
    if (!m) return paths.map(() => true);
    const arr = JSON.parse(m[0]);
    if (!Array.isArray(arr)) return paths.map(() => true);
    return paths.map((_, i) => (typeof arr[i] === "boolean" ? arr[i] : true));
  } catch {
    return paths.map(() => true);
  }
}

function listImages(folder) {
  try {
    return fs.readdirSync(folder)
      .filter((f) => ALLOWED_EXT.has(path.extname(f).toLowerCase()))
      .map((f) => path.join(folder, f))
      .sort();
  } catch { return []; }
}

/** Rename kept files to clean sequential names cat-1..N (two-phase, collision-safe). */
function renumber(folder, category, keptPaths) {
  const tmp = keptPaths.map((p, i) => {
    const ext = path.extname(p).toLowerCase() === ".png" ? ".png" : ".jpg";
    const t = path.join(folder, `__v${i}${ext}`);
    fs.renameSync(p, t);
    return { t, ext };
  });
  tmp.forEach(({ t, ext }, i) => fs.renameSync(t, path.join(folder, `${category}-${i + 1}${ext}`)));
}

async function processCategory(category, def) {
  // Images live in {category}/image/ (CAD models live in {category}/cad/).
  const folder = path.join(ASSETS_DIR, category, "image");
  fs.mkdirSync(folder, { recursive: true });

  // 1. Verify existing images, delete the irrelevant ones.
  const existing = listImages(folder);
  const kept = [];
  let removed = 0;
  for (let i = 0; i < existing.length; i += VERIFY_BATCH) {
    const batch = existing.slice(i, i + VERIFY_BATCH);
    const verdicts = await verifyBatch(folder, def, batch);
    batch.forEach((f, j) => {
      if (verdicts[j]) kept.push(f);
      else { try { fs.unlinkSync(f); removed++; } catch { /* ignore */ } }
    });
    await sleep(60);
  }

  // 2. Refill up to target with verified candidates.
  let added = 0;
  if (kept.length < TARGET) {
    const queries = [...new Set([...(def.q ?? []), ...(def.kw ?? [])])].slice(0, 5);
    const titles = [];
    for (const q of queries) {
      titles.push(...await searchFiles(q));
      if (new Set(titles).size > TARGET * 10) break;
      await sleep(150);
    }
    const infos = [];
    for (let i = 0; i < [...new Set(titles)].length; i += 20) {
      try { infos.push(...await imageInfo([...new Set(titles)].slice(i, i + 20))); await sleep(150); } catch { /* skip */ }
    }
    const candidates = infos.filter(isGoodPhoto);

    let tmpIdx = 0;
    for (let i = 0; i < candidates.length && kept.length < TARGET; i += VERIFY_BATCH) {
      const batch = candidates.slice(i, i + VERIFY_BATCH);
      const tmpPaths = [];
      for (const info of batch) {
        const ext = extFromUrl(info.thumburl, info.mime);
        const tp = path.join(folder, `__cand${tmpIdx++}${ext}`);
        try { await downloadImage(info.thumburl, tp); tmpPaths.push(tp); await sleep(80); } catch { /* skip */ }
      }
      if (tmpPaths.length === 0) continue;
      const verdicts = await verifyBatch(folder, def, tmpPaths);
      tmpPaths.forEach((tp, j) => {
        if (verdicts[j] && kept.length < TARGET) { kept.push(tp); added++; }
        else { try { fs.unlinkSync(tp); } catch { /* ignore */ } }
      });
    }
  }

  renumber(folder, category, kept);
  console.log(`  ${category}: kept ${kept.length}/${TARGET}  (removed ${removed} junk, added ${added})`);
  return { kept: kept.length, removed, added };
}

async function runPool(items, worker, concurrency) {
  let i = 0;
  async function next() {
    while (i < items.length) {
      const idx = i++;
      try { await worker(items[idx], idx); } catch (e) { console.warn(`  ${items[idx][0]}: failed — ${e.message}`); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, next));
}

function countImages(category) {
  try {
    return fs.readdirSync(path.join(ASSETS_DIR, category, "image"))
      .filter((f) => ALLOWED_EXT.has(path.extname(f).toLowerCase())).length;
  } catch { return 0; }
}

async function main() {
  const args = process.argv.slice(2);
  const ti = args.indexOf("--target"); if (ti !== -1) { TARGET = Number(args[ti + 1]) || TARGET; args.splice(ti, 2); }
  const ci = args.indexOf("--concurrency"); if (ci !== -1) { CONCURRENCY = Number(args[ci + 1]) || CONCURRENCY; args.splice(ci, 2); }
  // --under [N]: auto-select categories that currently have fewer than N images
  // (default TARGET). Avoids passing hundreds of names on the command line.
  let underThreshold = null;
  const ui = args.indexOf("--under");
  if (ui !== -1) {
    const maybe = Number(args[ui + 1]);
    underThreshold = Number.isFinite(maybe) && args[ui + 1] && !args[ui + 1].startsWith("-")
      ? (args.splice(ui, 2), maybe)
      : (args.splice(ui, 1), TARGET);
  }
  const only = args;

  let entries = Object.entries(TAXONOMY).filter(([c]) => only.length === 0 || only.includes(c));
  if (underThreshold !== null) {
    entries = entries.filter(([c]) => countImages(c) < underThreshold);
  }
  console.log(`Vision-verifying ${entries.length} categories (target ${TARGET}, concurrency ${CONCURRENCY})\n`);

  let totals = { kept: 0, removed: 0, added: 0 };
  let done = 0;
  await runPool(entries, async ([category, def]) => {
    const r = await processCategory(category, def);
    totals.kept += r.kept; totals.removed += r.removed; totals.added += r.added;
    done++;
    if (done % 25 === 0) console.log(`--- progress ${done}/${entries.length} (model: ${VISION_MODEL}) ---`);
  }, CONCURRENCY);

  console.log(`\nDone. kept ${totals.kept}, removed ${totals.removed} junk, added ${totals.added} fresh. Model: ${VISION_MODEL}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
