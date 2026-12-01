/**
 * Geometry-level DSL check, run in Node against the real OCCT kernel:
 *   npx tsx src/build-cli.ts <dsl-file>
 *
 * `validate-cli.ts` only proves the SCRIPT runs — it builds a CadNode tree and
 * never touches OpenCascade. A DSL can pass that and still render nothing,
 * because the failure is in the boolean kernel: an intersect that comes back
 * empty, a union against a null shape, a fillet that cannot be applied.
 *
 * This drives the same `build()` the browser uses, so it catches those. Per
 * coloured part it reports the triangle count and bounding box, which is the
 * only real presence test — a part can build "successfully" and still be empty.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runScript } from "../../frontend/src/cad/executor";
import {
  parseExpectedSize, compareSize, formatSizeCheck, DEFAULT_BBOX_TOLERANCE,
} from "../../frontend/src/cad/expect-bbox";
import {
  parseExpectedHoles, compareHoles, formatHoleCheck,
} from "../../frontend/src/cad/expect-holes";
import { modelFacts, formatFacts, sharpEdgeCheck } from "../../frontend/src/cad/model-facts";
import { build, extractColoredParts, MERGE_PART_LIMIT } from "../../frontend/src/cad/evaluate";
import { readSheetMetal, reasonOnly, SHEET_CLASS_NAME } from "../../frontend/src/cad/sheet-unfold";
import { OcctOps } from "../../frontend/src/cad/kernel/occt/ops";
import type { CadNode } from "../../frontend/src/cad/dsl";

// opencascade.js is a dependency of the FRONTEND, not of mcp-server, so it is
// resolved from there explicitly rather than through this package's node_modules.
const require = createRequire(
  new URL("../../frontend/package.json", import.meta.url),
);

const file = process.argv[2];
// Optional substring: only report matching labels. Flags are not filters —
// `build-cli x.dsl --noroot` must mean "all parts, no root", not "parts whose
// label contains --noroot".
const filterArg = process.argv[3];
const filter = filterArg && !filterArg.startsWith("--") ? filterArg : undefined;
if (!file) {
  console.error(
    "usage: tsx build-cli.ts <dsl-file> [label-filter] [--noroot] [--expect=WxDxH]\n" +
    "                        [--expect-holes=R3x8,R4x8] [--min-radius=mm] [--tol=mm] [--volume] [--faces] [--measure]\n" +
    "  --expect=31.2x47x10    the drawing's overall size in mm (W=X, D=Y, H=Z).\n" +
    "                         The build FAILS if the model does not measure that.\n" +
    "  --expect-holes=R3x8,R4x8   the drawing's hole callouts: radius x count.\n" +
    "                         FAILS if the model has the wrong number of them.\n" +
    "                         Overall size cannot see a missing hole; this can.\n" +
    "  --min-radius=0.5       no sharp edges: FAILS if an edge is still sharp that has room\n" +
    "                         for a round (a step smaller than the radius is not a failure).\n" +
    "  --tol=0.5              allowed miss per axis (default 0.5 mm).\n" +
    "  --measure              what the built solid has: the radius of every round face and\n" +
    "                         circular edge, and where its flat faces lie along X, Y and Z.",
  );
  process.exit(2);
}

// The drawing's own numbers, turned into a pass/fail gate. Without this the
// bounding box was only ever printed for a human to compare by eye, which is
// exactly the step that gets skipped under a time budget.
const flag = (name: string): string | undefined =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const expectArg = flag("expect");
const expected = expectArg === undefined ? null : parseExpectedSize(expectArg);
if (expectArg !== undefined && !expected) {
  console.error(`--expect must be three positive numbers like 31.2x47x10 (got "${expectArg}")`);
  process.exit(2);
}
const tolArg = Number(flag("tol"));
const tolerance = Number.isFinite(tolArg) && tolArg > 0 ? tolArg : DEFAULT_BBOX_TOLERANCE;

// A plate can measure exactly right and still be missing holes — the coupling
// plate passed its size check on every axis while carrying 6 of the drawing's 8
// R3 holes. Counting cylindrical faces by radius is what catches that.
const holesArg = flag("expect-holes");
const expectedHoles = holesArg === undefined ? null : parseExpectedHoles(holesArg);
if (holesArg !== undefined && !expectedHoles) {
  console.error(
    `--expect-holes must be radius x count, comma separated, like R3x8,R4x8 (got "${holesArg}").\n` +
    "Each radius may appear only once.",
  );
  process.exit(2);
}

// NO SHARP EDGES (the user's rule, 2026-10-12): a part straight out of booleans has every edge
// at a knife's angle, and it measures exactly right. Only counting the edges that are still
// sharp - and how much room each has for a round - can tell.
const minRadiusArg = flag("min-radius");
const minRadius = minRadiusArg === undefined ? null : Number(minRadiusArg);
if (minRadius !== null && !(Number.isFinite(minRadius) && minRadius > 0)) {
  console.error(`--min-radius must be a radius in mm like 0.5 (got "${minRadiusArg}")`);
  process.exit(2);
}

const occtNode = require.resolve("opencascade.js/dist/node.js");
const occtDir = path.dirname(occtNode);
const initOpenCascade = (await import(pathToFileURL(occtNode).href)).default as (
  o?: unknown,
) => Promise<any>;

const oc = await initOpenCascade({
  mainWasm: path.join(occtDir, "opencascade.full.wasm"),
});
const ops = new OcctOps(oc);

// The kernel interface `build()` expects is exactly the surface OcctOps
// exposes, so OcctOps is passed straight through.
const kernel = ops as unknown as Parameters<typeof build>[1];

const src = fs.readFileSync(file, "utf8");
const { node, sheets, multiBody } = runScript(src);
if (!node) {
  console.error("DSL produced no final shape node");
  process.exit(1);
}
// Sheet metal: what each part unfolds to - or why it cannot (sheetmetal.ts).
for (const s of sheets) {
  if (s.unfoldable && s.flat) {
    const bends = s.flat.bends.map((b) => `${b.direction} ${b.angle.toFixed(1)}deg R${b.radius}`).join(", ");
    console.log(`SHEET METAL  ${s.name}: ${s.kind}, T${s.thickness} R${s.radius} K${s.kFactor} - flat ${s.flat.length.toFixed(2)} x ${s.flat.width.toFixed(2)}, ` +
      `${s.flat.bends.length} bend${s.flat.bends.length === 1 ? "" : "s"}${bends ? ` (${bends})` : ""}, ${s.flat.circles.length} hole${s.flat.circles.length === 1 ? "" : "s"} - unfoldable`);
  } else {
    console.log(`SHEET METAL  ${s.name}: formed - cannot be unfolded: ${s.reason}`);
  }
}

// An assembly's parts are its body() calls; extractColoredParts only sees color() nodes, so an
// assembly used to report "coloured parts: 0" and check nothing but the fused root.
const parts: { label?: string; node: CadNode }[] = multiBody
  ? multiBody.bodies.map((b) => ({ label: b.name, node: b.node as CadNode }))
  : extractColoredParts(node as CadNode) ?? [];
console.log(multiBody ? `assembly bodies: ${parts.length}` : `coloured parts: ${parts.length}`);
// Above MERGE_PART_LIMIT bodies the viewer shows them unfused (evaluate.ts), and fusing them here
// took 21 minutes on the 183-body HM-254 general arrangement (2026-11-02): the root checks then run
// on every body as built.
const unfused = !!multiBody && !filter && parts.length > MERGE_PART_LIMIT;
const pieces: { label: string; shape: any; topo: any }[] = [];

let empty = 0;
let failed = 0;
const boxes: { label: string; x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }[] = [];
for (const p of parts) {
  const label = p.label ?? "(unlabelled)";
  if (filter && !label.toLowerCase().includes(filter.toLowerCase())) continue;
  try {
    const shape = build(p.node, kernel) as any;
    const res = ops.toMesh(shape);
    const tris = res.triangleCount;
    if (unfused) pieces.push({ label, shape, topo: res.topologyMap });
    if (tris === 0) {
      empty++;
      console.log(`EMPTY   ${label}`);
      continue;
    }
    const pos = res.mesh.geometry.getAttribute("position").array as ArrayLike<number>;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity;
    let x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      if (pos[i]! < x0) x0 = pos[i]!;
      if (pos[i]! > x1) x1 = pos[i]!;
      if (pos[i + 1]! < y0) y0 = pos[i + 1]!;
      if (pos[i + 1]! > y1) y1 = pos[i + 1]!;
      if (pos[i + 2]! < z0) z0 = pos[i + 2]!;
      if (pos[i + 2]! > z1) z1 = pos[i + 2]!;
    }
    boxes.push({ label, x0, x1, y0, y1, z0, z1 });
    const f = (n: number) => Math.round(n).toString().padStart(6);
    console.log(
      `ok ${String(tris).padStart(7)}t  x[${f(x0)},${f(x1)}] y[${f(y0)},${f(y1)}] z[${f(z0)},${f(z1)}]  ${label}`,
    );
  } catch (err) {
    failed++;
    console.log(`FAILED  ${label}  :: ${(err as Error).message}`);
  }
}

console.log(`\nempty: ${empty}   failed: ${failed}`);

// Floating-part detection. A part whose bounding box touches NO other part's
// bounding box cannot be attached to anything — it is hanging in space. This
// is a one-way test: overlapping boxes do not prove contact, but a part with
// no overlap at all is definitely floating. Cheap, and it catches the class of
// fault that otherwise only shows up as "there are floating parts" on a
// screenshot, one at a time.
if (!filter && boxes.length > 1) {
  const TOL = 2; // mm of slack, so a face-to-face join still counts
  const floaters: string[] = [];
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i]!;
    let touches = false;
    for (let j = 0; j < boxes.length && !touches; j++) {
      if (i === j) continue;
      const b = boxes[j]!;
      touches =
        a.x0 - TOL <= b.x1 && b.x0 - TOL <= a.x1 &&
        a.y0 - TOL <= b.y1 && b.y0 - TOL <= a.y1 &&
        a.z0 - TOL <= b.z1 && b.z0 - TOL <= a.z1;
    }
    if (!touches) floaters.push(a.label);
  }
  console.log(`\nFLOATING (bbox touches nothing): ${floaters.length}`);
  for (const f of floaters) console.log(`   ${f}`);
}

// Every part building in isolation does NOT prove the model renders: the viewer
// builds the ROOT node, and the union chain that assembles it can fail even
// when each operand is sound. This is the check that matches what the browser
// actually does.
let rootOk = true;
let sizeOk = true;
if (process.argv.includes("--noroot")) {
  console.log("(root build skipped)");
  process.exit(empty + failed > 0 ? 1 : 0);
}
try {
  // What the checks below read: the fused root, or (unfused) every body as built.
  let checked: { label: string; shape: any; topo: any }[];
  let size: { w: number; d: number; h: number } | null = null;
  if (unfused) {
    checked = pieces;
    console.log(`ROOT: not fused - ${pieces.length} bodies (over ${MERGE_PART_LIMIT}); the viewer shows them as separate parts, so each body is checked as built`);
    if (boxes.length === 0) {
      rootOk = false;
      console.log("ROOT IS EMPTY — the model will render as nothing");
    } else {
      size = {
        w: Math.max(...boxes.map((b) => b.x1)) - Math.min(...boxes.map((b) => b.x0)),
        d: Math.max(...boxes.map((b) => b.y1)) - Math.min(...boxes.map((b) => b.y0)),
        h: Math.max(...boxes.map((b) => b.z1)) - Math.min(...boxes.map((b) => b.z0)),
      };
    }
  } else {
    const rootShape = build(node as CadNode, kernel) as any;
    const res = ops.toMesh(rootShape);
    console.log(`ROOT: ${res.triangleCount} triangles`);
    checked = [{ label: "root", shape: rootShape, topo: res.topologyMap }];
    if (res.triangleCount === 0) {
      rootOk = false;
      console.log("ROOT IS EMPTY — the model will render as nothing");
    } else {
      // Measure the assembled model, not the individual parts: this is the shape
      // the viewer renders and the shape the drawing describes.
      const pos = res.mesh.geometry.getAttribute("position").array as ArrayLike<number>;
      let x0 = Infinity, y0 = Infinity, z0 = Infinity;
      let x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < pos.length; i += 3) {
        if (pos[i]! < x0) x0 = pos[i]!;
        if (pos[i]! > x1) x1 = pos[i]!;
        if (pos[i + 1]! < y0) y0 = pos[i + 1]!;
        if (pos[i + 1]! > y1) y1 = pos[i + 1]!;
        if (pos[i + 2]! < z0) z0 = pos[i + 2]!;
        if (pos[i + 2]! > z1) z1 = pos[i + 2]!;
      }
      size = { w: x1 - x0, d: y1 - y0, h: z1 - z0 };
    }
  }
  if (size) {
    console.log(
      `ROOT SIZE: ${size.w.toFixed(2)} x ${size.d.toFixed(2)} x ${size.h.toFixed(2)} mm  (W x D x H)`,
    );
    // Sheet metal read from the SOLID, with every cut and joined part (sheet-unfold.ts): its class decides
    // whether the app unfolds it - bent and flat unfold, formed does not, "none" is not sheet metal.
    if (!unfused && (sheets.length || process.argv.includes("--sheet"))) {
      const formed = sheets.find((s) => !s.unfoldable);
      const r = readSheetMetal(checked[0]!.topo, { kFactor: sheets[0]?.kFactor ?? undefined, thickness: sheets[0]?.thickness, formedReason: formed?.reason ?? null });
      const bends = r.flat ? r.flat.bends.map((b) => `${b.direction} ${b.angle.toFixed(1)}deg R${b.radius.toFixed(2)}`).join(", ") : "";
      console.log(`SHEET CLASS (from the solid): ${SHEET_CLASS_NAME[r.class]} - ${reasonOnly(r.reason)}` +
        (r.flat ? `; ${r.flat.circles.length} hole${r.flat.circles.length === 1 ? "" : "s"}, ${r.flat.cutouts.length} cut-out${r.flat.cutouts.length === 1 ? "" : "s"}${bends ? ` (${bends})` : ""}` : "") +
        (r.warning ? `; WARNING ${r.warning}` : ""));
    }
    if (expected) {
      const check = compareSize(size, expected, tolerance);
      console.log(formatSizeCheck(check));
      sizeOk = check.ok;
    }
    if (expectedHoles) {
      // Every through-hole of radius r leaves a cylindrical face of radius r,
      // so the built solid can be asked directly how many it has. A cored hole in a
      // moulding is drafted: a cone of a degree or two, counted at its mouth (the
      // larger end, the size the drawing calls out). The cell base rubber's Ø8 holes
      // (2026-10-29) are two such cones each, Ø8 at the faces and Ø7.5 where the pins
      // meet, and read as no holes at all. Countersinks (45°) are not bores.
      const radii: number[] = [];
      for (const f of checked.flatMap((c) => c.topo.faces)) {
        const p = f.surfaceParams as { type?: string; radius?: number; baseRadius?: number; topRadius?: number; semiAngle?: number } | null;
        if (p?.type === "cylinder" && typeof p.radius === "number") radii.push(p.radius);
        else if (p?.type === "cone" && typeof p.baseRadius === "number" && typeof p.topRadius === "number" &&
                 typeof p.semiAngle === "number" && Math.abs(p.semiAngle) <= (3 * Math.PI) / 180) {
          radii.push(Math.max(p.baseRadius, p.topRadius));
        }
      }
      const hc = compareHoles(radii, expectedHoles);
      console.log(formatHoleCheck(hc));
      if (!hc.ok) sizeOk = false;
    }
    if (process.argv.includes("--volume")) {
      // Bounding box cannot tell a solid from a flattened one. The helical coil
      // (#48) lofted with the wrong section came out as a thin ribbon with an
      // EXACTLY correct 23 x 23 x 50 bbox; only the volume showed it — 1378 mm3
      // of wire against the few hundred the ribbon actually had.
      try {
        let v = 0;
        for (const c of checked) {
          const g: any = new (oc as any).GProp_GProps_1();
          (oc as any).BRepGProp.VolumeProperties_1(c.shape, g, true, false, false);
          v += g.Mass() as number;
          g.delete();
        }
        console.log(`VOLUME: ${v.toFixed(1)} mm3${unfused ? " (sum of the bodies)" : ""}`);
      } catch (e) {
        console.log(`VOLUME: unavailable (${(e as Error).message})`);
      }
    }
    if (process.argv.includes("--faces")) {
      // Size and hole counts are both blind to FORM. A pipe bend built from a
      // dozen chorded cylinders measures exactly the same as a true torus, and
      // reads the same on every other check — the only thing that tells them
      // apart is what surfaces the solid is actually made of.
      const byType = new Map<string, Map<string, number>>();
      for (const f of checked.flatMap((c) => c.topo.faces)) {
        const p = f.surfaceParams as { type?: string; radius?: number } | null;
        const ty = p?.type ?? "unknown";
        const key = typeof p?.radius === "number"
          ? `r=${(Math.round(p.radius * 100) / 100)}`
          : "-";
        if (!byType.has(ty)) byType.set(ty, new Map());
        const m = byType.get(ty)!;
        m.set(key, (m.get(key) ?? 0) + 1);
      }
      console.log("FACES by surface type:");
      for (const [ty, m] of [...byType.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const total = [...m.values()].reduce((s, n) => s + n, 0);
        const detail = [...m.entries()]
          .filter(([k]) => k !== "-")
          .sort((a, b) => b[1] - a[1])
          .map(([k, n]) => `${k}x${n}`)
          .join(", ");
        console.log(`  ${ty.padEnd(12)} ${String(total).padStart(4)}${detail ? "   " + detail : ""}`);
      }
    }
    if (minRadius !== null) {
      // Unfused: each distinct body once (40 placed copies of a magnet are one check).
      const seen = new Set<string>();
      let bad = 0;
      for (const c of checked) {
        if (seen.has(c.label)) continue;
        seen.add(c.label);
        const check = sharpEdgeCheck(modelFacts(c.topo)?.sharp ?? null, minRadius);
        if (!unfused || !check.ok) console.log(unfused ? `${c.label}: ${check.text}` : check.text);
        if (!check.ok) { sizeOk = false; bad++; }
      }
      if (unfused && bad === 0) console.log(`SHARP EDGE CHECK PASSED (minimum radius R${minRadius}) on all ${seen.size} distinct bodies`);
    }
    if (process.argv.includes("--measure")) {
      // The figures a dimension report may call "measured": read off the solid, not the script.
      const seen = new Set<string>();
      for (const c of checked) {
        if (seen.has(c.label)) continue;
        seen.add(c.label);
        const facts = modelFacts(c.topo);
        if (unfused) console.log(`-- ${c.label}`);
        console.log(facts ? formatFacts(facts) : "MEASURED: the solid has no faces to read.");
      }
    }
  }
} catch (err) {
  rootOk = false;
  console.log(`ROOT FAILED :: ${(err as Error).message}`);
}

// What the kernel could not do as the script asked: edges a fillet left sharp, a radius it had to
// reduce. Size, hole count and volume all pass on such a model - it measures right and is not what
// the drawing shows - so this is a failure of the build like any other, and it says where.
const kernelNotes = [...new Set(ops.takeNotes())];
for (const n of kernelNotes) console.log(`NOT AS WRITTEN :: ${n}`);
if (kernelNotes.length > 0) {
  rootOk = false;
  console.log(
    "  -> The model is NOT what the script says. Round those edges another way: a smaller group of edges per\n" +
    "     fillet (fillet(shape, r, region) rounds only the sharp edges inside `region`), the features in another\n" +
    "     order, or - where a round truly does not fit beside its neighbours - its own radius in the same call:\n" +
    "     fillet(shape, r, region, r2, region2).",
  );
}

process.exit(empty + failed > 0 || !rootOk || !sizeOk ? 1 : 0);
