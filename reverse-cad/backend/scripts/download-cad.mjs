/**
 * CAD-model downloader for the BNC ARC reference library.
 *
 * Where real CAD geometry exists (mechanical/standard parts), an actual 3D model
 * is far more accurate than a photo. This pulls freely-licensed STL files from
 * Wikimedia Commons (filetype:3d) into backend/assets/references/{category}/cad/.
 *
 * Kept in a `cad/` subfolder so it never mixes with the verified reference
 * IMAGES (which the matcher reads from the category root). The generation
 * pipeline can later prefer a real CAD file over generating from scratch.
 *
 * Most consumer/branded categories have NO free CAD — those simply get 0, which
 * is expected (use photos + dimensions for them). Mechanical parts (gear, bearing,
 * bolt, bracket, engine, …) have good coverage.
 *
 * Needs scripts/taxonomy-full.json (node scripts/download-references.mjs --dump-taxonomy).
 *
 * Run:  node scripts/download-cad.mjs                 (all categories)
 *       node scripts/download-cad.mjs gear bearing    (only these)
 *       node scripts/download-cad.mjs --per 8 --maxmb 40 --concurrency 3
 */

import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.join(__dirname, "..", "assets", "references");
const TAXONOMY = JSON.parse(fs.readFileSync(path.join(__dirname, "taxonomy-full.json"), "utf8"));

const USER_AGENT = "BNC-ARC-ReferenceLibrary/1.0 (CAD model fetch; contact: nithishkumar.s@bncmotors.in)";
const SEARCH_LIMIT = 40;
const SEARCH_PAGES = 2;

let CAD_PER_CATEGORY = 6;     // max CAD files to keep per category
let MAX_BYTES = 25 * 1024 * 1024; // skip files larger than this
let CONCURRENCY = 3;

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function apiGet(params) {
  const url = "https://commons.wikimedia.org/w/api.php?" +
    new URLSearchParams({ format: "json", origin: "*", ...params }).toString();
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (res.ok) return res.json();
    if (res.status === 429 || res.status >= 500) { await sleep(1200 * (attempt + 1)); continue; }
    throw new Error(`API ${res.status}`);
  }
  throw new Error("API retries exhausted");
}

async function search3d(query) {
  const titles = [];
  for (let page = 0; page < SEARCH_PAGES; page++) {
    try {
      const data = await apiGet({
        action: "query", list: "search",
        srsearch: `${query} filetype:3d`, srnamespace: "6",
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

async function fileInfo(titles) {
  if (titles.length === 0) return [];
  const data = await apiGet({
    action: "query", titles: titles.join("|"), prop: "imageinfo",
    iiprop: "url|size|mime",
  });
  const pages = data?.query?.pages ?? {};
  return Object.values(pages).map((p) => {
    const ii = p?.imageinfo?.[0];
    if (!ii) return null;
    return { title: p.title, url: ii.url, size: ii.size, mime: ii.mime };
  }).filter(Boolean);
}

const NOISE_PATTERN = /(logo|icon|map|terrain|skull|fossil|anatomy|statue|bust|figurine|cookie.cutter|keychain)/;

/** STEP (B-Rep) files: more structured than STL, preferred for geometry context. */
function isGoodStep(info) {
  if (!info.url) return false;
  if (!/\.(step|stp)$/i.test(info.title)) return false;
  if (typeof info.size === "number" && info.size > MAX_BYTES) return false;
  const t = info.title.toLowerCase();
  if (NOISE_PATTERN.test(t)) return false;
  return true;
}

/** STL fallback: Wikimedia commons 3D models. */
function isGoodStl(info) {
  if (!info.url) return false;
  if (!/\.stl$/i.test(info.title)) return false;
  if (typeof info.size === "number" && info.size > MAX_BYTES) return false;
  const t = info.title.toLowerCase();
  if (NOISE_PATTERN.test(t)) return false;
  return true;
}

// Keep only real STL/STEP 3D models within the size cap; reject obvious non-parts.
// STEP preferred over STL (more info for generation context).
function isGoodCad(info) {
  return isGoodStep(info) || isGoodStl(info);
}

async function downloadFile(url, destPath) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 200 || buf.length > MAX_BYTES) throw new Error("size out of range");
      fs.writeFileSync(destPath, buf);
      return buf.length;
    }
    if (res.status === 429 || res.status >= 500) { await sleep(1000 * (attempt + 1)); continue; }
    throw new Error(`dl ${res.status}`);
  }
  throw new Error("dl retries exhausted");
}

function existingCad(cadDir) {
  try { return fs.readdirSync(cadDir).filter((f) => /\.(stl|step|stp)$/i.test(f)).length; }
  catch { return 0; }
}

function cadExt(title) {
  if (/\.step$/i.test(title)) return ".step";
  if (/\.stp$/i.test(title)) return ".stp";
  return ".stl";
}

async function processCategory(category, def) {
  const cadDir = path.join(ASSETS_DIR, category, "cad");
  fs.mkdirSync(cadDir, { recursive: true });

  const have = existingCad(cadDir);
  if (have >= CAD_PER_CATEGORY) return { count: have, added: 0 };

  const queries = [...new Set([...(def.q ?? []), ...(def.kw ?? [])])].slice(0, 4);
  const titles = [];
  for (const q of queries) {
    titles.push(...await search3d(q));
    if (new Set(titles).size > CAD_PER_CATEGORY * 6) break;
    await sleep(150);
  }
  const unique = [...new Set(titles)];

  const infos = [];
  for (let i = 0; i < unique.length; i += 20) {
    try { infos.push(...await fileInfo(unique.slice(i, i + 20))); await sleep(150); } catch { /* skip */ }
  }
  // Sort: STEP files first, then STL (STEP has richer geometry metadata)
  const candidates = infos.filter(isGoodCad).sort((a, b) => {
    const aStep = isGoodStep(a) ? 0 : 1;
    const bStep = isGoodStep(b) ? 0 : 1;
    return aStep - bStep;
  });

  let count = have, added = 0;
  for (const info of candidates) {
    if (count >= CAD_PER_CATEGORY) break;
    const ext = cadExt(info.title);
    const dest = path.join(cadDir, `${category}-cad-${count + 1}${ext}`);
    try {
      const bytes = await downloadFile(info.url, dest);
      count++; added++;
      console.log(`  ${category}: +${path.basename(dest)} (${(bytes / 1024 / 1024).toFixed(1)} MB) ←${ext === ".stl" ? " STL" : " STEP"}`);
      await sleep(120);
    } catch { /* skip */ }
  }
  return { count, added };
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

async function main() {
  const args = process.argv.slice(2);
  const pi = args.indexOf("--per"); if (pi !== -1) { CAD_PER_CATEGORY = Number(args[pi + 1]) || CAD_PER_CATEGORY; args.splice(pi, 2); }
  const mi = args.indexOf("--maxmb"); if (mi !== -1) { MAX_BYTES = (Number(args[mi + 1]) || 25) * 1024 * 1024; args.splice(mi, 2); }
  const ci = args.indexOf("--concurrency"); if (ci !== -1) { CONCURRENCY = Number(args[ci + 1]) || CONCURRENCY; args.splice(ci, 2); }
  const only = args;

  const entries = Object.entries(TAXONOMY).filter(([c]) => only.length === 0 || only.includes(c));
  console.log(`Fetching CAD (STL) for ${entries.length} categories — up to ${CAD_PER_CATEGORY}/cat, <${(MAX_BYTES / 1024 / 1024).toFixed(0)}MB, concurrency ${CONCURRENCY}\n`);

  let total = 0, withCad = 0, done = 0;
  await runPool(entries, async ([category, def]) => {
    const r = await processCategory(category, def);
    total += r.added;
    if (r.count > 0) withCad++;
    done++;
    if (done % 50 === 0) console.log(`--- progress ${done}/${entries.length}, ${total} CAD files so far ---`);
  }, CONCURRENCY);

  console.log(`\nDone. Downloaded ${total} CAD files; ${withCad}/${entries.length} categories now have at least one CAD model.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
