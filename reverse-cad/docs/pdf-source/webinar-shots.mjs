// node webinar-shots.mjs [batch]  ->  screenshots of the running app for the webinar guide, in webinar-img/shots
// Every run is a HEADLESS page of its own (scripts/app_check.mjs): a stand-in live stream, the cancel call stubbed,
// so nothing reaches the owner's tab or the part library. Models are library parts pushed as the engine would.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");
const refs = path.join(repo, "reverse-cad/backend/assets/references");
const check = path.join(repo, ".claude/skills/bnc-arc-project/scripts/app_check.mjs");
const out = path.join(here, "webinar-img/shots");
const work = path.join(here, "webinar-img/push");
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(work, { recursive: true });

const pushFile = (slug) => {
  const dir = path.join(refs, slug);
  const dsl = fs.readFileSync(path.join(dir, "cad", `${slug}.dsl`), "utf8");
  const read = (f) => { try { const t = fs.readFileSync(path.join(dir, f), "utf8"); return t.trim() ? JSON.parse(t) : undefined; } catch { return undefined; } };
  const file = path.join(work, `${slug}.json`);
  fs.writeFileSync(file, JSON.stringify({ dsl, report: read("report.json"), target: read("target.json") }));
  return file;
};
const DOOR = "battery-box-door-2a041811b003";
const RELAY = "relay-enclosure-bottom-box-2a040114b005";
const GEAR = "reduction-gearbox-helical-1-stage-2-35-1-anv-12060-gb";
const CASING = "casing-0702-03-01-01-01-001";
const LOCK = "battery-lock-bracket-2a041811b007";
const ZLOCK = "primary-battery-z-lock-plate-2a041811b008";

const runs = {
  welcome: ["-", "whole:01-welcome", "click:[data-role=type-button]", "wait:1", "whole:02-type-menu"],
  door: ["-", `push:${pushFile(DOOR)}`, "whole:03-door", "style:edges", "whole:04-door-edges",
    "click:[data-role=report-button]", "wait:1", "whole:05-report-menu", "click:[data-role=report-view]", "wait:4", "whole:06-report-view"],
  formed: ["-", `push:${pushFile(DOOR)}`, "style:edges", "whole:07-formed-sheet"],
  unfold: ["-", `push:${pushFile(LOCK)}`, "style:edges", "whole:08-lock", "click:[data-role=unfold]", "wait:2", "whole:08b-unfold-pick",
    "click:[data-role=unfold-largest]", "wait:12", "whole:08c-unfolded"],
  exportm: ["-", `push:${pushFile(LOCK)}`, "style:edges", "whole:09-lock", "text:export", "wait:1", "whole:10-export-menu"],
  gear: ["-", `push:${pushFile(GEAR)}`, "style:edges", "whole:11-gearbox", "text:tree", "wait:2", "whole:12-gearbox-tree"],
  relay: ["-", `push:${pushFile(RELAY)}`, "style:edges", "whole:13-relay", "menu:14-display-menu", "text:parametric", "wait:1", "whole:15-parametric-menu",
    "text:params", "wait:2", "whole:16-params"],
  casing: ["-", `push:${pushFile(CASING)}`, "style:edges", "whole:17-casing", "zoom:2", "shot:18-casing-view"],
  recent: ["-", "text:recent", "wait:4", "whole:19-recent"],
};
const batches = { a: ["welcome", "door", "unfold", "exportm"], b: ["gear", "relay", "casing", "recent"],
  c: ["welcome", "exportm"], d: ["unfold", "relay"], e: ["gear", "recent"], f: ["casing"] };
const pick = process.argv[2] ? (batches[process.argv[2]] ?? process.argv.slice(2)) : Object.keys(runs);

let port = 9361;
await Promise.all(pick.map((name) => new Promise((resolve) => {
  const p = spawn(process.execPath, [check, out, ...runs[name]], { env: { ...process.env, CDP_PORT: String(port++) } });
  const log = fs.createWriteStream(path.join(out, `${name}.log`));
  p.stdout.pipe(log); p.stderr.pipe(log);
  p.on("exit", (code) => { console.log(`${name} exit ${code}`); resolve(); });
})));
