# Self-Validation Rules

> Used by: `master-orchestrator` before every state write (Stage 6 of pipeline).  
> Also run on engine startup (before first dispatch) and after resume.  
> If any invariant is violated, the engine sets state = BLOCKED and reports
> the specific violation before making any state mutation.

---

## When to Run Self-Validation

```
1. On engine start / resume — before first dispatch
2. Before Stage 6 (STATE_UPDATE) — before any file write
3. After reading task-registry.md on every loop iteration
```

---

## The 7 Invariants

### Invariant 1 — Dependency Completeness

> No task may be PASSED unless ALL of its declared dependency task IDs are also PASSED.

```
FOR EACH task WHERE task.status = PASSED:
  FOR EACH dep_id IN task.dependencies:
    ASSERT registry[dep_id].status = PASSED
    VIOLATION: "T-N-NNN is PASSED but dependency <dep_id> is <status>"
```

### Invariant 2 — Phase Completion Consistency

> No phase may be COMPLETE unless ALL tasks belonging to that phase are PASSED.

```
FOR EACH phase WHERE phase.status = COMPLETE:
  FOR EACH task IN tasks_for_phase(phase):
    ASSERT task.status = PASSED
    VIOLATION: "Phase N is COMPLETE but task <id> has status <status>"
```

### Invariant 3 — Progress Accuracy

> The progress percentage stored in project-status.md and current-phase.md
> must equal the dynamically computed value. Reject any write that uses
> a hardcoded or stale percentage.

```
actual_pct = round((count(PASSED tasks) / 53) * 100, 1)
stored_pct = read project-status.md overall_progress

IF abs(actual_pct - stored_pct) > 0.1:
  VIOLATION: "Stored progress <stored_pct>% does not match actual <actual_pct>%"
  USE actual_pct for all writes (do not preserve stale value)
```

### Invariant 4 — No Phantom Running Tasks

> After a resume, there must be no tasks with status RUNNING, WAITING_REVIEW,
> WAITING_QA, or WAITING_BENCHMARK unless the engine is actively dispatching.
> These are interrupt residues and must be reset to READY.

```
IF engine state = STARTING or RESUMING:
  interrupted = tasks WHERE status IN [RUNNING, WAITING_REVIEW, WAITING_QA, WAITING_BENCHMARK]
  IF interrupted NOT EMPTY:
    LOG "Resetting <N> interrupted tasks to READY: " + [ids]
    SET status = READY for all interrupted tasks
    // This is not a violation — it is self-repair
```

### Invariant 5 — Single Owner Per Task

> Each task has exactly one owner. No task may be dispatched to more than one
> agent simultaneously. The owner field in task-definitions.md is static and
> must not be overridden.

```
FOR EACH task:
  ASSERT task.owner is exactly one of:
    [planner, cfl-engineer, dsl-engineer, occt-engineer,
     reviewer, qa, benchmark-agent, master-orchestrator, human]
  VIOLATION: "Task <id> has invalid or multiple owners: <value>"
```

### Invariant 6 — Execution Log Completeness

> Every task status transition must have a corresponding entry in execution-log.md.
> The engine never makes a silent transition.

```
FOR EACH task WHERE status IN [PASSED, FAILED, BLOCKED]:
  ASSERT execution-log.md contains an entry with task_id = task.id
    AND event IN [TASK_COMPLETE, TASK_FAILED, ESCALATED]
  VIOLATION: "No execution-log entry for task <id> with status <status>"
```

This invariant is checked before writing new log entries, not after, to prevent
double-writes. If a task was transitioned in a previous session without a log
entry, write the missing entry before proceeding.

### Invariant 7 — Checkpoint After Every Task

> A TASK_COMPLETE, TASK_FAILED, or TASK_BLOCKED checkpoint must exist for every
> task that has a terminal status (PASSED, FAILED, BLOCKED).

```
FOR EACH task WHERE status IN [PASSED, FAILED, BLOCKED]:
  ASSERT checkpoints.md contains an entry with:
    type IN [TASK_COMPLETE, TASK_FAILED, TASK_BLOCKED]
    AND task_id = task.id
  VIOLATION: "No checkpoint entry for task <id> with terminal status <status>"
```

If missing, write the checkpoint entry before proceeding (self-repair).

---

## Violation Response

When any invariant produces a VIOLATION:

```
1. LOG the violation to execution-log.md:
   | LOG-NNN | <timestamp> | VALIDATION_FAILURE | <invariant number> | <violation message> |

2. Open a High issue in open-issues.md:
   - Title: "State invariant violation: Invariant N"
   - Severity: High
   - Description: <violation message>
   - Required Action: Human must review state files and confirm resolution

3. SET engine_state = BLOCKED in task-registry.md

4. OUTPUT the violation details to the user

5. DO NOT make any further state mutations until the violation is resolved
```

**Exception:** Invariant 4 (phantom running tasks) is self-repairing — the engine
resets tasks to READY and continues without blocking. Log but do not escalate.

---

## Validation Order

Run invariants in this order so that each invariant's precondition is met:

```
1 → Dependency Completeness (requires registry read)
2 → Phase Completion Consistency (requires invariant 1 clean)
3 → Progress Accuracy (requires invariants 1+2 clean)
4 → Phantom Running Tasks (self-repair, always run)
5 → Single Owner (static check, always run)
6 → Execution Log Completeness (requires task statuses to be stable)
7 → Checkpoint After Every Task (requires log to be complete)
```
