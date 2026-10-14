# Dependency Rules

> Used by: `master-orchestrator` via execution-engine.md  
> Defines the algorithm for computing which tasks are READY on any given
> engine invocation. Applied after reading task-registry.md.

---

## READY Computation Algorithm

A task transitions from `NOT_STARTED` to `READY` when ALL of the following are true:

```
FUNCTION compute_ready_tasks(registry):
  ready = []

  FOR EACH task IN registry WHERE task.status = NOT_STARTED:

    // Rule 1: All declared dependencies are PASSED
    all_deps_passed = ALL(
      registry[dep_id].status = PASSED
      FOR dep_id IN task.dependencies
    )

    // Rule 2: No sibling task with lower priority number is RUNNING
    // (prevents parallel dispatch within a phase when sequential is required)
    no_lower_priority_running = NOT ANY(
      registry[t].phase = task.phase
      AND registry[t].priority < task.priority
      AND registry[t].status IN [RUNNING, WAITING_REVIEW, WAITING_QA, WAITING_BENCHMARK]
      FOR t IN registry
    )

    // Rule 3: No sibling task with lower priority is FAILED or BLOCKED
    // (prevents advancing past a failure — human must resolve first)
    no_lower_priority_blocked = NOT ANY(
      registry[t].phase = task.phase
      AND registry[t].priority < task.priority
      AND registry[t].status IN [FAILED, BLOCKED]
      FOR t IN registry
    )

    // Rule 4: The phase's prerequisite phase is COMPLETE
    // (no phase may start until its preceding phase is fully complete)
    phase_dependency_met = (
      task.phase = 1
      OR registry.phase_statuses[task.phase - 1] = COMPLETE
    )

    IF all_deps_passed
    AND no_lower_priority_running
    AND no_lower_priority_blocked
    AND phase_dependency_met:
      ready.append(task)

  RETURN ready sorted by (phase ASC, priority ASC)
```

---

## Phase Dependency Chain

Phases must complete in strict sequential order:

```
Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5 → Phase 6
```

No task in Phase N+1 may become READY until the PHASE_COMPLETE gate for Phase N fires.

**Exception:** Tasks within a phase that have independent dependencies may be READY simultaneously IF Rule 2 (no-lower-priority-running) does not block them. Currently no two tasks within a phase have the same priority, so only one task per phase runs at a time.

---

## Cross-Phase Task Dependencies

Some tasks have explicit cross-phase dependencies. These are already declared in
`task-definitions.md` but listed here for reference:

| Task | Cross-phase dependency | Reason |
|---|---|---|
| T-3-005 (expressions.ts) | T-3-003 (parser) | depends on AST types being defined first |
| T-4-006 (IR consumer) | T-3-004 (IR types) | imports DSL IR types |
| T-5-002 (AI provider) | T-4-013 (P4 benchmark) | requires P4 complete |
| T-5-003 (pipeline) | T-5-002 (AI provider) | sequential within P5 |

---

## BLOCKED Propagation Rule

If a task reaches BLOCKED status, all tasks in the same phase with higher priority
numbers also have their READY transition blocked (Rule 3 above). This prevents the
engine from skipping past a failure silently.

**Example:** If T-3-006 (constraint validator) becomes BLOCKED, tasks T-3-007 through
T-3-010 will not become READY until T-3-006 is resolved or a human issues `retry T-3-006`.

---

## Progress Computation

Dynamic overall progress (never hardcoded):

```
passed_count  = count(tasks WHERE status = PASSED)
total_count   = count(ALL tasks in task-definitions.md)
overall_pct   = round((passed_count / total_count) * 100, 1)

per_phase_pct = round(
  (count(tasks in phase WHERE status = PASSED) / count(tasks in phase)) * 100, 1
)
```

Current baseline: `15 / 53 = 28.3%` (after Phase 2 complete)
