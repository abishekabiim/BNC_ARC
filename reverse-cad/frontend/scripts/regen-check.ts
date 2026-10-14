/**
 * Incremental-regen check:  npx tsx scripts/regen-check.ts <dsl-file> "<Param>" <value>
 *
 * Reproduces exactly what the app does when you drag a slider:
 *   engine.run(code, defaults)  →  engine.rerun(new Set([param]), {param: value})
 * then reports every rotate/translate value in the resulting tree so you can see
 * whether the change actually propagated into the geometry.
 *
 * A slider that "does nothing" in the browser shows up here as identical
 * before/after numbers.
 */
import fs from "node:fs";
import { RegenEngine } from "../src/cad/regen/engine";
import type { CadNode } from "../src/cad/dsl";

const [file, paramName, rawVal] = process.argv.slice(2);
if (!file || !paramName || rawVal === undefined) {
  console.error('usage: tsx regen-check.ts <dsl-file> "<Param Label>" <value>');
  process.exit(2);
}
const value = Number(rawVal);

/** Collect every rotate node's angle, in tree order. */
function rotations(node: CadNode | null): string[] {
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    const o = n as Record<string, unknown>;
    if (o.type === "rotate") out.push(`${String(o.axis)}:${String(o.deg)}`);
    for (const k of ["child", "a", "b"]) if (o[k]) walk(o[k]);
    if (Array.isArray(o.sketches)) o.sketches.forEach(walk);
  };
  walk(node);
  return out;
}

const code = fs.readFileSync(file, "utf8");
const engine = new RegenEngine();

const first = engine.run(code, {});
if (first.error) console.log(`run error: ${first.error}`);
const defs = first.paramDefs.map((p) => p.label);
console.log(`params: ${defs.join(", ")}`);
if (!defs.includes(paramName)) {
  console.error(`\n"${paramName}" is not a declared param label.`);
  process.exit(2);
}

const before = rotations(first.finalNode);

// Same call shape App.tsx uses: full value map, changed-set of one label.
const values: Record<string, number> = {};
for (const p of first.paramDefs) values[p.label] = p.default;
values[paramName] = value;

const second = engine.rerun(new Set([paramName]), values);
if (second.error) console.log(`rerun error: ${second.error}`);
const after = rotations(second.finalNode);

const dirty = second.steps.filter((s) => s.status !== "cached").length;
console.log(`steps: ${second.steps.length}, re-executed: ${dirty}`);

const changedIdx: number[] = [];
const n = Math.max(before.length, after.length);
for (let i = 0; i < n; i++) if (before[i] !== after[i]) changedIdx.push(i);

console.log(`rotate nodes: ${before.length} before, ${after.length} after`);
if (changedIdx.length === 0) {
  console.log(`\nNO ROTATION CHANGED when "${paramName}" -> ${value}`);
  console.log("The slider is not reaching the geometry.");
  process.exit(1);
}
console.log(`\nchanged rotations (${changedIdx.length}):`);
for (const i of changedIdx.slice(0, 20)) {
  console.log(`  [${i}] ${before[i] ?? "-"}  ->  ${after[i] ?? "-"}`);
}
