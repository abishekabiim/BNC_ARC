/**
 * Open-source STEP (B-Rep CAD) downloader.
 *
 * Real .step models > photos for accuracy. The only large, FREE, legally-usable,
 * automatable source of true B-Rep STEP is the KiCad 3D library (CC-BY-SA), which
 * covers ELECTRONIC components extremely well (connectors, ICs, capacitors,
 * resistors, diodes, transistors, LEDs, relays, switches, crystals, fuses, …).
 *
 * Branded products & most mechanical parts have NO free auto-downloadable STEP
 * (GrabCAD/McMaster/TraceParts are login-gated + ToS-restricted) — those keep
 * using photos (+ the Wikimedia STL where present).
 *
 * Saves to backend/assets/references/{category}/cad/{category}-step-N.step.
 * Needs scripts/taxonomy-full.json.
 *
 * Run:  node scripts/download-step.mjs                 (all matchable categories)
 *       node scripts/download-step.mjs capacitor led   (only these)
 *       node scripts/download-step.mjs --per 4 --concurrency 3
 */

import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.join(__dirname, "..", "assets", "references");
const TAXONOMY = JSON.parse(fs.readFileSync(path.join(__dirname, "taxonomy-full.json"), "utf8"));

const PROJECT = "kicad%2Flibraries%2Fkicad-packages3D";
const TREE_API = `https://gitlab.com/api/v4/projects/${PROJECT}/repository/tree`;
const RAW_BASE = `https://gitlab.com/kicad/libraries/kicad-packages3D/-/raw/master`;
const UA = "BNC-ARC-ReferenceLibrary/1.0 (CAD step fetch; contact: nithishkumar.s@bncmotors.in)";

let STEP_PER_CATEGORY = 4;
let CONCURRENCY = 3;

// EXPLICIT allowlist: ONLY genuine electronic-component categories map to KiCad,
// each to curated folder-name fragments. Keyword auto-matching produced wrong
// cross-domain hits (drill→Power_Module, valve→vacuum-tube Valve, oil-filter→EMI
// Filter), so we never auto-match — a category gets STEP only if it's listed here.
// Mechanical/consumer categories correctly get no STEP (no free CAD exists).
const COMPONENT_MAP = {
  // connectors / interconnect
  connector: ["Connector"], "idc-ribbon-connector": ["Connector_IDC", "Connector"],
  "header-pins": ["Connector_PinHeader", "Connector_PinSocket"], "terminal-block": ["TerminalBlock"],
  // power / passives
  battery: ["Battery"], heatsink: ["Heatsink"],
  transformer: ["Transformer_SMD", "Transformer_THT"],
  varistor: ["Varistor"], "ferrite-bead": ["Ferrite"],
  // LEDs / display
  led: ["LED_SMD", "LED_THT"], "led-strip": ["LED_SMD", "LED_THT"], "ring-light": ["LED_SMD", "LED_THT"],
  "seven-segment-display": ["Display_7Segment", "Display"],
  // relays / switches / buttons
  relay: ["Relay_SMD", "Relay_THT"], switch: ["Switch", "Button_Switch"],
  "dip-switch": ["Button_Switch"], "tactile-push-button": ["Button_Switch"], "push-button-cap": ["Button_Switch"],
  // capacitors
  capacitor: ["Capacitor_SMD", "Capacitor_THT"], "ceramic-capacitor": ["Capacitor_SMD", "Capacitor_THT"],
  "electrolytic-capacitor": ["Capacitor_THT", "Capacitor_SMD"], "tantalum-capacitor": ["Capacitor_Tantalum"],
  "film-capacitor": ["Capacitor_THT"], "variable-capacitor": ["Capacitor_THT"],
  // resistors
  resistor: ["Resistor_SMD", "Resistor_THT"], "through-hole-resistor": ["Resistor_THT"],
  "smd-resistor": ["Resistor_SMD"], "wirewound-resistor": ["Resistor_THT"], "resistor-network": ["Resistor_THT", "Resistor_SMD"],
  // inductors
  inductor: ["Inductor_SMD", "Inductor_THT"], "toroidal-inductor": ["Inductor_THT", "Inductor_SMD"],
  "power-inductor": ["Inductor_SMD", "Inductor_THT"], "choke-coil": ["Inductor_THT", "Inductor_SMD"],
  // diodes
  diode: ["Diode_SMD", "Diode_THT"], "rectifier-diode": ["Diode_THT", "Diode_SMD"],
  "zener-diode": ["Diode_SMD", "Diode_THT"], "schottky-diode": ["Diode_SMD", "Diode_THT"], photodiode: ["Diode_SMD", "Diode_THT"],
  // transistors / ICs
  transistor: ["Package_TO_SOT"], "bjt-transistor": ["Package_TO_SOT"], mosfet: ["Package_TO_SOT"],
  microcontroller: ["Package_QFP", "Package_DIP", "Package_BGA", "Package_QFN"],
  "ic-chip": ["Package_DIP", "Package_SO", "Package_QFP", "Package_BGA"],
  "integrated-circuit": ["Package_DIP", "Package_SO", "Package_QFP", "Package_BGA"],
  "voltage-regulator": ["Package_TO_SOT"], "linear-voltage-regulator": ["Package_TO_SOT"],
  "igbt-module": ["Transistor_Power_Module"], "buck-converter-module": ["Converter_DCDC", "Converter_ACDC"],
  // potentiometers
  potentiometer: ["Potentiometer_SMD", "Potentiometer_THT"], "trimmer-potentiometer": ["Potentiometer_SMD", "Potentiometer_THT"],
  "rotary-potentiometer": ["Potentiometer_THT"], "slide-potentiometer": ["Potentiometer_THT", "Potentiometer_SMD"],
  // fuses
  fuse: ["Fuse"], "glass-tube-fuse": ["Fuse"], "blade-fuse": ["Fuse"], "resettable-fuse": ["Fuse"],
  // oscillators / sound
  "crystal-oscillator": ["Crystal", "Oscillator"], "oscillator-can": ["Oscillator", "Crystal"],
  "piezo-buzzer": ["Buzzer_Beeper"], buzzer: ["Buzzer_Beeper"],
};

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function gitlab(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.ok) return res.json();
    if (res.status === 429 || res.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
    throw new Error(`gitlab ${res.status}`);
  }
  throw new Error("gitlab retries exhausted");
}

/** All top-level *.3dshapes folder names in the KiCad library. */
async function listShapeFolders() {
  const folders = [];
  for (let page = 1; page <= 10; page++) {
    const arr = await gitlab(`${TREE_API}?per_page=100&page=${page}&ref=master`);
    if (!Array.isArray(arr) || arr.length === 0) break;
    for (const e of arr) if (e.type === "tree" && /\.3dshapes$/i.test(e.name)) folders.push(e.name);
    if (arr.length < 100) break;
    await sleep(200);
  }
  return folders;
}

/** .step file names inside a given .3dshapes folder. */
async function listSteps(folder) {
  const out = [];
  for (let page = 1; page <= 6; page++) {
    const arr = await gitlab(`${TREE_API}?path=${encodeURIComponent(folder)}&per_page=100&page=${page}&ref=master`);
    if (!Array.isArray(arr) || arr.length === 0) break;
    for (const e of arr) if (e.type === "blob" && /\.step$/i.test(e.name)) out.push(e.name);
    if (arr.length < 100) break;
    await sleep(150);
  }
  return out;
}

async function downloadStep(folder, file, destPath) {
  const url = `${RAW_BASE}/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      // STEP files start with "ISO-10303-21" — sanity check we got real geometry.
      if (buf.length < 500 || !buf.slice(0, 40).toString("ascii").includes("ISO-10303-21")) throw new Error("not a STEP");
      fs.writeFileSync(destPath, buf);
      return buf.length;
    }
    if (res.status === 429 || res.status >= 500) { await sleep(1000 * (attempt + 1)); continue; }
    throw new Error(`dl ${res.status}`);
  }
  throw new Error("dl retries exhausted");
}

/** Folders for a category — ONLY via the curated COMPONENT_MAP (no auto-matching). */
function matchFolders(category, _def, folders) {
  const fragments = COMPONENT_MAP[category];
  if (!fragments) return [];
  const matched = [];
  for (const f of folders) {
    const fl = f.toLowerCase();
    if (fragments.some((fr) => fl.includes(fr.toLowerCase()))) matched.push(f);
  }
  return matched;
}

function existingStep(cadDir) {
  try { return fs.readdirSync(cadDir).filter((f) => /\.step$/i.test(f)).length; }
  catch { return 0; }
}

async function processCategory(category, def, folders) {
  const matched = matchFolders(category, def, folders);
  if (matched.length === 0) return { category, count: 0, added: 0, matched: 0 };

  const cadDir = path.join(ASSETS_DIR, category, "cad");
  fs.mkdirSync(cadDir, { recursive: true });
  let count = existingStep(cadDir);
  if (count >= STEP_PER_CATEGORY) return { category, count, added: 0, matched: matched.length };

  // Collect candidate (folder,file) pairs, spread across matched folders.
  const candidates = [];
  for (const folder of matched.slice(0, 6)) {
    try {
      const steps = await listSteps(folder);
      for (const s of steps) candidates.push({ folder, file: s });
    } catch { /* skip folder */ }
    await sleep(120);
    if (candidates.length > STEP_PER_CATEGORY * 8) break;
  }
  // Prefer variety: round-robin-ish by just taking spread samples.
  const step = Math.max(1, Math.floor(candidates.length / Math.max(1, STEP_PER_CATEGORY)));
  const picks = [];
  for (let i = 0; i < candidates.length && picks.length < STEP_PER_CATEGORY * 2; i += step) picks.push(candidates[i]);
  for (const c of candidates) if (picks.length < STEP_PER_CATEGORY * 2 && !picks.includes(c)) picks.push(c);

  let added = 0;
  for (const { folder, file } of picks) {
    if (count >= STEP_PER_CATEGORY) break;
    const dest = path.join(cadDir, `${category}-step-${count + 1}.step`);
    try {
      const bytes = await downloadStep(folder, file, dest);
      count++; added++;
      console.log(`  ${category}: +${path.basename(dest)} (${(bytes / 1024).toFixed(0)} KB) [${folder}]`);
      await sleep(120);
    } catch { /* skip */ }
  }
  return { category, count, added, matched: matched.length };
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
  const pi = args.indexOf("--per"); if (pi !== -1) { STEP_PER_CATEGORY = Number(args[pi + 1]) || STEP_PER_CATEGORY; args.splice(pi, 2); }
  const ci = args.indexOf("--concurrency"); if (ci !== -1) { CONCURRENCY = Number(args[ci + 1]) || CONCURRENCY; args.splice(ci, 2); }
  const only = args;

  console.log("Listing KiCad 3D library folders…");
  const folders = await listShapeFolders();
  console.log(`Found ${folders.length} component folders.\n`);

  const entries = Object.entries(TAXONOMY).filter(([c]) => only.length === 0 || only.includes(c));
  // Pre-filter to categories that match at least one KiCad folder (saves time).
  const matchable = entries.filter(([c, def]) => matchFolders(c, def, folders).length > 0);
  console.log(`${matchable.length}/${entries.length} categories match KiCad components — fetching up to ${STEP_PER_CATEGORY} STEP each.\n`);

  let totalAdded = 0, withStep = 0, done = 0;
  await runPool(matchable, async ([category, def]) => {
    const r = await processCategory(category, def, folders);
    totalAdded += r.added;
    if (r.count > 0) withStep++;
    done++;
    if (done % 20 === 0) console.log(`--- progress ${done}/${matchable.length}, ${totalAdded} STEP so far ---`);
  }, CONCURRENCY);

  console.log(`\nDone. Downloaded ${totalAdded} STEP files; ${withStep}/${matchable.length} matched categories now have STEP.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
