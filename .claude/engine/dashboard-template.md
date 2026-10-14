# Live Dashboard Template

> Used by: `master-orchestrator` on `status` command or at start of each loop iteration.  
> All values must be computed dynamically from task-registry.md and state files.  
> NEVER hardcode percentages, task counts, or issue counts.

---

## Dashboard Format

```
╔══════════════════════════════════════════════════════════════════╗
║  BNC ARC — Reverse CAD Platform                                  ║
║  Engine State: RUNNING | PAUSED | STOPPED | BLOCKED              ║
║  Timestamp: YYYY-MM-DD HH:MM UTC                                 ║
╚══════════════════════════════════════════════════════════════════╝

OVERALL PROGRESS  [████████░░░░░░░░░░░░░░░░░░░░]  28.3%  (15/53 tasks)

PHASES
  Phase 1  Database Schema           ████████████  COMPLETE   4/4    100%
  Phase 2  Component Def. Loader     ████████████  COMPLETE  11/11   100%
  Phase 3  DSL Compiler              ░░░░░░░░░░░░  NOT_STARTED  0/10    0%
  Phase 4  Geometry Kernel           ░░░░░░░░░░░░  NOT_STARTED  0/13    0%
  Phase 5  AI Agent Pipeline         ░░░░░░░░░░░░  NOT_STARTED   0/8    0%
  Phase 6  Production Release        ░░░░░░░░░░░░  NOT_STARTED   0/7    0%

CURRENT TASK
  ID:      T-3-001
  Name:    DSL Compiler plan
  Phase:   3
  Owner:   planner
  Status:  READY
  Retries: 0 / 1

PIPELINE STATUS (last completed)
  T-2-011  Phase 2 benchmark baselines          PASSED  ✓

NEXT READY
  → T-3-001  DSL Compiler plan  [planner]

OPEN ISSUES
  Critical:  0
  High:      6  ← [OI-001, OI-002, OI-003, OI-004, OI-005, OI-006]
  Medium:    5
  Low:       8

METRICS (Phase 2 final)
  Tests:      268 passing / 0 new failing
  TypeScript: clean (0 errors)
  Benchmark:  baselines established
  Reviews:    1 cycle (5 blocking fixed as P0, 19 non-blocking tracked)

CHECKPOINTS
  Latest:   CP-003  PHASE_COMPLETE  Phase 2
  Previous: CP-002  TASK_COMPLETE   T-2-011
```

---

## Progress Bar Rendering

Progress bars use 12 filled characters for 100%:

```
filled = round((passed / total) * 12)
empty  = 12 - filled
bar    = "█" * filled + "░" * empty
```

Recomputed on every dashboard render from current registry state.

---

## Color/Icon Conventions (text-only)

| Symbol | Meaning |
|---|---|
| `✓` | PASSED |
| `→` | RUNNING or next to dispatch |
| `✗` | FAILED or BLOCKED |
| `⏸` | PAUSED |
| `!` | requires human action |
| `░` | empty progress |
| `█` | filled progress |

---

## When to Render the Dashboard

- On `status` command (full dashboard, no dispatch)
- At the START of each autonomous loop iteration (compact one-line prefix only)
- After every TASK_COMPLETE (compact progress line)
- On BLOCKED state (full dashboard + escalation details)

**Compact progress line format:**
```
[T-N-NNN PASSED] Progress: X/53 (Y%) | Next: T-N-NNN
```

**Blocked state format:**
```
╔══════════════════════════════════════════════════════════════════╗
║  !! ENGINE BLOCKED — HUMAN INPUT REQUIRED                       !!║
╚══════════════════════════════════════════════════════════════════╝

Blocked On:  T-N-NNN — <task name>
Stage:       IMPLEMENT | REVIEW | QA | BENCHMARK
Failure:     <classification from retry-rules.md>
Retries:     N / M

Required Action:
  <specific instruction for human>

To resume after resolving:  retry T-N-NNN
```
