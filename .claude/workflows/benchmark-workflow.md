# Benchmark Workflow

> Used by: `master-orchestrator`, `project-manager`  
> Triggered after qa-workflow succeeds when the plan specifies performance targets.
> A phase with defined benchmark targets CANNOT be marked complete if any target
> is missed by more than 5×.

---

## Purpose

Establish performance baselines for new functionality and verify that existing
targets have not regressed. All measurements use `performance.now()` with
50 warm-up + 100 measurement iterations. Pass/fail is evaluated against p95.

---

## Responsible Agents

| Role | Agent | Action |
|---|---|---|
| Dispatcher | `master-orchestrator` or `project-manager` | Initiates the workflow |
| Measurer | `benchmark-agent` | Writes and runs benchmarks |
| Fix Owner | The implementer | Resolves performance regressions |
| Verifier | `master-orchestrator` | Checks results against targets |

---

## Inputs Required

1. **Performance targets** — from the plan phase (or default targets from `benchmark-agent.md`)
2. **Changed files list** — to identify which operations to benchmark
3. **Phase context** — subsystem and operation names
4. **Previous baseline** — from metrics.md (if this is a regression check, not first run)

---

## Default Performance Targets

(From `.claude/agents/benchmark-agent.md`. Plans may override individual targets.)

| Operation | p95 Target |
|---|---|
| CFL loader — 100 components | < 500ms |
| Single component validation | < 5ms |
| Schema validator | < 1ms |
| Registry bySlug | < 0.1ms |
| DSL tokenizer — 1KB | < 2ms |
| DSL parser — 1KB | < 5ms |
| WASM cold-start | < 3000ms |
| WASM warm re-use | < 10ms |
| Extrude operation | < 50ms |
| Boolean union | < 200ms |
| STEP export | < 100ms |

---

## Workflow Steps

```
STEP 1 — Identify applicable targets
  Read the plan phase to find explicit performance targets.
  If none: apply the default targets for the subsystem.
  If this is the first run for a subsystem: this workflow establishes the baseline.

STEP 2 — Dispatch benchmark-agent
  Invoke Agent(subagent_type=benchmark-agent, prompt=<targets + changed files + phase context>)
  Append DISPATCH entry to execution-log.md

STEP 3 — Receive benchmark report
  Read the benchmark-agent output.
  Extract: per-operation p50/p95/p99, pass/fail per target, hot-path analysis if any target missed.

STEP 4 — Evaluate results

  Case A — All targets MET (p95 within target):
    → Update metrics.md with new baselines.
    → Proceed to STEP 7 (record and advance).

  Case B — Target MISSED by ≤ 5× (e.g. 5ms target, actual 20ms):
    → Record in open-issues.md (severity: Medium).
    → Record in missed-items.md.
    → Return hot-path analysis to the implementer.
    → Implementer provides optimisation.
    → Re-run benchmarks. One retry allowed.

  Case C — Target MISSED by > 5× (e.g. 5ms target, actual 30ms+):
    → This is an escalation — do not retry automatically.
    → Set phase status to BLOCKED.
    → Append ESCALATED entry to execution-log.md.
    → Open High issue in open-issues.md.
    → Stop and request human input.

STEP 5 — Retry (for case B)
  After implementer provides optimisation:
  Dispatch benchmark-agent again.
  If target MET: proceed to STEP 7.
  If target still MISSED: determine severity.
    ≤ 5×: ACCEPT with Medium issue. Proceed with notation.
    > 5×: Escalate (case C path).

STEP 6 — Escalation record
  Record all missed targets in missed-items.md.
  Record in open-issues.md.
  Do not block the phase for a < 5× miss after retry — accept and track.

STEP 7 — Record and advance
  Update metrics.md: all p50/p95/p99 values, pass/fail per target.
  Append COMPLETED entry to execution-log.md (event: BENCHMARK_COMPLETE).
  Update project-status.md: advance phase to COMPLETE.
  Proceed to PHASE_COMPLETE sequence in master-orchestrator.
```

---

## Measurement Protocol

All benchmarks must follow this exact protocol. Deviations invalidate results.

```
- Tool:      performance.now() (never Date.now())
- Warm-up:   50 iterations (results discarded)
- Measure:   100 iterations
- Report:    mean, p50, p95, p99
- Pass/fail: evaluated against p95 threshold
- Isolation: each benchmark is self-contained; no shared mutable state
```

---

## Success Criteria

- All targets MET at p95, or missed by ≤ 5× with open issue recorded
- metrics.md updated with new baselines
- No benchmark requires a production code change to pass (changes go through implementer + review cycle)

---

## Failure Criteria

- Any target missed by > 5× after one optimisation attempt
- Benchmark script cannot be run (TypeScript compilation failure)
- WASM artifact missing (for OCCT benchmarks)

---

## Retry Policy

1. **First miss (≤ 5×):** Return hot-path analysis to implementer. One optimisation attempt. Re-run benchmarks.
2. **Miss > 5×:** Immediate escalation — no automatic retry.
3. **After retry still ≤ 5× miss:** Accept, record in open-issues.md (Medium), advance phase.

---

## Rollback Policy

Benchmarks do not modify production code. No rollback is needed.
If an optimisation introduced by the implementer breaks tests, the qa-workflow
is re-run to catch the regression before the phase is marked complete.
