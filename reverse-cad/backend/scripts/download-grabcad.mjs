/**
 * GrabCAD STEP downloader for BNC ARC reference library.
 *
 * GrabCAD community library has 7M+ free CAD models. This script uses the
 * tag-based search API (more reliable than keyword search) to find and download
 * STEP/STP files for vehicle and mechanical categories.
 *
 * ─── Setup (takes ~2 minutes) ─────────────────────────────────────────────
 *  1. Go to https://grabcad.com/ and create a FREE account (or log in)
 *  2. After logging in, open DevTools: F12 → Application tab → Cookies → grabcad.com
 *  3. Find the cookie named "_grabcad_session" → copy its Value (hex string)
 *  4. Run:
 *       node scripts/download-grabcad.mjs --cookie YOUR_SESSION_VALUE bicycle car motorcycle
 *
 *  Or set env var:
 *       GRABCAD_SESSION=VALUE node scripts/download-grabcad.mjs bicycle car
 * ──────────────────────────────────────────────────────────────────────────
 *
 * Run:
 *   node scripts/download-grabcad.mjs bicycle car motorcycle mountain-bike
 *   node scripts/download-grabcad.mjs --per 5 bicycle car
 *   node scripts/download-grabcad.mjs --debug bicycle
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.join(__dirname, "..", "assets", "references");
const TAXONOMY = JSON.parse(fs.readFileSync(path.join(__dirname, "taxonomy-full.json"), "utf8"));
const GC_API = "https://grabcad.com/community/api/v1";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const MAX_BYTES = 50 * 1024 * 1024;

let SESSION = "";
let PER_CAT = 5;
let DEBUG = false;

/**
 * GrabCAD tag search strategy:
 *   Phase 1: tag=X + software=step+iges  → STEP/IGES models only (best quality)
 *   Phase 2: tag=X (all software types)  → check files API per model for STEP
 *
 * Multiple tags tried per category until PER_CAT files found.
 * tags[] = GrabCAD community tag slugs (use hyphens/plus for multi-word).
 */
const CATEGORY_TAGS = {
  "bicycle":            { tags: ["bicycle", "bike", "road-bike"], stepFirst: true },
  "car":                { tags: ["car", "automobile", "automotive", "vehicle"], stepFirst: true },
  "motorcycle":         { tags: ["motorcycle", "motorbike", "moto"], stepFirst: true },
  "mountain-bike":      { tags: ["mountain+bike", "mountain-bike", "mtb"], stepFirst: true },
  "bicycle-frame":      { tags: ["bicycle", "bike-frame", "bicycle-frame"], stepFirst: true },
  "bicycle-derailleur": { tags: ["derailleur", "bicycle", "shimano"], stepFirst: true },
  "bicycle-pedal":      { tags: ["bicycle", "pedal", "bike-pedal"], stepFirst: true },
  "wheel-rim":          { tags: ["rim", "wheel", "alloy-wheel"], stepFirst: true },
  "handlebar":          { tags: ["handlebar", "bicycle", "handlebars"], stepFirst: true },
  "brake-disc":         { tags: ["brake", "brake-disc", "disc-brake"], stepFirst: true },
  "wheel-hub":          { tags: ["wheel", "hub", "bicycle"], stepFirst: true },
  "ev-vehicle":         { tags: ["electric-vehicle", "ev", "electric-car"], stepFirst: true },
  "gear":               { tags: ["gear", "spur-gear", "gears"], stepFirst: true },
  "gearbox":            { tags: ["gearbox", "transmission"], stepFirst: true },
  "crankset":           { tags: ["crankset", "bicycle", "chainring"], stepFirst: true },
  "shock-absorber":     { tags: ["shock-absorber", "suspension", "shock"], stepFirst: true },
  "brake-caliper":      { tags: ["brake", "caliper", "brake-caliper"], stepFirst: true },
  "chain":              { tags: ["chain", "bicycle-chain", "roller-chain"], stepFirst: true },
};

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/** Full Chrome headers — required to pass GrabCAD's CloudFront WAF. */
function hdrs(referer = "https://grabcad.com/library") {
  return {
    "User-Agent": UA,
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "identity",
    "sec-ch-ua": '"Not/A)Brand";v="8", "Chromium";v="126", "Google Chrome";v="126"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "X-Requested-With": "XMLHttpRequest",
    "Referer": referer,
    "Origin": "https://grabcad.com",
    "Connection": "keep-alive",
    ...(SESSION ? { "Cookie": `_grabcad_session=${SESSION}` } : {}),
  };
}

async function apiGet(url) {
  for (let att = 0; att < 3; att++) {
    let res;
    try {
      res = await fetch(url, { headers: hdrs(), signal: AbortSignal.timeout(15000) });
    } catch (e) {
      if (att < 2) { await sleep(2000); continue; }
      throw new Error(`Network error: ${e.message}`);
    }
    if (DEBUG) console.log(`    [${res.status}] ${url.slice(40)}`);
    if (res.ok) {
      const text = await res.text();
      if (!text.trim()) { if (att < 2) { await sleep(1000); continue; } throw new Error("Empty response"); }
      try { return JSON.parse(text); }
      catch { throw new Error(`Non-JSON: ${text.slice(0, 100)}`); }
    }
    if (res.status === 429 || res.status === 503) {
      const w = 4000 * (att + 1);
      console.log(`    Rate limited — waiting ${w / 1000}s…`);
      await sleep(w);
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Auth error (${res.status}) — cookie may have expired`);
    }
    if (res.status === 404) return null;
    throw new Error(`HTTP ${res.status}`);
  }
  throw new Error("retries exhausted");
}

/**
 * Search by GrabCAD tag.
 * withStep=true adds software=step+iges filter (models with STEP/IGES files).
 */
async function searchByTag(tag, page = 1, withStep = false) {
  const params = new URLSearchParams({
    tag,
    per_page: "24",
    page: String(page),
    ...(withStep ? { software: "step+iges" } : {}),
  });
  const data = await apiGet(`${GC_API}/models?${params}`);
  if (!data) return [];
  const models = Array.isArray(data) ? data : (data.models ?? []);
  // Detect obfuscated results (numeric-only names)
  const realCount = models.filter((m) => !/^\d+$/.test(String(m.name ?? ""))).length;
  if (models.length > 3 && realCount < models.length / 2) return []; // mostly garbage
  return models.filter((m) => !/^\d+$/.test(String(m.name ?? "")));
}

async function getModelFiles(slug) {
  const url = `${GC_API}/models/${encodeURIComponent(slug)}/files`;
  // Use the model's own library page as referer — required by GrabCAD's WAF
  const res = await fetch(url, {
    headers: hdrs(`https://grabcad.com/library/${slug}`),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return data?.files ?? [];
}

function isStep(file) {
  const ext = (file.extension ?? path.extname(file.name ?? "").slice(1)).toLowerCase();
  return ext === "step" || ext === "stp";
}

function dlUrl(file) {
  return file.download_url ?? file.url ?? file.direct_url ?? null;
}

function stepExt(file) {
  const ext = (file.extension ?? path.extname(file.name ?? "").slice(1)).toLowerCase();
  return ext === "stp" ? ".stp" : ".step";
}

/**
 * Two-step GrabCAD download:
 *  1. GET download_url → JSON { url: "https://grabcad.com/cads/files/{hash}/original.step" }
 *  2. GET that URL → actual STEP file binary
 */
async function downloadFile(downloadApiUrl, slug, dest) {
  // Step 1: resolve actual CDN URL
  let cdnUrl;
  for (let att = 0; att < 3; att++) {
    let res;
    try {
      res = await fetch(downloadApiUrl, {
        headers: hdrs(`https://grabcad.com/library/${slug}`),
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) {
      if (att < 2) { await sleep(2000); continue; }
      throw new Error(`Resolve error: ${e.message}`);
    }
    if (res.ok) {
      const data = await res.json().catch(() => null);
      cdnUrl = data?.url;
      if (cdnUrl) break;
      throw new Error("download resolve returned no URL");
    }
    if (res.status === 429) { await sleep(4000 * (att + 1)); continue; }
    if (res.status === 401 || res.status === 403) throw new Error("auth failed — refresh cookie");
    throw new Error(`resolve HTTP ${res.status}`);
  }
  if (!cdnUrl) throw new Error("could not resolve CDN URL");

  // Step 2: download from CDN
  for (let att = 0; att < 3; att++) {
    let res;
    try {
      res = await fetch(cdnUrl, {
        headers: {
          "User-Agent": UA, "Accept": "*/*", "Accept-Encoding": "identity",
          "Referer": "https://grabcad.com/",
          ...(SESSION ? { "Cookie": `_grabcad_session=${SESSION}` } : {}),
        },
        redirect: "follow",
        signal: AbortSignal.timeout(120000),
      });
    } catch (e) {
      if (att < 2) { await sleep(2000); continue; }
      throw new Error(`CDN download error: ${e.message}`);
    }
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 100) throw new Error(`too small (${buf.length} B)`);
      if (buf.length > MAX_BYTES) throw new Error(`too large (${(buf.length / 1024 / 1024).toFixed(1)} MB)`);
      // Verify it's actually a STEP file
      const header = buf.slice(0, 30).toString("ascii");
      if (!header.includes("ISO-10303") && !header.includes("STEP")) {
        throw new Error("downloaded file is not a valid STEP (wrong header)");
      }
      fs.writeFileSync(dest, buf);
      return buf.length;
    }
    if (res.status === 429) { await sleep(4000 * (att + 1)); continue; }
    throw new Error(`CDN HTTP ${res.status}`);
  }
  throw new Error("CDN download retries exhausted");
}

function existingStep(cadDir) {
  try { return fs.readdirSync(cadDir).filter((f) => /\.(step|stp)$/i.test(f)).length; }
  catch { return 0; }
}

/** Categories without a curated tag list fall back to their taxonomy keywords. */
function tagsFor(cat) {
  if (CATEGORY_TAGS[cat]) return CATEGORY_TAGS[cat];
  const kw = TAXONOMY[cat]?.kw;
  if (!kw || kw.length === 0) return null;
  return { tags: kw.map((k) => k.replace(/\s+/g, "+")), stepFirst: true };
}

async function processCategory(cat) {
  const cfg = tagsFor(cat);
  if (!cfg) { console.log(`  [${cat}] No tags defined — skipping`); return 0; }

  const cadDir = path.join(ASSETS_DIR, cat, "cad");
  fs.mkdirSync(cadDir, { recursive: true });

  const have = existingStep(cadDir);
  if (have >= PER_CAT) { console.log(`  [${cat}] Already ${have} STEP files — skip`); return 0; }

  let added = 0;
  const seenSlugs = new Set();

  for (const withStep of [true, false]) {
    if (have + added >= PER_CAT) break;
    const label = withStep ? "(STEP filter)" : "(all types)";

    for (const tag of cfg.tags) {
      if (have + added >= PER_CAT) break;

      for (let page = 1; page <= 2; page++) {
        if (have + added >= PER_CAT) break;

        process.stdout.write(`  [${cat}] tag="${tag}" ${label} p${page}… `);
        let models;
        try {
          models = await searchByTag(tag, page, withStep);
        } catch (e) {
          console.log(`FAIL: ${e.message}`);
          if (e.message.includes("Auth")) return -1;
          break;
        }
        await sleep(2500); // pace search requests — GrabCAD's WAF flags bursts

        if (models.length === 0) { console.log("0 results"); break; }
        const useful = models.filter((m) => (m.downloads_count ?? 0) > 0);
        console.log(`${models.length} models (${useful.length} with downloads)`);

        for (const model of useful) {
          if (have + added >= PER_CAT) break;
          const slug = model.cached_slug ?? model.slug ?? model.id;
          if (!slug || seenSlugs.has(slug)) continue;
          seenSlugs.add(slug);

          // Fetch files for this model
          let files;
          try {
            files = await getModelFiles(slug);
            await sleep(900);
          } catch (e) {
            if (DEBUG) console.log(`    ✗ files fetch: ${e.message}`);
            continue;
          }

          const stepFiles = (files ?? []).filter(
            (f) => isStep(f) && (f.size ?? 0) < MAX_BYTES && (f.size ?? 1) > 0,
          );
          if (stepFiles.length === 0) continue;

          const file = stepFiles[0];
          const url = dlUrl(file);
          if (!url) continue;

          const ext = stepExt(file);
          const dest = path.join(cadDir, `${cat}-step-${have + added + 1}${ext}`);

          try {
            const bytes = await downloadFile(url, slug, dest);
            added++;
            console.log(`  ✓ [${cat}] +${path.basename(dest)} (${(bytes/1024/1024).toFixed(1)} MB) ← "${model.name}"`);
            await sleep(1500);
          } catch (e) {
            if (fs.existsSync(dest)) fs.unlinkSync(dest);
            if (DEBUG) console.log(`    ✗ dl "${model.name}": ${e.message}`);
          }
        }

        if (models.length < 24) break; // last page
      }
    }
  }

  if (added === 0 && have === 0) console.log(`  [${cat}] No STEP files found`);
  return added;
}

async function main() {
  const argv = process.argv.slice(2);

  const ci = argv.indexOf("--cookie");
  if (ci !== -1) { SESSION = argv[ci + 1] ?? ""; argv.splice(ci, 2); }
  if (!SESSION) SESSION = process.env.GRABCAD_SESSION ?? "";

  const pi = argv.indexOf("--per");
  if (pi !== -1) { PER_CAT = Number(argv[pi + 1]) || PER_CAT; argv.splice(pi, 2); }

  if (argv.includes("--debug")) { DEBUG = true; argv.splice(argv.indexOf("--debug"), 1); }

  const cats = argv.length > 0 ? argv : ["bicycle", "car", "motorcycle", "mountain-bike"];

  console.log("=".repeat(64));
  console.log("BNC ARC — GrabCAD STEP Downloader");
  console.log("=".repeat(64));

  if (!SESSION) {
    console.log(`
⚠  No GrabCAD session cookie provided.

   Setup:
   1. Go to https://grabcad.com/ → create FREE account → log in
   2. F12 → Application → Cookies → grabcad.com
   3. Copy "_grabcad_session" Value
   4. Run: node scripts/download-grabcad.mjs --cookie VALUE ${cats.slice(0,3).join(" ")}
`);
    process.exit(1);
  }

  console.log(`Auth    : ✓ session cookie set`);
  console.log(`Targets : ${cats.join(", ")}`);
  console.log(`Per cat : ${PER_CAT} STEP files\n`);

  // Auth test
  process.stdout.write("Testing auth… ");
  try {
    const test = await searchByTag("bicycle", 1, false);
    if (test.length === 0) throw new Error("no results");
    console.log(`OK — "${test[0].name}" ✓\n`);
  } catch (e) {
    console.error(`\n✗ Auth test failed: ${e.message}`);
    console.error("  Cookie may have expired — copy a fresh _grabcad_session from DevTools.\n");
    process.exit(1);
  }

  let totalAdded = 0;
  for (const cat of cats) {
    console.log(`\n── ${cat} ${"─".repeat(50 - cat.length)}`);
    const n = await processCategory(cat);
    if (n === -1) { console.error("\nAuth failure — exiting. Refresh cookie and retry."); break; }
    totalAdded += n;
    await sleep(3000);
  }

  console.log(`\n${"=".repeat(64)}`);
  console.log(`Done. ${totalAdded} STEP file(s) downloaded.`);
  if (totalAdded > 0) console.log("Restart backend server to regenerate cad-metadata.json caches.");
  console.log("=".repeat(64));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
