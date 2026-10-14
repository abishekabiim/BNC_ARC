/**
 * Vehicle & mechanical STEP/STP downloader for BNC ARC reference library.
 *
 * Downloads freely-licensed STEP files from public GitHub repositories into
 * backend/assets/references/{category}/cad/ for vehicle, bike, motor, bearing,
 * chain, gear, and all other mechanical categories.
 *
 * Sources (in priority order):
 *   1. Direct repo tree scan (FreeCAD-library + curated open-hardware repos)
 *      — one API call per repo, no search-API rate limit, widest coverage.
 *   2. GitHub code search (fallback for categories not covered above)
 *      — 10 req/min unauthenticated; 30/min with --token.
 *
 * Run:
 *   node scripts/download-step-vehicles.mjs
 *   node scripts/download-step-vehicles.mjs bearing chain gear  (specific categories)
 *   node scripts/download-step-vehicles.mjs --token ghp_...     (faster, more results)
 *   node scripts/download-step-vehicles.mjs --per 6 --concurrency 2
 *
 * Safe to re-run: skips categories that already have >= STEP_PER_CATEGORY STEP files.
 */

import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.join(__dirname, "..", "assets", "references");
const TAXONOMY = JSON.parse(fs.readFileSync(path.join(__dirname, "taxonomy-full.json"), "utf8"));

const UA = "BNC-ARC-ReferenceLibrary/1.0 (Vehicle STEP fetch; contact: nithishkumar.s@bncmotors.in)";

let STEP_PER_CATEGORY = 5;
let CONCURRENCY = 2;
let GH_TOKEN = "";

// ─────────────────────────────────────────────────────────────────────────────
// CURATED GITHUB REPOS — scanned directly (no search-API rate limit).
// Each repo's full file tree is fetched once; files are matched to categories
// by the keyword fragments in REPO_CATEGORY_MAP below.
// ─────────────────────────────────────────────────────────────────────────────
const DIRECT_REPOS = [
  // FreeCAD parts library — 2900+ mechanical STEP files (gears, bearings, pulleys, motors, etc.)
  { owner: "FreeCAD", repo: "FreeCAD-library", branch: "master" },
  // Ultimaker 2 3D printer hardware — 109 STEP files (bearings, shafts, pulleys, motors, fans)
  { owner: "Ultimaker", repo: "Ultimaker2", branch: "master" },
];

// Paths containing these substrings are ALWAYS skipped regardless of keyword match.
// Prevents "KeyChains/Inkscape.step" matching chain-drive, etc.
// IMPORTANT: keep these specific enough — "art" would match "Mechanical Parts"!
const PATH_BLACKLIST = [
  "keychain", "keychains", "keyring",
  "logos/", "/logo.", "icons/",
  "generic objects/keychains", "generic objects/pushpins",
  "cookie_cutter", "fossil", "skull", "statue",
  "scale models", "recycling codes",
];

// For each category, what path fragments (case-insensitive) should match
// files in the direct repos above. First match wins per file.
const REPO_PATH_MAP = {
  // ── Bearings ──────────────────────────────────────────────────────────────
  // FreeCAD library: Mechanical Parts/Bearings/*.step
  "bearing":               ["bearings/", "_bearing", "ball_bearing", "radial_bearing"],
  "linear-bearing":        ["linear_bearing", "linear bearing", "lm8uu", "lm12uu", "sc8uu"],
  "thrust-bearing":        ["thrust_bearing", "thrust bearing"],
  "needle-roller-bearing": ["needle_bearing", "needle roller"],
  "tapered-roller-bearing":["tapered_bearing", "taper bearing"],
  "wheel-hub-bearing":     ["hub_bearing", "wheel_bearing"],
  "bushing":               ["bushing", "sleeve_bearing", "bronze_bush"],
  // ── Gears ────────────────────────────────────────────────────────────────
  "gear":                  ["spur_gear", "/gear/", "Gear_M", "_gear_m", "gear_module", "cogwheel", "standard_gear"],
  "spur-gear":             ["spur_gear", "spur-gear", "SpurGear"],
  "bevel-gear":            ["bevel_gear", "bevel-gear", "BevelGear", "miter_gear"],
  "helical-gear":          ["helical_gear", "helical-gear", "HelicalGear"],
  "worm-gear":             ["worm_gear", "worm-gear", "WormGear"],
  "worm-wheel":            ["worm_wheel", "worm_drive"],
  "rack-pinion":           ["rack_pinion", "gear_rack", "RackAndPinion", "steering_rack"],
  // FreeCAD library: Mechanical Parts/Chains/Sprocket/ISO 606/ (429 files!)
  "sprocket":              ["sprocket", "chains/sprocket", "chain_wheel", "chainwheel"],
  "planetary-gearset":     ["planetary", "epicyclic"],
  "differential-gear":     ["differential_gear", "differential"],
  "ring-gear":             ["ring_gear", "internal_gear"],
  "sun-gear":              ["sun_gear", "planetary_sun"],
  // ── Power transmission ────────────────────────────────────────────────────
  // FreeCAD library: Mechanical Parts/Pulleys/ (GT2Pulley-V2.stp, GT2_16T.step etc.)
  // Ultimaker: 1165_Timing_Pulley_5mm_Shaft_GT2_(x2)/, 1166_Timing_Pulley_8mm_Shaft_GT2_(x8)/
  "pulley":                ["pulleys/", "gt2pulley", "gt2_16", "v_belt_pulley", "sheave", "timing_pulley"],
  "idler-pulley":          ["idler_pulley", "tensioner"],
  // FreeCAD has no bicycle chain files; chainring = sprocket-like
  "chain-drive":           ["roller_chain", "chainring", "chain_drive", "drive_chain"],
  // FreeCAD library: timing belt pulleys under Pulleys/
  "timing-belt":           ["timing_belt", "gt2_belt", "gt2pulley", "toothed_belt"],
  "coupling":              ["coupling", "shaft_coupling"],
  "flywheel":              ["flywheel"],
  "torque-converter":      ["torque_converter"],
  "clutch":                ["clutch"],
  "freewheel":             ["freewheel", "ratchet_hub"],
  // ── Shafts & axles ────────────────────────────────────────────────────────
  // FreeCAD: Mechanical Parts/Axes Holder/ (SK8, SC8UU, shaftcoupler)
  // Ultimaker: 1011_Y-linear_shaft_(x2)/, 1169_Z-linear_Shaft_(x2)/
  "shaft":                 ["shaftcoupler", "shaft coupler", "sk8", "sc8uu", "axle_shaft", "drive_shaft", "linear_shaft", "z-linear"],
  "lead-screw":            ["lead_screw", "acme_screw", "ball_screw"],
  "cv-axle":               ["cv_axle", "cv_joint"],
  "splined-shaft":         ["splined_shaft", "spline"],
  "keyed-hub":             ["keyed_hub", "keyway"],
  // ── Bicycle ───────────────────────────────────────────────────────────────
  "bicycle":               ["bicycle", "bike_", "_bike", "cycle"],
  "bicycle-frame":         ["bicycle_frame", "bike_frame", "frame_bicycle"],
  "bicycle-derailleur":    ["derailleur", "derailer"],
  "bicycle-pedal":         ["bicycle_pedal", "bike_pedal", "pedal_crank"],
  "handlebar":             ["handlebar", "handle_bar", "stem_handlebar"],
  // ── Brakes ────────────────────────────────────────────────────────────────
  "brake-caliper":         ["brake_caliper", "caliper_brake"],
  "brake-disc":            ["brake_disc", "rotor_brake", "brake_rotor"],
  "brake-drum":            ["brake_drum", "drum_brake"],
  "brake-pad":             ["brake_pad", "disc_pad"],
  "brake-booster":         ["brake_booster", "vacuum_booster"],
  // ── Suspension ────────────────────────────────────────────────────────────
  "coil-spring-suspension":["coil_spring", "suspension_spring"],
  "shock-absorber":        ["shock_absorber", "strut", "damper"],
  "control-arm":           ["control_arm", "wishbone", "a_arm"],
  "ball-joint":            ["ball_joint", "ball joint"],
  "leaf-spring":           ["leaf_spring"],
  // ── Engine & drivetrain ───────────────────────────────────────────────────
  "engine":                ["engine", "motor_combustion", "cylinder_block"],
  "piston":                ["piston"],
  "crankshaft":            ["crankshaft", "crank_shaft"],
  "camshaft":              ["camshaft", "cam_shaft"],
  "connecting-rod":        ["connecting_rod", "con_rod", "conrod"],
  "flywheel":              ["flywheel"],
  "gearbox":               ["gearbox", "transmission", "gear_box"],
  "starter-motor":         ["starter_motor", "car_starter"],
  "alternator":            ["alternator"],
  "carburetor":            ["carburetor", "carburettor"],
  "throttle-body":         ["throttle_body", "throttle valve"],
  "fuel-pump":             ["fuel_pump", "petrol_pump"],
  "water-pump-auto":       ["water_pump", "coolant_pump"],
  "oil-filter":            ["oil_filter"],
  "radiator":              ["radiator"],
  // ── Electric motor / EV ───────────────────────────────────────────────────
  // FreeCAD: Electronics Parts/Motors/DC motor/ (Motor-CC-12V-MITSUMI, FAULHABER, DCMotorEncoder)
  // Ultimaker: 1179_Feeder_Motor_(x1)/, 1182_X,Y_Motor_(x2)/
  "motor-electric":        ["motors/dc", "motors/", "motor-cc", "dcmotor", "dcmotorencoder", "faulhaber", "mabuchi", "brushless", "_motor_", "feeder_motor", "stepper_motor"],
  // FreeCAD library: Electrical Parts/Servos/ (Emax-ES08A, Futaba3003, SpringRC, Servo-sg90)
  "servo":                 ["servos/", "servo-", "emax-", "futaba", "springrc", "servo_sg90", "sg90"],
  "engine-mount":          ["engine_mount", "motor_mount"],
  // ── Wheels & tyres ────────────────────────────────────────────────────────
  "wheel-rim":             ["wheel_rim", "alloy_wheel", "car_rim"],
  "wheel-hub":             ["wheel_hub", "hub_assembly"],
  "tire":                  ["tire_m", "tyre_m", "car_tyre", "car_tire"],
  "hubcap":                ["hubcap", "wheel_cover"],
  "lug-nut":               ["lug_nut", "wheel_nut"],
  // ── Steering ──────────────────────────────────────────────────────────────
  "steering-wheel":        ["steering_wheel", "steeringwheel"],
  "rack-pinion":           ["steering_rack", "rack_pinion"],
  // ── Lights ────────────────────────────────────────────────────────────────
  "headlight":             ["headlight", "headlamp", "automotive_light", "front_light"],
  "taillight":             ["taillight", "tail_light", "tail_lamp"],
  "lamp":                  ["desk_lamp", "floor_lamp", "table_lamp", "ceiling_lamp", "pendant_lamp", "lamp_shade"],
  // ── Vehicle body ──────────────────────────────────────────────────────────
  "car":                   ["car_body", "automobile", "vehicle_body"],
  "bumper":                ["bumper", "front_bumper"],
  "side-mirror":           ["side_mirror", "wing_mirror", "exterior_mirror"],
  "windshield-wiper":      ["wiper", "windshield_wiper"],
  "spoiler-airbrake":      ["spoiler", "airbrake"],
  // ── Motorcycle ────────────────────────────────────────────────────────────
  "motorcycle":            ["motorcycle", "motorbike", "moto_"],
  "fork":                  ["front_fork", "suspension_fork"],
  // ── Go-kart ───────────────────────────────────────────────────────────────
  "go-kart":               ["go_kart", "gokart"],
  // ── Fasteners — FreeCAD naming: DIN/ISO standard codes ──────────────────
  // FreeCAD: Mechanical Parts/Fasteners/Bolts & Screws/Metric/*.step
  "screw":      ["_screw_", "setscrew", "iso10642", "socket_countersunk", "cap_screw", "din913"],
  "bolt":       ["hex_head_cap_screw", "iso4017", "iso4014", "din931", "din933", "hex_bolt"],
  "set-screw":  ["setscrew", "din913"],
  // FreeCAD: Mechanical Parts/Fasteners/Nuts/Metric/*.step
  "nut":        ["_hex_nut", "nyloc", "iso4032", "nut_m", "nut tuerca", "din934"],
  // FreeCAD: Mechanical Parts/Fasteners/Washers/Metric/*.step
  "washer":     ["_washer", "flat_washer", "grower_washer", "din125", "din127"],
  // FreeCAD: Mechanical Parts/Fasteners/RetainingRings/Metric/*.step
  "circlip":    ["retainingring", "retaining_ring", "din471", "circlip", "snap_ring"],
  // FreeCAD: Mechanical Parts/Fasteners/Standoff/
  "standoff":   ["standoff", "hex-standoff", "hex_standoff"],
  // FreeCAD: Mechanical Parts/Fasteners/Shaft Couplers & Dowel Pins/
  "dowel-pin":  ["dowelpin_", "dowel_pin", "shaft_couplers", "dowelpin"],
  "coupling":   ["shaft_coupler", "shaftcoupler", "zaxis_coupling", "hirth-joint"],
  // FreeCAD: Mechanical Parts/Fasteners/Z_Axis/ (TR8 = trapezoidal lead screw)
  "lead-screw": ["tr8x", "z_axis", "zaxis_threaded", "threaded_rod", "acme_screw", "lead_screw"],
  // Industrial Design in FreeCAD
  "chair":      ["industrial design/chairs", "chair.step", "chair_"],
  "table":      ["industrial design/tables", "table.step", "generic_table"],
  "hinge":      ["hinge/", "rustic_hinge"],
  "lock":       ["locks/", "cabinet_lock"],
  // Misc mechanical — Ultimaker: 1152_Table_Spring_D2150_(x3)/, 1168_Sliding_Block_Spring_(x4)/
  "spring":     ["compression_spring", "coil_spring", "helical_spring", "_spring_", "table_spring", "block_spring"],
  // Ultimaker: 1329_Dual_fan_bracket_(x1)/
  "bracket":    ["fan_bracket", "dual_fan_bracket", "bracket_", "_bracket"],
  "torsion-spring": ["torsion_spring"],
  // Avoid matching "camera" — use underscore-separated terms only
  "cam":        ["disc_cam", "mechanical_cam", "cam_mechanism", "plate_cam", "eccentric_cam"],
  "camshaft":   ["camshaft", "cam_shaft"],
  "rocker-arm": ["rocker_arm"],
  "universal-joint": ["universal_joint", "u_joint", "cardan"],
  "cv-boot":    ["cv_boot", "axle_boot"],
  "hose-clamp": ["hose_clamp", "worm_gear_clamp"],
  "clevis":     ["clevis", "yoke_"],
  "bell-crank": ["bell_crank", "bellcrank"],
  "cam-follower": ["cam_follower", "roller_follower"],
  // Ultimaker: 1313_Model_Cooling_Fan_12VDC_(x2)/, 1330_Hot-end_Cooling_Fan_5VDC_(x1)/
  "cooling-fan":  ["cooling_fan", "_fan_12v", "_fan_5v", "hot_end_fan", "model_cooling_fan"],
};

// ─────────────────────────────────────────────────────────────────────────────
// GITHUB CODE SEARCH QUERIES — for categories with no direct-repo match.
// GitHub code search finds actual file names containing these terms.
// Format: { category: ["query1", "query2", ...] }
// ─────────────────────────────────────────────────────────────────────────────
const SEARCH_QUERIES = {
  "bearing":            ["ball bearing cad", "deep groove bearing"],
  "chain-drive":        ["roller chain bicycle", "chain drive cad"],
  "sprocket":           ["sprocket chain bicycle cad"],
  "bicycle":            ["bicycle frame step cad", "bike frame assembly"],
  "bicycle-frame":      ["bicycle frame step"],
  "bicycle-derailleur": ["derailleur bicycle cad"],
  "motor-electric":     ["electric motor step cad", "brushless motor"],
  "car":                ["car body step cad", "automotive body"],
  "headlight":          ["headlight step cad automotive"],
  "gear":               ["spur gear step cad"],
  "spur-gear":          ["spur gear step cad"],
  "helical-gear":       ["helical gear step"],
  "bevel-gear":         ["bevel gear step cad"],
  "shaft":              ["drive shaft step cad"],
  "pulley":             ["pulley v-belt step cad"],
  "brake-disc":         ["brake rotor disc step cad"],
  "shock-absorber":     ["shock absorber step cad"],
  "wheel-rim":          ["alloy wheel rim step cad"],
  "motorcycle":         ["motorcycle frame step cad"],
  "piston":             ["engine piston step cad"],
  "crankshaft":         ["crankshaft step cad"],
  "gearbox":            ["gearbox step cad transmission"],
  "motor-electric":     ["electric motor bldc step cad"],
  "spring":             ["compression spring step cad"],
  "universal-joint":    ["universal joint cardan step"],
  "connecting-rod":     ["connecting rod conrod step cad"],
  "steering-wheel":     ["steering wheel step cad"],
  "tire":               ["tire tyre step cad"],
  "wheel-hub":          ["wheel hub assembly step"],
  "fuel-pump":          ["fuel pump step cad"],
  "alternator":         ["alternator step cad"],
  "engine":             ["engine block step cad"],
  "cam":                ["disc cam step cad"],
  "rocker-arm":         ["rocker arm step cad valve"],
  "fork":               ["suspension fork bicycle step"],
  "handlebar":          ["handlebar bicycle step cad"],
  "go-kart":            ["go kart chassis step cad"],
  "suspension":         ["suspension assembly step cad"],
  "brake-caliper":      ["brake caliper step cad"],
  "differential-gear":  ["differential gear step cad"],
  "planetary-gearset":  ["planetary gear step cad"],
  "coil-spring-suspension": ["coil spring suspension step"],
  "ball-joint":         ["ball joint suspension step"],
  "cv-axle":            ["cv axle joint step cad"],
  "torque-converter":   ["torque converter step cad"],
  "gearbox":            ["gearbox transmission step cad"],
  "water-pump-auto":    ["water pump coolant step cad"],
  "timing-chain":       ["timing chain step cad"],
  "flywheel":           ["flywheel step cad"],
  "starter-motor":      ["starter motor step cad"],
  "oil-filter":         ["oil filter step cad"],
};

// ─────────────────────────────────────────────────────────────────────────────
// Utility helpers
// ─────────────────────────────────────────────────────────────────────────────
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function ghHeaders() {
  const h = { "User-Agent": UA, "Accept": "application/vnd.github.v3+json" };
  if (GH_TOKEN) h["Authorization"] = `token ${GH_TOKEN}`;
  return h;
}

async function ghGet(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: ghHeaders() });
    if (res.ok) return res.json();
    if (res.status === 403 || res.status === 429) {
      const retryAfter = Number(res.headers.get("retry-after") || "60");
      console.warn(`  Rate limited — waiting ${retryAfter}s…`);
      await sleep(retryAfter * 1000);
      continue;
    }
    if (res.status >= 500) { await sleep(2000 * (attempt + 1)); continue; }
    throw new Error(`GitHub API ${res.status} for ${url}`);
  }
  throw new Error("GitHub retries exhausted");
}

async function downloadRaw(rawUrl, destPath) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(rawUrl, { headers: { "User-Agent": UA } });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 200) throw new Error("too small");
      const header = buf.slice(0, 50).toString("ascii");
      if (!header.includes("ISO-10303-21")) throw new Error("not a STEP file");
      if (buf.length > 30 * 1024 * 1024) throw new Error("file too large (>30MB)");
      // Reject files whose product name is a generic FreeCAD operation name
      if (!isProductNameAcceptable(buf)) throw new Error("generic/unnamed model (Pad, Cut, Body…)");
      fs.writeFileSync(destPath, buf);
      return buf.length;
    }
    if (res.status === 429 || res.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
    throw new Error(`download ${res.status}`);
  }
  throw new Error("download retries exhausted");
}

function existingStepCount(cadDir) {
  try {
    return fs.readdirSync(cadDir).filter((f) => /\.(step|stp)$/i.test(f)).length;
  } catch { return 0; }
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 1 — Direct repo tree scan
// ─────────────────────────────────────────────────────────────────────────────

const TREE_CACHE_DIR = path.join(__dirname, "..", ".step-tree-cache");
const TREE_CACHE_TTL = 6 * 60 * 60 * 1000; // 6 hours

/** Get the full recursive file tree for a GitHub repo (cached 6 h to save API quota). */
async function getRepoTree(owner, repo, branch) {
  fs.mkdirSync(TREE_CACHE_DIR, { recursive: true });
  const cacheFile = path.join(TREE_CACHE_DIR, `${owner}__${repo}__${branch}.json`);
  try {
    const stat = fs.statSync(cacheFile);
    if (Date.now() - stat.mtimeMs < TREE_CACHE_TTL) {
      console.log(`  Using cached tree for ${owner}/${repo}@${branch}…`);
      return JSON.parse(fs.readFileSync(cacheFile, "utf8"));
    }
  } catch { /* cache miss */ }
  console.log(`  Fetching tree for ${owner}/${repo}@${branch}…`);
  const data = await ghGet(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`
  );
  if (data.truncated) {
    console.warn(`  Warning: tree truncated for ${owner}/${repo} — some files may be missed.`);
  }
  const files = (data.tree ?? []).filter(
    (f) => f.type === "blob" && /\.(step|stp)$/i.test(f.path)
  );
  fs.writeFileSync(cacheFile, JSON.stringify(files));
  return files;
}

// Generic FreeCAD product names that mean "unnamed object" — reject these.
const GENERIC_PRODUCT_NAMES = new Set([
  "pad", "pad001", "pad002", "pad003", "cut", "cut001", "cut002",
  "body", "part", "solid", "shape", "model", "object", "mesh",
  "fusion001", "revolve", "extrude", "boolean", "mirror", "array",
  "sweep", "loft", "pocket", "chamfer", "fillet",
]);

/**
 * Verify a downloaded STEP file's product name is meaningful for the given category.
 * Returns false if the file should be rejected (generic/unnamed model).
 */
function isProductNameAcceptable(buf) {
  try {
    const text = buf.slice(0, 4000).toString("ascii");
    const match = text.match(/PRODUCT\s*\(\s*'([^']{1,80})'/);
    if (!match) return true; // no PRODUCT line — might be a simple model, keep it
    const name = match[1].toLowerCase().trim();
    if (GENERIC_PRODUCT_NAMES.has(name)) return false;
    if (/^(pad|cut|body|part|solid|shape|object)\d*$/i.test(name)) return false;
    return true;
  } catch {
    return true; // can't parse — optimistic keep
  }
}

/**
 * Match a file path to a category using REPO_PATH_MAP fragments.
 * Rejects paths that hit PATH_BLACKLIST (keychains, logos, etc.).
 * Prioritises matches in the FILE NAME over directory path for precision.
 */
function matchPathToCategory(filePath) {
  const pathLower = filePath.toLowerCase();
  // Reject blacklisted directories/filenames first
  for (const bad of PATH_BLACKLIST) {
    if (pathLower.includes(bad)) return null;
  }
  const p = path.posix;
  const filename = p.basename(filePath).toLowerCase().replace(/[-. ]/g, "_");
  // Keep spaces in dirLower for patterns like "dc motor" or "axes holder"
  const dirLower = p.dirname(filePath).toLowerCase();
  const dirNorm = dirLower.replace(/[-]/g, "_");
  let bestCategory = null;
  let bestScore = 0;
  for (const [cat, fragments] of Object.entries(REPO_PATH_MAP)) {
    for (const frag of fragments) {
      const f = frag.toLowerCase();
      const fNorm = f.replace(/[-. ]/g, "_");
      const inFilename = filename.includes(fNorm);
      const inDir = dirLower.includes(f) || dirNorm.includes(fNorm);
      if (!inFilename && !inDir) continue;
      // filename match = higher specificity than directory match
      const score = f.length * (inFilename ? 3 : 1);
      if (score > bestScore) {
        bestScore = score;
        bestCategory = cat;
      }
    }
  }
  return bestCategory;
}

async function runDirectScan(only, stats) {
  // Build category set to fill
  const need = new Set(Object.keys(TAXONOMY).filter((c) => {
    if (only.length > 0 && !only.includes(c)) return false;
    const cadDir = path.join(ASSETS_DIR, c, "cad");
    return existingStepCount(cadDir) < STEP_PER_CATEGORY;
  }));

  if (need.size === 0) return;
  console.log(`\nPhase 1 (direct repo scan): ${need.size} categories need STEP files.\n`);

  for (const { owner, repo, branch } of DIRECT_REPOS) {
    let tree;
    try {
      tree = await getRepoTree(owner, repo, branch);
    } catch (e) {
      console.warn(`  Skipping ${owner}/${repo}: ${e.message}`);
      continue;
    }
    console.log(`  ${tree.length} STEP/STP files found in ${owner}/${repo}.\n`);

    // Group files by matched category
    const byCategory = {};
    for (const file of tree) {
      const cat = matchPathToCategory(file.path);
      if (!cat || !need.has(cat)) continue;
      if (!byCategory[cat]) byCategory[cat] = [];
      byCategory[cat].push(file);
    }

    for (const [cat, files] of Object.entries(byCategory)) {
      const cadDir = path.join(ASSETS_DIR, cat, "cad");
      fs.mkdirSync(cadDir, { recursive: true });
      let count = existingStepCount(cadDir);
      if (count >= STEP_PER_CATEGORY) { need.delete(cat); continue; }

      for (const file of files) {
        if (count >= STEP_PER_CATEGORY) break;
        const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${file.path}`;
        const dest = path.join(cadDir, `${cat}-step-${count + 1}.step`);
        try {
          const bytes = await downloadRaw(rawUrl, dest);
          count++;
          stats.added++;
          console.log(`  [${cat}] +step-${count}.step (${(bytes / 1024).toFixed(0)} KB) ← ${path.basename(file.path)}`);
          await sleep(100);
        } catch (e) {
          // skip — wrong format or download error
        }
      }

      if (count >= STEP_PER_CATEGORY) {
        need.delete(cat);
        stats.filled++;
      }
      if (count > 0) stats.withStep.add(cat);
    }

    await sleep(300);
  }

  // Update 'need' for Phase 2
  for (const cat of [...need]) {
    const cadDir = path.join(ASSETS_DIR, cat, "cad");
    if (existingStepCount(cadDir) >= STEP_PER_CATEGORY) need.delete(cat);
  }
  return need;
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 2 — GitHub code search
// ─────────────────────────────────────────────────────────────────────────────

async function searchGitHub(query) {
  const url = `https://api.github.com/search/code?q=${encodeURIComponent(query + " extension:step")}&per_page=10&sort=indexed`;
  try {
    const data = await ghGet(url);
    return data.items ?? [];
  } catch (e) {
    console.warn(`  Search failed for "${query}": ${e.message}`);
    return [];
  }
}

async function getBlobDownloadUrl(apiUrl) {
  const data = await ghGet(apiUrl);
  return data.download_url ?? null;
}

async function runCodeSearch(remainingCategories, only, stats) {
  const targets = [...remainingCategories].filter((c) => {
    if (only.length > 0 && !only.includes(c)) return false;
    return true;
  });

  if (targets.length === 0) return;

  if (!GH_TOKEN) {
    console.log(`\nPhase 2 (GitHub code search): ${targets.length} categories remain but no --token provided.`);
    console.log(`  Skipping code search — run with --token ghp_... to enable.\n`);
    return;
  }

  const rateDelay = 2100; // ms between searches (30/min with token)
  console.log(`\nPhase 2 (GitHub code search): ${targets.length} categories remain.`);
  console.log(`Rate: ~30/min (token) — est. ${Math.ceil(targets.length * rateDelay / 60000)} min\n`);

  for (const cat of targets) {
    const cadDir = path.join(ASSETS_DIR, cat, "cad");
    const have = existingStepCount(cadDir);
    if (have >= STEP_PER_CATEGORY) { stats.filled++; continue; }
    fs.mkdirSync(cadDir, { recursive: true });

    // Get queries for this category: from SEARCH_QUERIES map, then TAXONOMY kw fallback
    const def = TAXONOMY[cat] ?? {};
    const queries = SEARCH_QUERIES[cat]
      ? SEARCH_QUERIES[cat]
      : [...new Set([...(def.q ?? []), ...(def.kw ?? [])])].slice(0, 2);

    let count = have;
    for (const q of queries) {
      if (count >= STEP_PER_CATEGORY) break;
      await sleep(rateDelay);

      const items = await searchGitHub(q);
      for (const item of items) {
        if (count >= STEP_PER_CATEGORY) break;
        if (!item.url) continue;
        try {
          await sleep(200);
          const downloadUrl = await getBlobDownloadUrl(item.url);
          if (!downloadUrl) continue;
          const dest = path.join(cadDir, `${cat}-step-${count + 1}.step`);
          const bytes = await downloadRaw(downloadUrl, dest);
          count++;
          stats.added++;
          console.log(`  [${cat}] +step-${count}.step (${(bytes / 1024).toFixed(0)} KB) ← ${item.repository?.full_name}/${item.name}`);
        } catch {
          // skip bad file
        }
      }
    }

    if (count > have) {
      stats.withStep.add(cat);
      console.log(`  → ${cat}: ${count - have} new STEP files (total ${count})`);
    } else {
      console.log(`  → ${cat}: no STEP files found on GitHub`);
      stats.notFound++;
    }
    if (count >= STEP_PER_CATEGORY) stats.filled++;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────
async function main() {
  const args = process.argv.slice(2);

  const pi = args.indexOf("--per"); if (pi !== -1) { STEP_PER_CATEGORY = Number(args[pi + 1]) || STEP_PER_CATEGORY; args.splice(pi, 2); }
  const ci = args.indexOf("--concurrency"); if (ci !== -1) { CONCURRENCY = Number(args[ci + 1]) || CONCURRENCY; args.splice(ci, 2); }
  const ti = args.indexOf("--token"); if (ti !== -1) { GH_TOKEN = args[ti + 1] || ""; args.splice(ti, 2); }
  const only = args.filter((a) => !a.startsWith("--"));

  console.log("=================================================================");
  console.log("BNC ARC — Vehicle & Mechanical STEP Reference Downloader");
  console.log("=================================================================");
  console.log(`Target: ${STEP_PER_CATEGORY} STEP files per category`);
  console.log(`Auth: ${GH_TOKEN ? "GitHub token set ✓" : "unauthenticated (10 searches/min)"}`);
  if (only.length > 0) console.log(`Filter: ${only.join(", ")}`);
  console.log();

  const stats = { added: 0, filled: 0, notFound: 0, withStep: new Set() };

  // Phase 1: Direct repo tree scan (fast, no search API)
  const remaining = await runDirectScan(only, stats);

  // Phase 2: GitHub code search for anything still empty
  if (remaining && remaining.size > 0) {
    await runCodeSearch(remaining, only, stats);
  }

  console.log("\n=================================================================");
  console.log(`Done!`);
  console.log(`  STEP files downloaded : ${stats.added}`);
  console.log(`  Categories filled     : ${stats.filled}`);
  console.log(`  Categories with STEP  : ${stats.withStep.size}`);
  console.log(`  No source found       : ${stats.notFound}`);
  console.log("=================================================================");
}

main().catch((e) => { console.error(e); process.exit(1); });
