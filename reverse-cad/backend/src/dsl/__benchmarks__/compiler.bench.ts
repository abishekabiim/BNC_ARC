/**
 * DSL Phase 3 benchmark — BNC ARC DSL Compiler
 *
 * Targets (p95):
 *   tokenizer      < 2ms   for a ~1.5KB DSL source
 *   parser         < 5ms   for a ~1.5KB DSL source
 *   full compile   < 10ms  tokenize + parse + lower combined
 *   renderTemplate < 1ms   for a typical CFL template with {{expr}} placeholders
 *
 * Protocol: 50 warm-up iterations, 1000 measurement iterations.
 * Run with:  npx tsx src/dsl/__benchmarks__/compiler.bench.ts
 */

import { tokenize, parse, lower, renderTemplate } from '../index';

// ── Representative ~1KB DSL source ────────────────────────────────────────────
// Param.number declarations + box/cylinder/union/difference/fillet calls.
// Pure DSL grammar — no inline arithmetic operators (those belong to the
// template engine, not the DSL tokenizer/parser).

const DSL_SOURCE = `
// BNC ARC DSL benchmark source
// Parametric flanged housing with central bore and mounting bosses

width = Param.number("Width mm", 80, 5, 300, 1)
height = Param.number("Height mm", 60, 5, 300, 1)
depth = Param.number("Depth mm", 40, 5, 300, 1)
bore_radius = Param.number("Bore Radius mm", 12, 1, 50, 0.5)
wall_thick = Param.number("Wall Thickness mm", 4, 1, 20, 0.5)
fillet_r = Param.number("Fillet Radius mm", 2, 0.5, 10, 0.25)
chamfer_d = Param.number("Chamfer Distance mm", 1, 0.2, 5, 0.1)
draft_ang = Param.number("Draft Angle deg", 1.5, 0, 10, 0.25)
num_bolts = Param.number("Bolt Count", 6, 2, 16, 1)
bolt_pcd = Param.number("Bolt PCD mm", 60, 10, 250, 1)

// Main body
outer_body = box(width, height, depth)

// Central bore
bore_cyl = cylinder(bore_radius, depth)

// Subtract bore from body
body_bored = difference(outer_body, bore_cyl)

// Top and bottom flanges
top_flange = box(width, wall_thick, depth)
bottom_flange = box(width, wall_thick, depth)

// Bolt bosses
boss_a = cylinder(8, 12)
boss_b = cylinder(8, 12)
boss_c = cylinder(8, 12)
boss_d = cylinder(8, 12)

// Assemble
with_top = union(body_bored, top_flange)
with_bot = union(with_top, bottom_flange)

// Fillet all edges
filleted = fillet(with_bot, fillet_r)

// Apply chamfer
chamfered = chamfer(filleted, chamfer_d)

// Final result
result = union(chamfered, boss_a)
result
`.trim();

// ── Representative CFL template ───────────────────────────────────────────────

const CFL_TEMPLATE = `// Generated housing DSL
width = {{width_mm}}
height = {{height_mm}}
depth = {{depth_mm}}
bore_radius = {{bore_diameter_mm / 2}}
wall_thick = {{wall_thickness_mm}}
fillet_r = {{fillet_radius_mm}}
chamfer_d = {{chamfer_dist_mm}}
outer_body = box(width, height, depth)
bore_cyl = cylinder(bore_radius, depth)
body = difference(outer_body, bore_cyl)
filleted = fillet(body, fillet_r)
filleted`;

const CFL_PARAMS = {
  bore_diameter_mm: 24,
  depth_mm: 40,
  fillet_radius_mm: 2,
  chamfer_dist_mm: 1,
  width_mm: 80,
  wall_thickness_mm: 4,
  height_mm: 60,
};

// ── Benchmark harness ─────────────────────────────────────────────────────────

const WARMUP     = 50;
const ITERATIONS = 1000;

function runBench(fn: () => void): {
  mean: number; p50: number; p95: number; p99: number;
} {
  for (let i = 0; i < WARMUP; i++) fn();

  const times: number[] = [];
  for (let i = 0; i < ITERATIONS; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }

  times.sort((a, b) => a - b);
  const p50  = times[Math.floor(ITERATIONS * 0.50)]!;
  const p95  = times[Math.floor(ITERATIONS * 0.95)]!;
  const p99  = times[Math.floor(ITERATIONS * 0.99)]!;
  const mean = times.reduce((a, b) => a + b, 0) / ITERATIONS;
  return { mean, p50, p95, p99 };
}

// ── Pre-flight ────────────────────────────────────────────────────────────────

const srcLen = DSL_SOURCE.length;
console.log(`DSL source length: ${srcLen} characters (~${(srcLen / 1024).toFixed(2)} KB)`);

const preflight = tokenize(DSL_SOURCE);
if (!preflight.ok) {
  console.error('Tokenize pre-flight FAILED:');
  for (const e of preflight.errors) {
    console.error(`  line ${e.line}:${e.col}  ${e.error}`);
  }
  process.exit(1);
}
console.log(`Token count: ${preflight.tokens.length}`);

// Pre-compute for isolated stage measurements
const PRE_TOKENS = preflight.tokens;
const PRE_AST    = parse(PRE_TOKENS).program;

// ── Execute benchmarks ────────────────────────────────────────────────────────

console.log(`\nRunning benchmarks (${ITERATIONS} iterations after ${WARMUP} warm-up)...\n`);

const tokResult     = runBench(() => tokenize(DSL_SOURCE));
const parseResult   = runBench(() => parse(PRE_TOKENS));
const lowerResult   = runBench(() => lower(PRE_AST));
const compileResult = runBench(() => {
  const t = tokenize(DSL_SOURCE);
  const p = parse(t.tokens);
  lower(p.program);
});
const renderResult  = runBench(() => renderTemplate(CFL_TEMPLATE, CFL_PARAMS));

// ── Targets ───────────────────────────────────────────────────────────────────

interface Target {
  label: string;
  p95Target: number;
  actual: ReturnType<typeof runBench>;
}

const targets: Target[] = [
  { label: 'Tokenizer p95 < 2ms',      p95Target: 2,   actual: tokResult     },
  { label: 'Parser p95 < 5ms',         p95Target: 5,   actual: parseResult   },
  { label: 'Full compile p95 < 10ms',  p95Target: 10,  actual: compileResult },
  { label: 'renderTemplate p95 < 1ms', p95Target: 1,   actual: renderResult  },
];

// ── Report ────────────────────────────────────────────────────────────────────

function fmt(n: number): string { return n.toFixed(4) + 'ms'; }

const HR = '='.repeat(72);
console.log(HR);
console.log('DSL Phase 3 Benchmark Results');
console.log(`Node.js: ${process.version}   Platform: ${process.platform}`);
console.log(`Iterations: ${ITERATIONS} (after ${WARMUP} warm-up)`);
console.log(HR);

for (const t of targets) {
  const { mean, p50, p95, p99 } = t.actual;
  const status = p95 <= t.p95Target ? 'PASS' : 'FAIL';
  console.log(`\n  ${t.label}`);
  console.log(`    mean : ${fmt(mean)}`);
  console.log(`    p50  : ${fmt(p50)}`);
  console.log(`    p95  : ${fmt(p95)}  (target < ${t.p95Target}ms)  [${status}]`);
  console.log(`    p99  : ${fmt(p99)}`);
}

// Informational: lower pass in isolation
{
  const { mean, p50, p95, p99 } = lowerResult;
  console.log(`\n  Lower pass (informational — not a standalone target)`);
  console.log(`    mean : ${fmt(mean)}`);
  console.log(`    p50  : ${fmt(p50)}`);
  console.log(`    p95  : ${fmt(p95)}`);
  console.log(`    p99  : ${fmt(p99)}`);
}

console.log('\n' + HR);
console.log('Summary');
console.log(HR);
const C1 = 32;
console.log(`${'Benchmark'.padEnd(C1)} ${'p95'.padStart(10)}  ${'Target'.padStart(10)}  Status`);
console.log('-'.repeat(72));
for (const t of targets) {
  const status = t.actual.p95 <= t.p95Target ? 'PASS' : 'FAIL';
  console.log(
    `${t.label.padEnd(C1)} ${fmt(t.actual.p95).padStart(10)}  ${('<' + t.p95Target + 'ms').padStart(10)}  ${status}`
  );
}
console.log(HR);

const anyFail = targets.some(t => t.actual.p95 > t.p95Target);
process.exit(anyFail ? 1 : 0);
