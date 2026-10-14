/**
 * Slider-latency check:  npx tsx scripts/live-check.ts <dsl-file> "<Param>" <value>
 *
 * A parameter drag costs TWO things, and only the second one matters:
 *   1. RegenEngine.rerun()  — re-executes dirty steps, produces a CadNode tree.
 *      Cheap, and genuinely incremental.
 *   2. OCCT build + tessellate of the resulting tree — this is what the viewport
 *      waits on, and it is NOT incremental: the whole model is rebuilt.
 *
 * Reports both so you can see whether a model can respond live.
 */
import fs from "node:fs";
import * as THREE from "three";
// @ts-expect-error - node entry point ships no bundled types path
import initOpenCascade from "opencascade.js/dist/node.js";
import { RegenEngine } from "../src/cad/regen/engine";
import { OcctOps } from "../src/cad/kernel/occt/ops";
import { build, evaluate } from "../src/cad/evaluate";
import type { CadNode } from "../src/cad/dsl";

const [file, paramName, rawVal] = process.argv.slice(2);
if (!file || !paramName || rawVal === undefined) {
  console.error('usage: tsx live-check.ts <dsl-file> "<Param Label>" <value>');
  process.exit(2);
}

async function main() {
  const code = fs.readFileSync(file!, "utf8");
  const oc = await initOpenCascade();
  const ops = new OcctOps(oc as never);
  const kernel = new Proxy({ name: "opencascade" } as Record<string, unknown>, {
    get(t, p: string) {
      if (p in t) return t[p];
      const v = (ops as unknown as Record<string, unknown>)[p];
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(ops) : v;
    },
    has() { return true; },
  });

  const engine = new RegenEngine();

  let t0 = Date.now();
  const first = engine.run(code, {});
  const runMs = Date.now() - t0;

  t0 = Date.now();
  const shape0 = build(first.finalNode as CadNode, kernel as never);
  const m0 = ops.toMesh(shape0 as never);
  const buildMs = Date.now() - t0;

  const values: Record<string, number> = {};
  for (const p of first.paramDefs) values[p.label] = p.default;
  values[paramName!] = Number(rawVal);

  t0 = Date.now();
  const second = engine.rerun(new Set([paramName!]), values);
  const rerunMs = Date.now() - t0;

  // Full evaluate() — exactly what the app does today (includes the invisible
  // merged selection solid).
  t0 = Date.now();
  const full = evaluate(second.finalNode as CadNode, kernel as never);
  const rebuildMs = Date.now() - t0;

  // Same, but skipping the merged selection solid (the drag-time fast path).
  t0 = Date.now();
  const fast = evaluate(second.finalNode as CadNode, kernel as never, { skipSelectionMesh: true });
  const fastMs = Date.now() - t0;

  const m1 = full;
  const bb = new THREE.Box3().setFromObject(fast.colorGroup ?? fast.mesh);
  console.log(`\n-- evaluate() paths --`);
  console.log(`with selection mesh : ${rebuildMs} ms  (current behaviour)`);
  console.log(`skipSelectionMesh   : ${fastMs} ms  (drag fast path)`);
  console.log(`saved               : ${rebuildMs - fastMs} ms (${Math.round((1 - fastMs / rebuildMs) * 100)}%)`);

  console.log(`steps            : ${second.steps.length}`);
  console.log(`triangles        : ${m1.triangleCount}`);
  console.log("");
  console.log(`initial run()    : ${runMs} ms   (step execution only)`);
  console.log(`initial OCCT     : ${buildMs} ms   (${m0.triangleCount} tris)`);
  console.log("");
  console.log(`rerun("${paramName}") : ${rerunMs} ms   <- incremental, cheap`);
  console.log(`OCCT rebuild     : ${rebuildMs} ms   <- what the viewport waits on`);
  console.log("");
  const total = rerunMs + rebuildMs;
  const verdict = total < 500 ? "LIVE (under 500ms)"
    : total < 2000 ? "usable (under 2s)"
    : total < 10000 ? "sluggish"
    : "NOT LIVE - drag will appear frozen";
  console.log(`per-drag latency : ${total} ms  ->  ${verdict}`);
  console.log(`bbox check       : X[${bb.min.x.toFixed(0)}..${bb.max.x.toFixed(0)}] Z[${bb.min.z.toFixed(0)}..${bb.max.z.toFixed(0)}]`);
}

main().catch((e) => { console.error(`HARNESS ERROR: ${(e as Error).stack ?? e}`); process.exit(1); });
