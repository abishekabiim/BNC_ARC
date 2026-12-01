/**
 * Dump a model's built mesh as a Wavefront OBJ, or draw it as a PNG:
 *   npx tsx src/render-cli.ts <dsl-file> <out.obj>
 *   npx tsx src/render-cli.ts <dsl-file> <out.png> [--view=fit|front|top|right|left|back]
 *
 * Exists because nothing else in this repo lets you LOOK at what the DSL
 * built. --expect, --expect-holes, --faces and --volume all measure the model
 * without seeing it, and every shape defect this project has shipped got past
 * them: a chorded bend, a flattened ribbon, a lug that measured right and was
 * the wrong outline. An OBJ can be rendered offline and compared against the
 * drawing's own isometric, which is the comparison the numbers cannot make.
 *
 * The PNG is the model as the app first shows it: Z up, seen from the corner
 * the viewer's "fit" camera takes (Viewer.tsx cameraForView). It must read
 * like the drawing's pictorial. The seat bracket 2A041511B001 had the right
 * shape and passed every gate while lying on its back. The user saw it at once,
 * because its pictorial stands the web upright.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runScript } from "../../frontend/src/cad/executor";
import { build } from "../../frontend/src/cad/evaluate";
import { OcctOps } from "../../frontend/src/cad/kernel/occt/ops";
import type { CadNode } from "../../frontend/src/cad/dsl";

const [file, out] = process.argv.slice(2);
if (!file || !out) {
  console.error("usage: tsx render-cli.ts <dsl-file> <out.obj>");
  process.exit(2);
}
const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const occtNode = require.resolve("opencascade.js/dist/node.js");
const initOpenCascade = (await import(pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<any>;
const oc = await initOpenCascade({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
const ops = new OcctOps(oc);
const { node } = runScript(fs.readFileSync(file, "utf8"));
if (!node) { console.error("DSL produced no final shape node"); process.exit(1); }
const res = ops.toMesh(build(node as CadNode, ops as unknown as Parameters<typeof build>[1]) as any);
const geom = res.mesh.geometry;
const pos = geom.getAttribute("position").array as ArrayLike<number>;
const idx = geom.index ? (geom.index.array as ArrayLike<number>) : null;

if (out.toLowerCase().endsWith(".png")) {
  const view = (process.argv.find((a) => a.startsWith("--view=")) ?? "--view=fit").slice(7);
  await writePng(pos, idx, out, view);
  process.exit(0);
}

const lines: string[] = [`# ${path.basename(file)} — ${res.triangleCount} triangles`];
for (let i = 0; i < pos.length; i += 3) {
  lines.push(`v ${pos[i]!.toFixed(4)} ${pos[i + 1]!.toFixed(4)} ${pos[i + 2]!.toFixed(4)}`);
}
// OBJ indices are 1-based. A non-indexed geometry stores each triangle as three
// consecutive vertices, so the face list is just the running count.
const n = idx ? idx.length : pos.length / 3;
for (let i = 0; i < n; i += 3) {
  const a = (idx ? idx[i]! : i) + 1;
  const b = (idx ? idx[i + 1]! : i + 1) + 1;
  const c = (idx ? idx[i + 2]! : i + 2) + 1;
  lines.push(`f ${a} ${b} ${c}`);
}
fs.writeFileSync(out, lines.join("\n") + "\n");
console.log(`wrote ${out}: ${pos.length / 3} vertices, ${res.triangleCount} triangles`);

type V3 = [number, number, number];

/** Shaded faces drawn far to near, sharp and silhouette edges on top, in a parallel view. */
async function writePng(pos: ArrayLike<number>, idx: ArrayLike<number> | null, outFile: string, view: string) {
  const V: V3[] = [];
  for (let i = 0; i < pos.length; i += 3) V.push([pos[i]!, pos[i + 1]!, pos[i + 2]!]);
  const F: [number, number, number][] = [];
  const n = idx ? idx.length : V.length;
  for (let i = 0; i < n; i += 3) F.push(idx ? [idx[i]!, idx[i + 1]!, idx[i + 2]!] : [i, i + 1, i + 2]);
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const v of V) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); }
  const size = sub(hi, lo);

  // The viewer turns model Z up to its Y up, so its camera offsets map back as (x, -z, y). "fit" is 45° round
  // from the front and 0.55 rad up; a part over 1.6x longer in X than its other sizes gets 0.22 / 0.32.
  let eye: V3, up: V3 = [0, 0, 1];
  if (view === "front") eye = [0, -1, 0];
  else if (view === "back") eye = [0, 1, 0];
  else if (view === "right") eye = [1, 0, 0];
  else if (view === "left") eye = [-1, 0, 0];
  else if (view === "top") { eye = [0, 0, 1]; up = [0, 1, 0]; }
  else {
    const long = size[0] / Math.max(size[1], size[2], 1) > 1.6;
    const [azim, elev] = long ? [0.22, 0.32] : [Math.PI / 4, 0.55];
    eye = [Math.cos(elev) * Math.sin(azim), -Math.cos(elev) * Math.cos(azim), Math.sin(elev)];
  }
  const right = unit(cross(up, eye)), screenUp = cross(eye, right);
  const light = unit([eye[0] + 0.5 * screenUp[0] - 0.3 * right[0], eye[1] + 0.5 * screenUp[1] - 0.3 * right[1], eye[2] + 0.5 * screenUp[2] - 0.3 * right[2]]);

  // weld by position so the edges between faces are found (the mesh splits vertices per face)
  const at = new Map<string, number>();
  const W = V.map((v, i) => { const k = v.map((x) => Math.round(x * 1000)).join(","); if (!at.has(k)) at.set(k, i); return at.get(k)!; });
  const N = F.map(([a, b, c]) => unit(cross(sub(V[b]!, V[a]!), sub(V[c]!, V[a]!))));
  const faces = new Map<string, number[]>();
  F.forEach((f, fi) => {
    for (let k = 0; k < 3; k++) {
      const a = W[f[k]!]!, b = W[f[(k + 1) % 3]!]!;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      (faces.get(key) ?? faces.set(key, []).get(key)!).push(fi);
    }
  });

  const S = 1000, pad = 40;
  const px = (v: V3) => dot(v, right), py = (v: V3) => -dot(v, screenUp);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const v of V) { x0 = Math.min(x0, px(v)); x1 = Math.max(x1, px(v)); y0 = Math.min(y0, py(v)); y1 = Math.max(y1, py(v)); }
  const k = (S - 2 * pad) / Math.max(x1 - x0, y1 - y0, 1e-9);
  const T = (v: V3) => `${(pad + (px(v) - x0) * k).toFixed(1)},${(pad + (py(v) - y0) * k).toFixed(1)}`;
  const lift = 0.002 * Math.max(...size);
  const items: { depth: number; svg: string }[] = [];
  F.forEach(([a, b, c], fi) => {
    const g = Math.round(255 * (0.3 + 0.62 * Math.abs(dot(N[fi]!, light))));
    const fill = `rgb(${Math.round(g * 0.86)},${Math.round(g * 0.92)},${g})`;
    items.push({
      depth: (dot(V[a]!, eye) + dot(V[b]!, eye) + dot(V[c]!, eye)) / 3,
      svg: `<path d="M${T(V[a]!)}L${T(V[b]!)}L${T(V[c]!)}Z" fill="${fill}" stroke="${fill}" stroke-width="0.6"/>`,
    });
  });
  for (const [key, fs2] of faces) {
    const [a, b] = key.split("-").map(Number) as [number, number];
    const n1 = N[fs2[0]!]!, n2 = N[fs2[1] ?? fs2[0]!]!;
    const edge = fs2.length !== 2 || dot(n1, n2) < Math.cos((25 * Math.PI) / 180) || Math.sign(dot(n1, eye)) !== Math.sign(dot(n2, eye));
    if (!edge) continue;
    items.push({
      depth: (dot(V[a]!, eye) + dot(V[b]!, eye)) / 2 + lift,
      svg: `<path d="M${T(V[a]!)}L${T(V[b]!)}" stroke="#1d2733" stroke-width="1.1" fill="none"/>`,
    });
  }
  items.sort((p, q) => p.depth - q.depth);
  const w = Math.round((x1 - x0) * k + 2 * pad), h = Math.round((y1 - y0) * k + 2 * pad);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#fff"/>` +
    items.map((i) => i.svg).join("") + `</svg>`;
  const sharp = createRequire(new URL("../../backend/package.json", import.meta.url))("sharp");
  await sharp(Buffer.from(svg)).png().toFile(outFile);
  const f = (v: V3) => v.map((x) => x.toFixed(2)).join(", ");
  console.log(`wrote ${outFile}: ${w}x${h}, view "${view}" from (${f(eye)}), screen up (${f(screenUp)}), Z up as in the app`);
  console.log(`size X ${size[0].toFixed(1)}  Y ${size[1].toFixed(1)}  Z ${size[2].toFixed(1)}  - compare it with the drawing's pictorial: same way up, same face toward you`);
}
