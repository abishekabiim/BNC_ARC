# Task Definitions

> Static task graph for all 6 phases.  
> Owner: `master-orchestrator` — never modified by engineer agents.  
> Live status tracked in `.claude/state/task-registry.md`.  
> Dependencies are task IDs — ALL must be PASSED for a task to become READY.

---

## Task Types

| Type | Pipeline Stages Required |
|---|---|
| `plan` | PLAN only (planner dispatched; output is a plan document) |
| `implement` | IMPLEMENT → REVIEW → QA → BENCHMARK (if targets exist) |
| `review` | REVIEW only (reviewer dispatched against all phase files) |
| `qa` | QA only (qa dispatched against all phase files) |
| `benchmark` | BENCHMARK only (benchmark-agent dispatched) |
| `audit` | master-orchestrator reads state files and generates report |
| `gate` | Human approval required — master-orchestrator waits |

---

## Phase 1 — Database Schema & Migrations (COMPLETE)

| Task ID | Name | Type | Owner | Priority | Dependencies |
|---|---|---|---|---|---|
| T-1-001 | Database schema design | implement | cfl-engineer | 1 | — |
| T-1-002 | SQL migrations 001-005 | implement | cfl-engineer | 2 | T-1-001 |
| T-1-003 | Phase 1 review | review | reviewer | 3 | T-1-002 |
| T-1-004 | Phase 1 QA | qa | qa | 4 | T-1-003 |

**Phase Gate:** T-1-003 (review) + T-1-004 (qa) must be PASSED.

---

## Phase 2 — Component Definition Loader (COMPLETE)

| Task ID | Name | Type | Owner | Priority | Dependencies |
|---|---|---|---|---|---|
| T-2-001 | Core types and errors (`src/cfl/errors.ts`, `types.ts`) | implement | cfl-engineer | 1 | T-1-004 |
| T-2-002 | Scanner and parser (`src/cfl/scanner.ts`, `parser.ts`) | implement | cfl-engineer | 2 | T-2-001 |
| T-2-003 | Template loader (`src/cfl/template-loader.ts`) | implement | cfl-engineer | 3 | T-2-002 |
| T-2-004 | Validator pipeline (`src/cfl/validators/`) | implement | cfl-engineer | 4 | T-2-003 |
| T-2-005 | Loader and registry (`src/cfl/loader.ts`, `registry.ts`) | implement | cfl-engineer | 5 | T-2-004 |
| T-2-006 | Diagnostics (`src/cfl/diagnostics.ts`) | implement | cfl-engineer | 6 | T-2-005 |
| T-2-007 | Public index and test suite (`src/cfl/index.ts`, tests) | implement | cfl-engineer | 7 | T-2-006 |
| T-2-008 | P0 critical fixes (5 fixes) | implement | cfl-engineer | 8 | T-2-007 |
| T-2-009 | Phase 2 review | review | reviewer | 9 | T-2-008 |
| T-2-010 | Phase 2 QA (268 tests) | qa | qa | 10 | T-2-009 |
| T-2-011 | Phase 2 benchmark baselines | benchmark | benchmark-agent | 11 | T-2-010 |

**Phase Gate:** T-2-009 + T-2-010 + T-2-011 must be PASSED.

---

## Phase 3 — DSL Compiler & Template Engine

| Task ID | Name | Type | Owner | Priority | Dependencies |
|---|---|---|---|---|---|
| T-3-001 | DSL Compiler plan | plan | planner | 1 | T-2-011 |
| T-3-002 | DSL tokenizer (`src/dsl/tokenizer.ts`) | implement | dsl-engineer | 2 | T-3-001 |
| T-3-003 | DSL parser + AST (`src/dsl/parser.ts`, `ast.ts`) | implement | dsl-engineer | 3 | T-3-002 |
| T-3-004 | IR type definitions + lowering (`src/dsl/ir.ts`, `lower.ts`) | implement | dsl-engineer | 4 | T-3-003 |
| T-3-005 | expressions.ts — move from CFL boundary (`src/dsl/expressions.ts`) | implement | dsl-engineer | 5 | T-3-003 |
| T-3-006 | Constraint syntax validator (`src/dsl/validators/constraint.ts`) | implement | dsl-engineer | 6 | T-3-004, T-3-005 |
| T-3-007 | DSL validator entry point (`src/dsl/index.ts`) | implement | dsl-engineer | 7 | T-3-006 |
| T-3-008 | Phase 3 review | review | reviewer | 8 | T-3-007 |
| T-3-009 | Phase 3 QA | qa | qa | 9 | T-3-008 |
| T-3-010 | Phase 3 benchmarks | benchmark | benchmark-agent | 10 | T-3-009 |

**Phase Gate:** T-3-008 + T-3-009 + T-3-010 must be PASSED.

**Known dependency constraint:** T-3-005 must resolve `extractIdentifiers` boundary violation
tracked as OI-005. The function currently lives in `src/cfl/template-loader.ts`;
it must move to `src/dsl/expressions.ts` so CFL does not import from DSL.

---

## Phase 4 — Geometry Kernel Integration

| Task ID | Name | Type | Owner | Priority | Dependencies |
|---|---|---|---|---|---|
| T-4-001 | OCCT Geometry plan | plan | planner | 1 | T-3-010 |
| T-4-002 | WASM loader + kernel init (`src/cad/kernel.ts`) | implement | occt-engineer | 2 | T-4-001 |
| T-4-003 | Sketch + extrude operations (`src/cad/sketch.ts`, `extrude.ts`) | implement | occt-engineer | 3 | T-4-002 |
| T-4-004 | Revolve + fillet + chamfer (`src/cad/revolve.ts`, `fillet.ts`) | implement | occt-engineer | 4 | T-4-003 |
| T-4-005 | Boolean operations (`src/cad/boolean.ts`) | implement | occt-engineer | 5 | T-4-003 |
| T-4-006 | IR consumer — DSL IR → OCCT calls (`src/cad/ir-consumer.ts`) | implement | occt-engineer | 6 | T-4-004, T-4-005, T-3-004 |
| T-4-007 | STEP exporter (`src/exporters/step.ts`) | implement | occt-engineer | 7 | T-4-006 |
| T-4-008 | STL exporter (`src/exporters/stl.ts`) | implement | occt-engineer | 8 | T-4-006 |
| T-4-009 | FCStd exporter (`src/exporters/fcstd.ts`) | implement | occt-engineer | 9 | T-4-006 |
| T-4-010 | LocalProvider geometry generators (`src/kernel/local-provider.ts`) | implement | occt-engineer | 10 | T-4-003 |
| T-4-011 | Phase 4 review | review | reviewer | 11 | T-4-007, T-4-008, T-4-009, T-4-010 |
| T-4-012 | Phase 4 QA | qa | qa | 12 | T-4-011 |
| T-4-013 | Phase 4 benchmarks | benchmark | benchmark-agent | 13 | T-4-012 |

**Phase Gate:** T-4-011 + T-4-012 + T-4-013 must be PASSED.

**Critical embind constraint:** All OpenCascade.js calls must use
`Handle_Geom_Curve_2(x.get())` upcast before `BRepBuilderAPI_MakeEdge`.
The reviewer enforces this on T-4-011.

---

## Phase 5 — AI Agent Pipeline

| Task ID | Name | Type | Owner | Priority | Dependencies |
|---|---|---|---|---|---|
| T-5-001 | AI Pipeline plan | plan | planner | 1 | T-4-013 |
| T-5-002 | AI provider integration (`src/providers/`) | implement | cfl-engineer | 2 | T-5-001 |
| T-5-003 | CFL→DSL→OCCT pipeline (`src/pipeline/`) | implement | dsl-engineer | 3 | T-5-002 |
| T-5-004 | Preview bridge (`src/preview/bridge.ts`) | implement | dsl-engineer | 4 | T-5-003 |
| T-5-005 | MCP server integration (`reverse-cad/mcp-server/`) | implement | dsl-engineer | 5 | T-5-003 |
| T-5-006 | Phase 5 review | review | reviewer | 6 | T-5-004, T-5-005 |
| T-5-007 | Phase 5 QA | qa | qa | 7 | T-5-006 |
| T-5-008 | Phase 5 benchmarks | benchmark | benchmark-agent | 8 | T-5-007 |

**Phase Gate:** T-5-006 + T-5-007 + T-5-008 must be PASSED.

---

## Phase 6 — Production Release

| Task ID | Name | Type | Owner | Priority | Dependencies |
|---|---|---|---|---|---|
| T-6-001 | Full codebase review (all subsystems) | review | reviewer | 1 | T-5-008 |
| T-6-002 | Full test suite run | qa | qa | 2 | T-6-001 |
| T-6-003 | Full benchmark run | benchmark | benchmark-agent | 3 | T-6-002 |
| T-6-004 | Missed items audit | audit | master-orchestrator | 4 | T-6-003 |
| T-6-005 | Release readiness report | audit | master-orchestrator | 5 | T-6-004 |
| T-6-006 | Human approval gate | gate | human | 6 | T-6-005 |
| T-6-007 | Release record | audit | master-orchestrator | 7 | T-6-006 |

**Phase Gate:** T-6-006 (human approval) must be PASSED. This is the only task in
the system that requires human action — the engine halts and awaits explicit
"APPROVE release" from the user.

---

## Task Count Summary

| Phase | Tasks | Currently |
|---|---|---|
| 1 | 4 | PASSED (complete) |
| 2 | 11 | PASSED (complete) |
| 3 | 10 | NOT_STARTED |
| 4 | 13 | NOT_STARTED |
| 5 | 8 | NOT_STARTED |
| 6 | 7 | NOT_STARTED |
| **Total** | **53** | 15 PASSED / 38 NOT_STARTED |

Dynamic progress at Phase 2 completion: `15 / 53 = 28.3%`
