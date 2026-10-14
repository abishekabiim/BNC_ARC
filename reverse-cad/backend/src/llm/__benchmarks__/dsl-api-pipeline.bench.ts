/**
 * Phase 5 AI Pipeline Benchmark — BNC ARC Reverse CAD
 *
 * Measures the DSL→STEP compilation path wired into the AI pipeline.
 * All geometry benchmarks run against a PRE-WARMED WASM kernel (cold-start
 * was already measured in Phase 4 at ~3138ms and is not repeated here).
 *
 * Targets (p95 unless stated):
 *   compileDsl("box(80, 50, 30)")                     < 1ms
 *   compileAndRender(box DSL, "step") — warm kernel   < 600ms
 *   compileAndRender(mug DSL, "step") — warm kernel   < 2000ms
 *   compileAndRender(tube DSL, "step") — warm kernel  < 200ms
 *
 * Protocol: 10 warm-up iterations + 10 measured iterations.
 * Statistics reported: min, mean, p50, p95, p99, max.
 * Pass/fail is evaluated against p95.
 *
 * Run with (from reverse-cad/backend/):
 *   npx tsx src/llm/__benchmarks__/dsl-api-pipeline.bench.ts 2>/dev/null
 *
 * Redirect stderr to suppress OCCT STEPControl_Writer transfer banners.
 */

import { performance } from "node:perf_hooks";
import { compileDsl } from "../../dsl/index";
import { compileAndRender } from "../../kernel/index";
import { loadOcctNode } from "../../kernel/load-node";

// ── DSL sources ──────────────────────────────────────────────────────────────

const BOX_DSL = "box(80, 50, 30)";

const MUG_DSL = [
  "outer = cylinder(95, 42)",
  "inner = cylinder(88, 36)",
  "inner_t = translate(inner, 0, 0, 8)",
  "body = subtract(outer, inner_t)",
  "ringO_raw = cylinder(14, 26)",
  "ringO = rotateX(ringO_raw, 90)",
  "ringI_raw = cylinder(20, 17)",
  "ringI = rotateX(ringI_raw, 90)",
  "handle_raw = subtract(ringO, ringI)",
  "handle = translate(handle_raw, 54, 0, 52)",
  "union(body, handle)",
].join("\n");

const TUBE_DSL = [
  "outer = cylinder(80, 25)",
  "bore = cylinder(80, 18)",
  "subtract(outer, bore)",
].join("\n");

// ── Harness ──────────────────────────────────────────────────────────────────

const WARMUP = 10;
const ITERATIONS = 10;

interface Stats {
  min: number;
  mean: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
  iterations: number;
}

function computeStats(times: number[]): Stats {
  const sorted = [...times].sort((a, b) => a - b);
  const n = sorted.length;
  const p50 = sorted[Math.floor(n * 0.50)]!;
  const p95 = sorted[Math.floor(n * 0.95)]!;
  const p99 = sorted[Math.floor(n * 0.99)]!;
  const min = sorted[0]!;
  const max = sorted[n - 1]!;
  const mean = sorted.reduce((a, b) => a + b, 0) / n;
  return { min, mean, p50, p95, p99, max, iterations: n };
}

function runSyncBench(fn: () => void): Stats {
  for (let i = 0; i < WARMUP; i++) fn();
  const times: number[] = [];
  for (let i = 0; i < ITERATIONS; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  return computeStats(times);
}

async function runAsyncBench(fn: () => Promise<void>): Promise<Stats> {
  for (let i = 0; i < WARMUP; i++) await fn();
  const times: number[] = [];
  for (let i = 0; i < ITERATIONS; i++) {
    const t0 = performance.now();
    await fn();
    times.push(performance.now() - t0);
  }
  return computeStats(times);
}

// ── Formatting ────────────────────────────────────────────────────────────────

function fmt(ms: number): string {
  return ms.toFixed(3) + "ms";
}

function printStats(
  label: string,
  step: string,
  s: Stats,
  targetMs: number,
): boolean {
  const status = s.p95 <= targetMs ? "PASS" : "FAIL";
  process.stdout.write(`\n  ${label}\n`);
  process.stdout.write(`    step       : ${step}\n`);
  process.stdout.write(`    iterations : ${s.iterations} (after ${WARMUP} warm-up)\n`);
  process.stdout.write(`    min        : ${fmt(s.min)}\n`);
  process.stdout.write(`    mean       : ${fmt(s.mean)}\n`);
  process.stdout.write(`    p50        : ${fmt(s.p50)}\n`);
  process.stdout.write(`    p95        : ${fmt(s.p95)}  (target < ${targetMs}ms)  [${status}]\n`);
  process.stdout.write(`    p99        : ${fmt(s.p99)}\n`);
  process.stdout.write(`    max        : ${fmt(s.max)}\n`);
  return status === "PASS";
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const HR = "=".repeat(72);

  process.stdout.write(HR + "\n");
  process.stdout.write("Phase 5 AI Pipeline Benchmark — BNC ARC Reverse CAD\n");
  process.stdout.write(`Node.js : ${process.version}\n`);
  process.stdout.write(`Platform: ${process.platform} ${process.arch}\n`);
  process.stdout.write(`Date    : ${new Date().toISOString()}\n`);
  process.stdout.write(
    `Protocol: ${WARMUP} warm-up + ${ITERATIONS} measured iterations\n`,
  );
  process.stdout.write(HR + "\n");

  // ── STEP 1 — Pre-warm the WASM kernel ────────────────────────────────────
  // Cold-start was measured in Phase 4 (~3138ms). We load once here so all
  // subsequent compileAndRender() calls exercise the warm path only.

  process.stderr.write("[dsl-api-pipeline.bench] Warming WASM kernel...\n");
  const warmT0 = performance.now();
  await loadOcctNode();
  const warmMs = performance.now() - warmT0;
  process.stderr.write(
    `[dsl-api-pipeline.bench] WASM ready in ${warmMs.toFixed(0)}ms\n`,
  );

  // ── BENCHMARK 1 — compileDsl() overhead ──────────────────────────────────
  // Pure DSL tokenize→parse→lower pipeline; no OCCT involved.

  process.stdout.write(`\n[1/4] compileDsl() — ${ITERATIONS} iterations after ${WARMUP} warm-up...\n`);

  const compileDslStats = runSyncBench(() => {
    const result = compileDsl(BOX_DSL);
    if (!result.ok) throw new Error("compileDsl failed: " + result.errors[0]?.message);
  });

  const compileDslPass = printStats(
    'compileDsl("box(80, 50, 30)")',
    "tokenize → parse → lower (no OCCT)",
    compileDslStats,
    1,
  );

  // ── BENCHMARK 2 — compileAndRender() warm — simple box ───────────────────

  process.stdout.write(
    `\n[2/4] compileAndRender(box, "step") warm — ${ITERATIONS} iterations after ${WARMUP} warm-up...\n`,
  );

  const boxPipelineStats = await runAsyncBench(async () => {
    const buf = await compileAndRender(BOX_DSL, "step");
    if (!buf || buf.length === 0) throw new Error("compileAndRender returned empty buffer");
  });

  const boxPipelinePass = printStats(
    'compileAndRender("box(80, 50, 30)", "step") — warm kernel',
    "compileDsl → evalIR → toSTEP",
    boxPipelineStats,
    600,
  );

  // ── BENCHMARK 3 — compileAndRender() warm — mug ──────────────────────────

  process.stdout.write(
    `\n[3/4] compileAndRender(mug, "step") warm — ${ITERATIONS} iterations after ${WARMUP} warm-up...\n`,
  );

  const mugPipelineStats = await runAsyncBench(async () => {
    const buf = await compileAndRender(MUG_DSL, "step");
    if (!buf || buf.length === 0) throw new Error("compileAndRender(mug) returned empty buffer");
  });

  const mugPipelinePass = printStats(
    "compileAndRender(mug DSL, \"step\") — warm kernel",
    "cylinder × 4 + translate × 2 + subtract × 2 + rotateX × 2 + union",
    mugPipelineStats,
    2000,
  );

  // ── BENCHMARK 4 — compileAndRender() warm — tube ─────────────────────────

  process.stdout.write(
    `\n[4/4] compileAndRender(tube, "step") warm — ${ITERATIONS} iterations after ${WARMUP} warm-up...\n`,
  );

  const tubePipelineStats = await runAsyncBench(async () => {
    const buf = await compileAndRender(TUBE_DSL, "step");
    if (!buf || buf.length === 0) throw new Error("compileAndRender(tube) returned empty buffer");
  });

  const tubePipelinePass = printStats(
    'compileAndRender(tube DSL, "step") — warm kernel',
    "cylinder × 2 + subtract",
    tubePipelineStats,
    200,
  );

  // ── Summary ───────────────────────────────────────────────────────────────

  interface Row {
    label: string;
    p95: number;
    target: number;
    pass: boolean;
  }

  const rows: Row[] = [
    {
      label:  "compileDsl() — box(80,50,30)",
      p95:    compileDslStats.p95,
      target: 1,
      pass:   compileDslPass,
    },
    {
      label:  "compileAndRender() box STEP — warm",
      p95:    boxPipelineStats.p95,
      target: 600,
      pass:   boxPipelinePass,
    },
    {
      label:  "compileAndRender() mug STEP — warm",
      p95:    mugPipelineStats.p95,
      target: 2000,
      pass:   mugPipelinePass,
    },
    {
      label:  "compileAndRender() tube STEP — warm",
      p95:    tubePipelineStats.p95,
      target: 200,
      pass:   tubePipelinePass,
    },
  ];

  process.stdout.write("\n" + HR + "\n");
  process.stdout.write("Summary\n");
  process.stdout.write(HR + "\n");

  const C1 = 40;
  const C2 = 12;
  const C3 = 10;
  process.stdout.write(
    `${"Benchmark".padEnd(C1)} ${"p95".padStart(C2)}  ${"Target".padStart(C3)}  Status\n`,
  );
  process.stdout.write("-".repeat(72) + "\n");
  for (const r of rows) {
    const p95Str = fmt(r.p95).padStart(C2);
    const tgtStr = ("<" + r.target + "ms").padStart(C3);
    const status = r.pass ? "PASS" : "FAIL";
    process.stdout.write(
      `${r.label.padEnd(C1)} ${p95Str}  ${tgtStr}  ${status}\n`,
    );
  }
  process.stdout.write(HR + "\n");

  const anyFail = rows.some((r) => !r.pass);
  if (anyFail) {
    const failed = rows.filter((r) => !r.pass);
    process.stdout.write(`\n${failed.length} target(s) FAILED:\n`);
    for (const r of failed) {
      const ratio = (r.p95 / r.target).toFixed(1);
      process.stdout.write(
        `  - ${r.label}: p95=${fmt(r.p95)} vs target <${r.target}ms (${ratio}x over)\n`,
      );
    }
  } else {
    process.stdout.write("\nAll targets PASSED.\n");
  }

  process.exit(anyFail ? 1 : 0);
}

main().catch((err: unknown) => {
  process.stderr.write(`[dsl-api-pipeline.bench] Fatal error: ${String(err)}\n`);
  process.exit(2);
});
