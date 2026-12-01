// node webinar-crops.mjs  ->  webinar-img/crops/*.jpg: the part of a 1576 x 908 app screenshot a page talks about.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.resolve(here, "../../backend/package.json"));
const sharp = require("sharp");
const shots = path.join(here, "webinar-img/shots");
const out = path.join(here, "webinar-img/crops");
fs.mkdirSync(out, { recursive: true });

const VIEW = { left: 395, top: 58, width: 766, height: 838 };          // the 3D viewport
const crops = {
  "display-menu":   ["14-display-menu.png", { left: 1060, top: 0, width: 516, height: 330 }],
  "params-panel":   ["16-params.png", { left: 12, top: 56, width: 372, height: 840 }],
  "gearbox-tree":   ["12-gearbox-tree.png", { left: 12, top: 56, width: 1150, height: 840 }],
  "door-shaded":    ["03-door.png", VIEW],
  "door-edges":     ["04-door-edges.png", VIEW],
  "relay-view":     ["13-relay.png", VIEW],
  "gearbox-view":   ["11-gearbox.png", VIEW],
  "lock-view":      ["08-lock.png", VIEW],
  "report-window":  ["06-report-view.png", { left: 228, top: 36, width: 1122, height: 836 }],
  "lock-pick":      ["08b-unfold-pick.png", VIEW],
  "lock-flat":      ["08c-unfolded.png", VIEW],
  "formed-bar":     ["07-formed-sheet.png", { left: 395, top: 330, width: 766, height: 566 }],
  "casing-view":    ["17-casing.png", VIEW],
  "type-menu":      ["02-type-menu.png", { left: 560, top: 0, width: 560, height: 290 }],
  "export-menu":    ["10-export-menu.png", { left: 700, top: 0, width: 560, height: 480 }],
  "parametric-menu":["15-parametric-menu.png", { left: 860, top: 0, width: 716, height: 520 }],
  "report-menu":    ["05-report-menu.png", { left: 1060, top: 0, width: 516, height: 260 }],
};
// the session screenshot's chat panel, and sheet 2 of the casing turned upright (it was scanned upside down)
await sharp(path.join(here, "webinar-img/ui/chat-building.jpg")).extract({ left: 1522, top: 92, width: 383, height: 800 }).jpeg({ quality: 90 }).toFile(path.join(out, "chat-panel.jpg"));
await sharp(path.join(here, "webinar-img/drawings/casing-2.jpg")).rotate(180).jpeg({ quality: 84 }).toFile(path.join(out, "casing-2-upright.jpg"));
for (const [name, [file, box]] of Object.entries(crops)) {
  const src = path.join(shots, file);
  if (!fs.existsSync(src)) { console.log("missing", file); continue; }
  await sharp(src).extract(box).jpeg({ quality: 88 }).toFile(path.join(out, `${name}.jpg`));
  console.log(name);
}
