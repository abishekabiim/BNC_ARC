# Execution Engine

> Loaded by: `master-orchestrator`  
> Defines the autonomous event-driven loop, engine commands, task state machine,
> and all transition rules. The master-orchestrator reads and follows this file
> on every invocation.

---

## Engine Commands

| Command | Description | Side Effects |
|---|---|---|
| `start` | Begin or resume from current task-registry state | Writes RESUMED checkpoint if restarting; else writes STARTED entry |
| `resume` | Identical to `start` — alias for recovery after interruption | Writes RESUMED checkpoint |
| `pause` | Gracefully pause after current task completes | Writes PAUSED checkpoint; sets engine state to PAUSED in task-registry.md |
| `stop` | Hard stop — abort after the current pipeline stage completes | Writes STOPPED checkpoint; sets engine state to STOPPED |
| `retry <task-id>` | Force-retry a FAILED task (reset to READY, dispatch through pipeline) | Writes RETRY entry in execution-log.md; increments retry counter |
| `status` | Print live dashboard without dispatching any work | No state mutations |
| `report` | Generate full progress report for all phases | No state mutations |
| `release-check` | Evaluate Phase 6 gate readiness | No state mutations |

**Command routing logic:**

```
IF command IN [status, report, release-check]:
  READ all state files
  GENERATE output
  STOP (no dispatch)

IF command IN [start, resume]:
  READ all state files
  SELF-VALIDATE state (see self-validation-rules.md)
  COMPUTE ready tasks (see dependency-rules.md)
  DISPATCH next ready task through pipeline
  LOOP until: no ready tasks / PAUSED / STOPPED / BLOCKED

IF command = pause:
  SET engine_state = PAUSED in task-registry.md
  WRITE PAUSED checkpoint
  STOP after current stage completes

IF command = stop:
  SET engine_state = STOPPED in task-registry.md
  WRITE STOPPED checkpoint
  STOP immediately after current stage completes

IF command = retry <task-id>:
  VALIDATE task-id exists in task-registry.md
  VALIDATE task status is FAILED or BLOCKED
  RESET task to READY in task-registry.md
  RESET retry_count to 0
  WRITE RETRY entry in execution-log.md
  DISPATCH task through pipeline
```

---

## Task Status State Machine

10 valid statuses for every task:

```
NOT_STARTED ─────────────────────────────────────────────────────┐
     │                                                           │
     │  (all dependencies PASSED)                               │
     ▼                                                           │
   READY                                                        │
     │                                                           │
     │  (dispatched to pipeline)                                │
     ▼                                                           │
  RUNNING                                                        │
     │                    │                    │                │
     │  (all stages pass)  │  (stage fails)     │  (blocked)    │
     ▼                    ▼                    ▼               │
  PASSED              FAILED               BLOCKED             │
     │                    │                    │               │
     │                    │  (retry issued)     │  (human fix)  │
     │                    ▼                    ▼               │
     │                  READY              READY               │
     │                                                          │
     │  (dependency skipped)                                   │
     ▼                                                          │
  SKIPPED ──────────────────────────────────────────────────────┘

Additional statuses used during pipeline stages:
  WAITING_REVIEW     — implementation complete, awaiting reviewer
  WAITING_QA         — review approved, awaiting qa
  WAITING_BENCHMARK  — qa passed, awaiting benchmark-agent
```

**Transition rules:**
- `NOT_STARTED → READY`: all declared dependency task IDs are PASSED
- `READY → RUNNING`: engine dispatches the task's pipeline
- `RUNNING → WAITING_REVIEW`: implementation stage complete
- `WAITING_REVIEW → WAITING_QA`: review stage APPROVED or APPROVED_WITH_NOTES
- `WAITING_QA → WAITING_BENCHMARK`: qa stage passed (or no benchmark required → PASSED)
- `WAITING_BENCHMARK → PASSED`: all benchmark targets MET (or ≤5× miss accepted)
- Any stage `→ FAILED`: stage returns failure and retry count ≥ max_retries
- Any stage `→ BLOCKED`: stage failure is architectural or human input required
- `FAILED / BLOCKED → READY`: explicit `retry <task-id>` command from human

---

## Autonomous Loop Algorithm

```
FUNCTION autonomous_loop(command):
  WHILE engine_state NOT IN [PAUSED, STOPPED, BLOCKED]:

    // 1. Refresh state
    READ .claude/state/task-registry.md
    READ .claude/state/checkpoints.md

    // 2. Self-validate (abort loop on violation)
    violations = self_validate()
    IF violations NOT EMPTY:
      WRITE violation report to execution-log.md
      SET engine_state = BLOCKED
      STOP — output violations to user

    // 3. Compute dynamic progress
    total = count(all tasks in task-registry.md)
    passed = count(tasks with status = PASSED)
    progress_pct = (passed / total) * 100  // NEVER hardcode

    // 4. Find next ready task
    ready_tasks = tasks WHERE status = READY
    IF ready_tasks IS EMPTY:
      IF all_tasks_passed():
        TRIGGER phase_completion_gate()
        IF all_phases_complete():
          OUTPUT "All phases complete. Run 'release-check' to evaluate readiness."
          STOP
      ELSE:
        running = tasks WHERE status IN [RUNNING, WAITING_*]
        IF running NOT EMPTY:
          OUTPUT "Waiting for: " + running[0].id
          STOP
        ELSE:
          OUTPUT "No ready tasks and no running tasks — state may be BLOCKED."
          SET engine_state = BLOCKED
          STOP

    // 5. Select highest-priority ready task
    next_task = ready_tasks sorted by (phase_number ASC, priority ASC)[0]

    // 6. Execute through pipeline (see pipeline-spec.md)
    result = execute_pipeline(next_task)

    // 7. Update state based on result
    IF result = PASSED:
      UPDATE task-registry.md: status = PASSED, completed_at = now
      APPEND completed-items.md entry
      UPDATE current-phase.md progress
      UPDATE project-status.md
      APPEND execution-log.md: TASK_COMPLETE
      WRITE checkpoint (see checkpoint-protocol.md)

    IF result = FAILED:
      UPDATE task-registry.md: status = FAILED, retry_count++
      APPEND missed-items.md entry
      APPEND open-issues.md entry
      APPEND execution-log.md: TASK_FAILED
      IF retry_count < max_retries:
        SET status = READY  // automatic retry
      ELSE:
        SET engine_state = BLOCKED
        OUTPUT escalation report
        STOP

    // 8. Check for pause/stop signal
    READ .claude/state/task-registry.md engine_state field
    IF engine_state IN [PAUSED, STOPPED]:
      STOP
```

---

## Phase Completion Gate

Triggered automatically when all tasks in a phase reach PASSED.

Required conditions before marking phase COMPLETE:
1. All tasks in the phase have status PASSED in task-registry.md
2. A REVIEW task (type=review) exists for the phase and is PASSED
3. A QA task (type=qa) exists for the phase and is PASSED
4. A BENCHMARK task (type=benchmark) exists if plan specifies performance targets, and is PASSED
5. No open BLOCKING findings in open-issues.md with this phase

On gate pass:
- UPDATE project-status.md: phase status = COMPLETE
- UPDATE metrics.md: final phase metrics
- APPEND execution-log.md: PHASE_COMPLETE
- WRITE phase completion checkpoint
- COMPUTE overall progress dynamically
