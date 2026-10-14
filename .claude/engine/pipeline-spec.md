# Pipeline Specification

> Used by: `master-orchestrator` via execution-engine.md  
> Defines the mandatory 7-stage pipeline that every `implement` type task
> must traverse. Other task types traverse a subset of these stages.

---

## Pipeline Stages by Task Type

| Stage | implement | plan | review | qa | benchmark | audit | gate |
|---|---|---|---|---|---|---|---|
| 1. PLAN | — | ✓ | — | — | — | — | — |
| 2. IMPLEMENT | ✓ | — | — | — | — | — | — |
| 3. REVIEW | ✓ | — | ✓ | — | — | — | — |
| 4. QA | ✓ | — | — | ✓ | — | — | — |
| 5. BENCHMARK | ✓* | — | — | — | ✓ | — | — |
| 6. STATE_UPDATE | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| 7. CHECKPOINT_WRITE | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

`✓*` = only if the phase plan specifies benchmark targets for this task.

---

## Stage 1 — PLAN

**Owner:** `planner`  
**Trigger:** Task type = `plan`  
**Input:** Phase number, phase name, goals, subsystem constraints, open issues relevant to this phase  
**Output:** A structured plan document with: goals, file manifest, task list, acceptance criteria, interface contracts, performance targets (if applicable)  
**Success:** Plan document is produced and complete (all sections present)  
**Failure:** Planner cannot produce a plan due to unresolved architectural dependency  
**State update:** Record plan document in `completed-items.md`

---

## Stage 2 — IMPLEMENT

**Owner:** `cfl-engineer` | `dsl-engineer` | `occt-engineer` (as defined in task-definitions.md)  
**Trigger:** Task type = `implement`, PLAN stage complete (if applicable)  
**Input:** Full phase context from implementation-workflow.md  
**Output:** Phase completion report (files changed, acceptance criteria results, tsc result, test results)  
**Success:** All acceptance criteria marked [x]; `tsc --noEmit` passes; subsystem tests 0 failing  
**Failure:** Any acceptance criterion fails; tsc errors; new test failures  
**State update:** Set task status = WAITING_REVIEW; update project-status.md

```
DISPATCH: Agent(
  subagent_type = task.owner,
  prompt = implementation-workflow.md inputs + plan phase context
)
```

---

## Stage 3 — REVIEW

**Owner:** `reviewer`  
**Trigger:** Stage 2 complete (implement) OR task type = `review`  
**Input:** Changed files list + phase context + engineer completion report  
**Output:** Structured review report (verdict: APPROVED | APPROVED_WITH_NOTES | BLOCKED, findings by severity)  
**Success:** Verdict = APPROVED or APPROVED_WITH_NOTES (with all BLOCKING findings resolved)  
**Failure:** Verdict = BLOCKED after retry  
**State update:** Set task status = WAITING_QA; record all findings in open-issues.md

```
DISPATCH: Agent(
  subagent_type = reviewer,
  prompt = review-workflow.md inputs + changed files
)
```

---

## Stage 4 — QA

**Owner:** `qa`  
**Trigger:** Stage 3 complete with APPROVED verdict  
**Input:** Engineer output + reviewer report + phase context  
**Output:** QA report (tests written, behaviours covered, full suite results)  
**Success:** Zero new test failures; zero regressions; all specified behaviours covered  
**Failure:** New test failures remain after retry  
**State update:** Set task status = WAITING_BENCHMARK (or PASSED if no benchmark); update metrics.md

```
DISPATCH: Agent(
  subagent_type = qa,
  prompt = qa-workflow.md inputs + engineer output + reviewer report
)
```

---

## Stage 5 — BENCHMARK

**Owner:** `benchmark-agent`  
**Trigger:** Stage 4 complete AND plan specifies performance targets  
**Conditions to SKIP this stage:**
  - Task has no performance targets in the plan
  - Task type is `plan`, `review`, `qa`, `audit`, or `gate`
**Input:** Performance targets + changed files + phase context + baseline from metrics.md  
**Output:** Benchmark report (p50/p95/p99 per operation, pass/fail per target)  
**Success:** All targets MET at p95, or missed ≤5× with issue recorded  
**Failure:** Any target missed >5× after retry  
**State update:** Update metrics.md with new baselines; set task status = PASSED

```
DISPATCH: Agent(
  subagent_type = benchmark-agent,
  prompt = benchmark-workflow.md inputs + targets + changed files
)
```

---

## Stage 6 — STATE_UPDATE

**Owner:** `master-orchestrator` (no agent dispatch — direct state writes)  
**Trigger:** Pipeline's final verification stage completes  
**Actions (in order):**
  1. Run SELF-VALIDATE (see self-validation-rules.md) — abort if violations found
  2. Append to `completed-items.md`
  3. UPDATE `task-registry.md`: task.status = PASSED, task.completed_at = timestamp
  4. UPDATE `current-phase.md`: increment passed count and progress %
  5. UPDATE `project-status.md`: advance task pointer
  6. APPEND to `execution-log.md`: TASK_COMPLETE event
  7. UPDATE `metrics.md` if qa or benchmark data is available

**Atomic rule:** All 7 writes must succeed. If any write fails, the engine
enters BLOCKED state and reports the specific file that could not be written.

---

## Stage 7 — CHECKPOINT_WRITE

**Owner:** `master-orchestrator`  
**Trigger:** Stage 6 (STATE_UPDATE) completes  
**Actions:**
  1. Compute next checkpoint number from last entry in checkpoints.md
  2. Compute current progress (passed / total — never hardcode)
  3. Compute next ready tasks using dependency-rules.md
  4. Append TASK_COMPLETE checkpoint entry to checkpoints.md

**Format:** See checkpoint-protocol.md

**Failure:** If checkpoint write fails, log the error but do not revert stage 6.
The registry is the authoritative state; the checkpoint is auxiliary.
On next resume, the engine will read the registry and recompute progress.
