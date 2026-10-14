/**
 * Isolated compileAndRender benchmark (warm kernel only).
 *
 * Separate from kernel.bench.ts because OCCT's STEPControl_Writer prints verbose
 * transfer banners to stdout for every Transfer call. With 150 iterations in the
 * main bench the banners flood the output file before the result lines are written.
 * This script captures progress to stderr and only writes result lines to stdout.
 *
 * Run with:
 *   npx tsx src/kernel/__benchmarks__/compile-only.bench.ts 2>/dev/null
 * from reverse-cad/backend/.
 */

import { compileAndRender } from "../index";

// Literal DSL — no Param.number (those lower to op='unknown' and would throw
// in evalIR before any shape is produced).
const BOX_DSL = "b = box(100, 50, 30)\nb";

const WARMUP = 50;
const ITERATIONS = 100;

async function main(): Promise<void> {
  // Force WASM init (cold) before timing
  process.stderr.write("[compile-only.bench] Initialising WASM kernel...\n");
  await compileAndRender(BOX_DSL, "step");
  process.stderr.write("[compile-only.bench] WASM ready. Running warm-up iterations...\n");

  for (let i = 0; i < WARMUP; i++) {
    await compileAndRender(BOX_DSL, "step");
  }

  process.stderr.write(`[compile-only.bench] Measuring ${ITERATIONS} iterations...\n`);

  const times: number[] = [];
  for (let i = 0; i < ITERATIONS; i++) {
    const t0 = performance.now();
    await compileAndRender(BOX_DSL, "step");
    times.push(performance.now() - t0);
  }

  times.sort((a, b) => a - b);
  const n = times.length;
  const p50 = times[Math.floor(n * 0.50)]!;
  const p95 = times[Math.floor(n * 0.95)]!;
  const p99 = times[Math.floor(n * 0.99)]!;
  const mean = times.reduce((a, b) => a + b, 0) / n;
  const min = times[0]!;
  const max = times[n - 1]!;

  const fmt = (x: number): string => x.toFixed(3) + "ms";
  const target = 500;
  const status = p95 <= target ? "PASS" : "FAIL";

  const HR = "=".repeat(72);
  // Write result lines to stdout — OCCT banners already flooded stdout above
  // but these lines appear after them and can be extracted by the reader.
  process.stdout.write("\n" + HR + "\n");
  process.stdout.write("compileAndRender() STEP — warm kernel\n");
  process.stdout.write(`  iterations : ${n}\n`);
  process.stdout.write(`  min        : ${fmt(min)}\n`);
  process.stdout.write(`  mean       : ${fmt(mean)}\n`);
  process.stdout.write(`  p50        : ${fmt(p50)}\n`);
  process.stdout.write(`  p95        : ${fmt(p95)}  (target < ${target}ms)  [${status}]\n`);
  process.stdout.write(`  p99        : ${fmt(p99)}\n`);
  process.stdout.write(`  max        : ${fmt(max)}\n`);
  process.stdout.write(HR + "\n");

  process.exit(status === "PASS" ? 0 : 1);
}

main().catch((err: unknown) => {
  process.stderr.write(`[compile-only.bench] Fatal: ${String(err)}\n`);
  process.exit(2);
});
