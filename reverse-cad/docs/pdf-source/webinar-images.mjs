// node webinar-images.mjs  ->  webinar-img/drawings/*.jpg (input drawings from the part library) and
// webinar-img/ui/*.jpg (the owner's own screenshots, cropped), sized for the PDF. Run from this folder.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");
const require = createRequire(path.join(repo, "reverse-cad/backend/package.json"));
const sharp = require("sharp");
const refs = path.join(repo, "reverse-cad/backend/assets/references");
const out = path.join(here, "webinar-img/drawings");
fs.mkdirSync(out, { recursive: true });

const drawings = {
  "casing-1": "casing-0702-03-01-01-01-001/image/casing-0702-03-01-01-01-001-1.jpg",
  "casing-2": "casing-0702-03-01-01-01-001/image/casing-0702-03-01-01-01-001-2.jpg",
  "door-1": "battery-box-door-2a041811b003/image/battery-box-door-2a041811b003-1.jpg",
  "gearbox-1": "reduction-gearbox-helical-1-stage-2-35-1-anv-12060-gb/image/reduction-gearbox-helical-1-stage-2-35-1-anv-12060-gb-1.jpg",
  "relay-1": "relay-enclosure-bottom-box-2a040114b005/image/relay-enclosure-bottom-box-2a040114b005-1.jpg",
  "zlock-1": "primary-battery-z-lock-plate-2a041811b008/image/primary-battery-z-lock-plate-2a041811b008-1.jpg",
  "lock-1": "battery-lock-bracket-2a041811b007/image/battery-lock-bracket-2a041811b007-1.jpg",
  "motor-1": "motor-with-internal-gear-20-47-anv-12060-as/image/motor-with-internal-gear-20-47-anv-12060-as-1.jpg",
};
for (const [name, rel] of Object.entries(drawings)) {
  const src = path.join(refs, rel);
  if (!fs.existsSync(src)) { console.log("missing", rel); continue; }
  const meta = await sharp(src).metadata();
  await sharp(src).rotate().resize({ width: 2000, withoutEnlargement: true }).jpeg({ quality: 82 }).toFile(path.join(out, `${name}.jpg`));
  console.log(name, meta.width, "x", meta.height);
}

// the owner's screenshots from the session (chat with a drawing attached, building)
const ui = path.join(here, "webinar-img/ui");
fs.mkdirSync(ui, { recursive: true });
const shots = process.argv.slice(2);           // pairs: <src png> <name>
for (let i = 0; i + 1 < shots.length; i += 2) {
  await sharp(shots[i]).jpeg({ quality: 86 }).toFile(path.join(ui, `${shots[i + 1]}.jpg`));
  const m = await sharp(shots[i]).metadata();
  console.log(shots[i + 1], m.width, "x", m.height);
}
