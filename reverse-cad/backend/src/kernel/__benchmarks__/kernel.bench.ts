/**
 * Phase 4 Geometry Kernel Benchmark — BNC ARC Reverse CAD
 *
 * Targets (p95 unless stated):
 *   WASM kernel cold-start            < 3000ms  (single measurement — singleton)
 *   WASM kernel warm re-use (2nd)     < 10ms    (single measurement — cached Promise)
 *   box() operation                   < 5ms
 *   cylinder() operation              < 5ms
 *   Boolean union()                   < 200ms
 *   Fillet operation                  < 100ms
 *   compileAndRender('box(...)') STEP < 500ms   (warm kernel)
 *   STEP export (toSTEP)              < 100ms
 *   STL export (toSTL)                < 100ms
 *
 * Protocol: 50 warm-up iterations + 100 measurement iterations (geometry ops).
 * Cold-start and warm re-use are single measurements — the WASM loader is a
 * module-level singleton; once initialised it cannot be re-initialised in the
 * same process.
 *
 * Run with:
 *   npx tsx src/kernel/__benchmarks__/kernel.bench.ts
 * from reverse-cad/backend/.
 */

import { loadOcctNode } from "../load-node";
import { OcctNodeOps } from "../occt-node-ops";
import { compileAndRender } from "../index";

// ── Harness ──────────────────────────────────────────────────────────────────

const WARMUP = 50;
const ITERATIONS = 100;

interface Stats {
  mean: number;
  p50: number;
  p95: number;
  p99: number;
  min: number;
  max: number;
  iterations: number;
}

function computeStats(times: number[]): Stats {
  times.sort((a, b) => a - b);
  const n = times.length;
  const p50 = times[Math.floor(n * 0.50)]!;
  const p95 = times[Math.floor(n * 0.95)]!;
  const p99 = times[Math.floor(n * 0.99)]!;
  const min = times[0]!;
  const max = times[n - 1]!;
  const mean = times.reduce((a, b) => a + b, 0) / n;
  return { mean, p50, p95, p99, min, max, iterations: n };
}

function runBench(fn: () => void): Stats {
  // warm-up
  for (let i = 0; i < WARMUP; i++) fn();

  const times: number[] = [];
  for (let i = 0; i < ITERATIONS; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  return computeStats(times);
}

function runAsyncBench(fn: () => Promise<void>): Promise<Stats> {
  return (async () => {
    for (let i = 0; i < WARMUP; i++) await fn();

    const times: number[] = [];
    for (let i = 0; i < ITERATIONS; i++) {
      const t0 = performance.now();
      await fn();
      times.push(performance.now() - t0);
    }
    return computeStats(times);
  })();
}

function fmt(ms: number): string {
  return ms.toFixed(3) + "ms";
}

function printStats(label: string, s: Stats, targetMs: number): boolean {
  const status = s.p95 <= targetMs ? "PASS" : "FAIL";
  console.log(`\n  ${label}`);
  console.log(`    iterations : ${s.iterations}`);
  console.log(`    min        : ${fmt(s.min)}`);
  console.log(`    mean       : ${fmt(s.mean)}`);
  console.log(`    p50        : ${fmt(s.p50)}`);
  console.log(`    p95        : ${fmt(s.p95)}  (target < ${targetMs}ms)  [${status}]`);
  console.log(`    p99        : ${fmt(s.p99)}`);
  console.log(`    max        : ${fmt(s.max)}`);
  return status === "PASS";
}

function printSingleMeasurement(
  label: string,
  ms: number,
  targetMs: number,
): boolean {
  const status = ms <= targetMs ? "PASS" : "FAIL";
  console.log(`\n  ${label}`);
  console.log(`    iterations : 1  (singleton — cannot repeat in same process)`);
  console.log(`    measured   : ${fmt(ms)}  (target < ${targetMs}ms)  [${status}]`);
  return status === "PASS";
}

// ── Box DSL source (literal numbers only — no Param.number) ──────────────────
// Param.number() lowers to op='unknown' in the IR evaluator; using literal
// numbers avoids that path and exercises DSL tokenize→parse→lower→evalIR→STEP.

const BOX_DSL = "b = box(100, 50, 30)\nb";

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const HR = "=".repeat(72);

  console.log(HR);
  console.log("Phase 4 Geometry Kernel Benchmark — BNC ARC Reverse CAD");
  console.log(`Node.js : ${process.version}`);
  console.log(`Platform: ${process.platform} ${process.arch}`);
  console.log(`Date    : ${new Date().toISOString()}`);
  console.log(HR);

  // ── COLD START (single measurement) ──────────────────────────────────────
  // The loader module caches the Promise. We measure the very first call.

  console.log("\n[1/9] WASM kernel cold-start (single measurement)...");
  const coldT0 = performance.now();
  const oc = await loadOcctNode();
  const coldStartMs = performance.now() - coldT0;

  const coldPass = printSingleMeasurement(
    "WASM kernel cold-start",
    coldStartMs,
    3000,
  );

  // ── WARM RE-USE (single measurement, immediately after cold) ──────────────
  // The singleton returns the already-resolved Promise. Await overhead only.

  console.log("\n[2/9] WASM kernel warm re-use (single measurement)...");
  const warmT0 = performance.now();
  await loadOcctNode();
  const warmMs = performance.now() - warmT0;

  const warmPass = printSingleMeasurement(
    "WASM kernel warm re-use (2nd call)",
    warmMs,
    10,
  );

  // ── GEOMETRY OPERATIONS ───────────────────────────────────────────────────
  // Each iteration creates fresh OcctNodeOps + shapes + disposes at the end.
  // We dispose after ALL iterations to avoid measuring GC inside the loop.

  // -- box() ----------------------------------------------------------------
  console.log(`\n[3/9] box() — ${ITERATIONS} iterations after ${WARMUP} warm-up...`);

  // Keep one ops instance alive across all iterations for box/cylinder/fillet
  // so we do not pay allocation overhead per-bench. The shapes accumulate in
  // the garbage list and are freed in a single dispose() at the end.
  const opsLong = new OcctNodeOps(oc);

  const boxStats = runBench(() => {
    opsLong.box(100, 50, 30);
  });
  const boxPass = printStats("box(100, 50, 30)", boxStats, 5);

  // -- cylinder() -----------------------------------------------------------
  console.log(`\n[4/9] cylinder() — ${ITERATIONS} iterations after ${WARMUP} warm-up...`);
  const cylStats = runBench(() => {
    opsLong.cylinder(80, 25, 25);
  });
  const cylPass = printStats("cylinder(height=80, r=25)", cylStats, 5);

  // -- Boolean union() — needs fresh shapes each time ----------------------
  // We cannot reuse a shape after boolean, so we build box+cylinder inside
  // the loop. The accumulated shapes from the warmup phase are intentionally
  // left in opsLong's garbage list to match real usage.
  console.log(`\n[5/9] union() — ${ITERATIONS} iterations after ${WARMUP} warm-up...`);
  const unionStats = runBench(() => {
    // Build two non-overlapping boxes so OCCT does not fail with degenerate result
    const a = opsLong.box(100, 50, 30);
    const b = opsLong.translate(opsLong.box(40, 40, 40), 30, 0, 0);
    opsLong.union(a, b);
  });
  const unionPass = printStats("union(box, translated_box)", unionStats, 200);

  // -- Fillet ---------------------------------------------------------------
  console.log(`\n[6/9] fillet() — ${ITERATIONS} iterations after ${WARMUP} warm-up...`);

  // Build one box to fillet per iteration; shapes accumulate in opsLong
  const filletStats = runBench(() => {
    const shape = opsLong.box(80, 40, 30);
    opsLong.fillet(shape, 3);
  });
  const filletPass = printStats("fillet(box(80,40,30), r=3)", filletStats, 100);

  // Dispose accumulated garbage from the geometry ops benchmarks
  opsLong.dispose();

  // -- STEP export (toSTEP) -------------------------------------------------
  // Build a fresh box for export tests. We build once outside the timed loop
  // so the export timer isolates the write path only.
  console.log(`\n[7/9] toSTEP() — ${ITERATIONS} iterations after ${WARMUP} warm-up...`);
  const opsStep = new OcctNodeOps(oc);
  const boxForStep = opsStep.box(100, 50, 30);
  const stepStats = runBench(() => {
    opsStep.toSTEP(boxForStep);
  });
  const stepPass = printStats("toSTEP(box(100,50,30))", stepStats, 100);
  opsStep.dispose();

  // -- STL export (toSTL) ---------------------------------------------------
  console.log(`\n[8/9] toSTL() — ${ITERATIONS} iterations after ${WARMUP} warm-up...`);
  const opsStl = new OcctNodeOps(oc);
  const boxForStl = opsStl.box(100, 50, 30);
  const stlStats = runBench(() => {
    opsStl.toSTL(boxForStl);
  });
  const stlPass = printStats("toSTL(box(100,50,30))", stlStats, 100);
  opsStl.dispose();

  // -- compileAndRender() STEP (warm kernel) --------------------------------
  // The kernel is already warmed. We measure the full pipeline:
  // DSL tokenize -> parse -> lower -> evalIR -> toSTEP.
  console.log(
    `\n[9/9] compileAndRender(box_dsl, 'step') — ${ITERATIONS} iterations after ${WARMUP} warm-up...`,
  );
  const compileStats = await runAsyncBench(async () => {
    await compileAndRender(BOX_DSL, "step");
  });
  const compilePass = printStats(
    "compileAndRender(box DSL, 'step') warm kernel",
    compileStats,
    500,
  );

  // ── SUMMARY ──────────────────────────────────────────────────────────────

  interface Row {
    label: string;
    p95: number;
    target: number;
    pass: boolean;
  }

  const rows: Row[] = [
    { label: "WASM cold-start (single)",          p95: coldStartMs,        target: 3000, pass: coldPass    },
    { label: "WASM warm re-use (single)",          p95: warmMs,             target: 10,   pass: warmPass    },
    { label: "box()",                              p95: boxStats.p95,       target: 5,    pass: boxPass     },
    { label: "cylinder()",                         p95: cylStats.p95,       target: 5,    pass: cylPass     },
    { label: "Boolean union()",                    p95: unionStats.p95,     target: 200,  pass: unionPass   },
    { label: "fillet()",                           p95: filletStats.p95,    target: 100,  pass: filletPass  },
    { label: "toSTEP()",                           p95: stepStats.p95,      target: 100,  pass: stepPass    },
    { label: "toSTL()",                            p95: stlStats.p95,       target: 100,  pass: stlPass     },
    { label: "compileAndRender() STEP warm",       p95: compileStats.p95,   target: 500,  pass: compilePass },
  ];

  console.log("\n" + HR);
  console.log("Summary");
  console.log(HR);
  const C1 = 38;
  const C2 = 12;
  const C3 = 10;
  console.log(
    `${"Benchmark".padEnd(C1)} ${"p95 / val".padStart(C2)}  ${"Target".padStart(C3)}  Status`,
  );
  console.log("-".repeat(72));
  for (const r of rows) {
    const p95Str = fmt(r.p95).padStart(C2);
    const tgtStr = ("<" + r.target + "ms").padStart(C3);
    const status = r.pass ? "PASS" : "FAIL";
    console.log(`${r.label.padEnd(C1)} ${p95Str}  ${tgtStr}  ${status}`);
  }
  console.log(HR);

  const anyFail = rows.some((r) => !r.pass);
  if (anyFail) {
    const failed = rows.filter((r) => !r.pass);
    console.log(`\n${failed.length} target(s) FAILED:`);
    for (const r of failed) {
      console.log(`  - ${r.label}: p95=${fmt(r.p95)} vs target <${r.target}ms`);
    }
  } else {
    console.log("\nAll targets PASSED.");
  }

  process.exit(anyFail ? 1 : 0);
}

main().catch((err: unknown) => {
  console.error("[benchmark] Fatal error:", err);
  process.exit(2);
});
