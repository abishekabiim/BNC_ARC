# Checkpoint Protocol

> Used by: `master-orchestrator` via execution-engine.md  
> Defines when checkpoints are written, the storage format, and how the
> engine resumes from the latest checkpoint after interruption.

---

## When to Write a Checkpoint

The engine writes a checkpoint entry to `.claude/state/checkpoints.md` after
every one of the following events (append-only, never overwrite):

| Event | Checkpoint Type |
|---|---|
| Engine `start` command issued | `STARTED` |
| Engine `resume` command issued | `RESUMED` |
| Any task reaches `PASSED` | `TASK_COMPLETE` |
| Any task reaches `FAILED` | `TASK_FAILED` |
| Any task reaches `BLOCKED` | `TASK_BLOCKED` |
| Phase gate fires and phase = COMPLETE | `PHASE_COMPLETE` |
| `pause` command acknowledged | `PAUSED` |
| `stop` command acknowledged | `STOPPED` |
| Human approval received (T-6-006) | `HUMAN_APPROVED` |

---

## Checkpoint Entry Format

Each checkpoint is appended to `checkpoints.md` in this format:

```markdown
## [CP-NNN] TYPE — YYYY-MM-DD HH:MM UTC

- **Task:** T-N-NNN — <task name>
- **Phase:** N — <phase name>
- **Phase Progress:** X / Y tasks PASSED (Z%)
- **Overall Progress:** A / 53 tasks PASSED (B%)
- **Engine State:** RUNNING | PAUSED | STOPPED | BLOCKED
- **Next Ready Tasks:** [T-N-NNN, T-N-NNN, ...] or "none"
- **Open Issues:** N (C Critical / H High / M Medium / L Low)
- **Notes:** <optional — failure reason, human decision, etc.>
```

- `CP-NNN` increments from `CP-001`.
- Find the latest by reading the last `##` header in `checkpoints.md`.
- `TYPE` is one of: STARTED, RESUMED, TASK_COMPLETE, TASK_FAILED, TASK_BLOCKED, PHASE_COMPLETE, PAUSED, STOPPED, HUMAN_APPROVED.

---

## Resume Algorithm

On command `start` or `resume`:

```
FUNCTION resume_from_checkpoint():
  // 1. Read task-registry.md — this is the authoritative state source
  registry = READ .claude/state/task-registry.md

  // 2. Read latest checkpoint for context only
  latest_cp = LAST entry in .claude/state/checkpoints.md

  // 3. Validate consistency
  IF registry.overall_passed != latest_cp.overall_passed:
    LOG "Warning: registry and checkpoint disagree — using registry as truth"

  // 4. Find all RUNNING tasks (engine may have been interrupted mid-task)
  interrupted = tasks WHERE status IN [RUNNING, WAITING_REVIEW, WAITING_QA, WAITING_BENCHMARK]
  IF interrupted NOT EMPTY:
    // Re-dispatch the interrupted task from the beginning of its pipeline
    FOR EACH task IN interrupted:
      RESET task.status = READY
      LOG "Resetting interrupted task to READY: " + task.id

  // 5. Compute ready tasks as normal
  ready = compute_ready_tasks(registry)
  RETURN ready
```

**Key rule:** `task-registry.md` is always the authoritative source. Checkpoints are
informational — they help reconstruct history but never override the registry.

---

## Checkpoint Sequence Numbers

Checkpoints are sequential across the entire project lifetime. The counter
in `CP-NNN` never resets. When `checkpoints.md` contains CP-001 through CP-025,
the next checkpoint is CP-026, regardless of which phase it records.

To find the next sequence number:
```
last_cp = grep "^## \[CP-" in checkpoints.md | last
next_num = extract_number(last_cp) + 1
```

---

## Interrupt Safety

If the engine is interrupted mid-pipeline (e.g. context window exhausted,
user stops the agent):

1. Any task with status `RUNNING` or `WAITING_*` is considered **interrupted**.
2. On next `resume`, the engine resets all interrupted tasks to `READY`.
3. The pipeline re-runs from the beginning for that task (idempotent by design).
4. No partial state from the interrupted run is trusted.

This means pipeline stages must be designed so that re-running them is safe:
- Implementation: engineer re-produces the same output (or reads current files and continues)
- Review: reviewer re-reads current files and re-generates verdict
- QA: qa re-runs the full suite
- Benchmark: benchmark-agent re-measures

**No partial pipeline state is persisted** between the registry and checkpoints.
A task is either NOT_STARTED, RUNNING, WAITING_*, or PASSED — never "partially through review."
