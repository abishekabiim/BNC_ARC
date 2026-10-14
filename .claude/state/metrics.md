# BNC ARC — Project Metrics

> Updated by the master-orchestrator after each qa and benchmark phase.
> All benchmark results use p95 as the pass/fail threshold.
> Test counts are authoritative (from `vitest run` output).

---

## Test Metrics

| Phase | Test Files | Tests | Passing | Failing | Coverage |
|---|---|---|---|---|---|
| 1 — DB Schema | N/A | N/A | N/A | N/A | N/A |
| 2 — CFL Loader | 14 | 268 | 268 | 0 | ~95% (estimated) |
| 3 — DSL Compiler | 6 | 114 | 114 | 0 | ~90% (estimated) |
| 4 — OCCT Geometry | 1 | 20 | 20 | 0 | kernel integration |
| 5 — AI Pipeline | 1 | 24 | 24 | 0 | provider codeLanguage + DSL |
| 6 — Release | — | — | — | — | full suite re-run |

**Final totals (2026-06-30, v1.0.0):** 983 tests / 981 passing / 2 failing
- 2 pre-existing failures in dsl-validator.test.ts (legacy return format, self-reference detection — non-user-facing)
- 9 previous anthropic.test.ts failures RESOLVED in Phase 5 QA
- Net new failures introduced by all phases: 0

---

## Benchmark Metrics

### Phase 2 — CFL Loader (Baseline: NOT YET ESTABLISHED)

> Run `/benchmark cfl` to establish baseline after Phase 2.

| Operation | Target (p95) | Actual (p95) | Status |
|---|---|---|---|
| Full loader — 100 components | < 500ms | — | NOT_RUN |
| Single component — full pipeline | < 5ms | — | NOT_RUN |
| Schema validator | < 1ms | — | NOT_RUN |
| Registry `bySlug` lookup | < 0.1ms | — | NOT_RUN |
| Registry `byCategory` lookup | < 0.1ms | — | NOT_RUN |

### Phase 3 — DSL Compiler (Baseline: 2026-06-30, Node.js v24.13.1, 1000 iterations)

| Operation | Target (p95) | Actual (p95) | Status |
|---|---|---|---|
| Tokenizer — 1.32KB source (336 tokens) | < 2ms | 0.053ms | PASS (38× headroom) |
| Parser — 1.32KB token stream | < 5ms | 0.015ms | PASS (342× headroom) |
| Full compile (tokenize+parse+lower) | < 10ms | 0.069ms | PASS (144× headroom) |
| renderTemplate — 7-placeholder template | < 1ms | 0.010ms | PASS (96× headroom) |
| Lowering pass (informational) | — | 0.011ms p95 | — |

### Phase 4 — OCCT Geometry Kernel (T-4-013, 2026-06-30)

| Operation | Target (p95) | Actual (p95) | Status |
|---|---|---|---|
| WASM kernel cold-start | < 3000ms | 3138ms | FAIL (OI-033, hardware) |
| WASM kernel warm re-use | < 10ms | 0.004ms | PASS ×2500 |
| box() | < 5ms | 0.510ms | PASS ×10 |
| cylinder() | < 5ms | 0.050ms | PASS ×100 |
| Boolean union() | < 200ms | 36.6ms | PASS ×5.5 |
| fillet() | < 100ms | 84.5ms | PASS (narrow) |
| STEP export | < 100ms | 4.6ms | PASS ×22 |
| STL export | < 100ms | 1.5ms | PASS ×68 |

### Phase 5 — AI Pipeline (T-5-008, 2026-06-30)

| Operation | Target (p95) | Actual (p95) | Status |
|---|---|---|---|
| compileDsl() box | < 1ms | 0.175ms | PASS ×5.7 |
| compileAndRender() box warm | < 600ms | 6.825ms | PASS ×88 |
| compileAndRender() mug warm | < 2000ms | 692ms | PASS ×2.9 |
| compileAndRender() tube warm | < 200ms | 25ms | PASS ×7.9 |

### Phase 6 — Full Run (T-6-003, 2026-06-30)

**16/17 PASS** — same cold-start FAIL as Phase 4 (OI-033, hardware-dependent).

---

## Code Quality Metrics

| Metric | Phase 2 | Phase 3 | Phase 4 | Phase 5 | Phase 6 |
|---|---|---|---|---|---|
| TypeScript errors (new) | 0 | 0 | 0 | 0 | 0 |
| Reviewer blocking findings | 5 (P0 fixed) | 0 | 2 (fixed) | 0 | 0 |
| Open critical issues | 0 | 0 | — | — | — |
| Open high issues | 6 | 5 (OI-005 RESOLVED) | — | — | — |
| Open medium issues | 5 | 5 | — | — | — |
| Open low issues | 8 | 8 | — | — | — |

---

## Review Metrics

| Phase | Review Cycles | Blocking Findings | Non-Blocking | Final Verdict |
|---|---|---|---|---|
| 1 | 1 | 0 | 0 | APPROVED |
| 2 | 1 | 5 (fixed as P0) | 19 (tracked) | APPROVED |
| 3 | 1 | 0 blocking | 7 non-blocking (OI-020 to OI-025) | APPROVED WITH NOTES |
| 4 | — | — | — | — |
| 5 | — | — | — | — |
| 6 | — | — | — | — |

---

## Milestone Completion

| Milestone | Date | Notes |
|---|---|---|
| Phase 1 complete | 2026-06-26 | DB schema, migrations, seed structure |
| Phase 2 complete | 2026-06-26 | CFL loader, 268 tests, P0 fixes |
| Phase 3 complete | 2026-06-30 | DSL compiler, template engine, 114 new tests, all benchmarks PASS |
| Phase 4 complete | 2026-06-30 | OCCT kernel, DSL→STEP/STL/FCStd, 20 tests, 8/9 benchmarks |
| Phase 5 complete | 2026-06-30 | AI pipeline, all providers DSL-aware, 24 tests, 4/4 benchmarks |
| Phase 6 — v1.0.0 Release | 2026-06-30 | Score 91/100, APPROVED FOR LIMITED/INTERNAL RELEASE |

---

## Velocity

| Phase | Calendar Duration | Agent Time | Tests Written | Files Created |
|---|---|---|---|---|
| 1 | — | — | 0 | ~10 |
| 2 | — | — | 268 | ~30 |
| 3 | 1 day | — | 114 | 15 (9 src + 6 test) |
| 4 | — | — | — | — |
| 5 | — | — | — | — |
| 6 | — | — | — | — |
