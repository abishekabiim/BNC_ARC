# Retry Rules

> Used by: `master-orchestrator` via execution-engine.md  
> Defines failure classification, automatic retry limits, reviewer diagnosis,
> and escalation paths for every pipeline stage.

---

## Max Retry Limits Per Stage

| Stage | Max Automatic Retries | After Max Retries |
|---|---|---|
| IMPLEMENT | 1 | Dispatch reviewer for diagnosis → escalate or retry with feedback |
| REVIEW (BLOCKED verdict) | 1 | Escalate to BLOCKED — human input required |
| QA (failures) | 1 | Escalate to BLOCKED — human input required |
| BENCHMARK (>5× miss) | 0 | Immediate escalation — no automatic retry |
| BENCHMARK (≤5× miss) | 1 | Accept after retry if still ≤5×; open Medium issue |

---

## Failure Classification System

When a task reaches FAILED after its retry, the engine dispatches the `reviewer`
agent to classify the failure before escalating. This prevents incorrect escalations.

```
FUNCTION classify_failure(task, failure_details):
  DISPATCH reviewer with:
    - task context (phase, owner, acceptance criteria)
    - failure details (error output, what was attempted)
    - classification request (not a code review — a failure diagnosis)

  reviewer returns one of:

  A. IMPLEMENTATION_MISTAKE
     → The engineer made a fixable error in the code.
     → Action: Reset task to READY with retry_count = 0.
               Provide reviewer feedback to engineer in next dispatch.
               Failure details become part of the dispatch context.
               Max 1 additional retry after feedback.

  B. ARCHITECTURE_ISSUE
     → The task as specified cannot be completed without architectural changes.
     → Action: Set task status = BLOCKED.
               Set phase status = BLOCKED.
               Open Critical issue in open-issues.md.
               Dispatch planner to reassess the plan for this phase.
               Wait for human approval of the revised plan.

  C. REQUIREMENT_AMBIGUITY
     → The task specification is unclear or contradictory.
     → Action: Set task status = BLOCKED.
               Open High issue in open-issues.md.
               Output the specific ambiguity to the user.
               Wait for human clarification before retrying.

  D. ENVIRONMENT_ISSUE
     → Build tools, WASM, or external dependencies are broken.
     → Action: Set engine_state = BLOCKED.
               Open High issue in open-issues.md.
               Output the environment failure details.
               Do NOT retry until environment is resolved.
               Human must confirm environment is fixed before `resume`.
```

---

## Automatic Retry Flow

```
TASK FAILED (first time):
  retry_count = 1
  SET task.status = READY
  APPEND execution-log.md: TASK_RETRY (attempt 1)
  Re-dispatch task with same inputs

  IF passes: → PASSED (normal flow)
  IF fails again:
    → classify_failure(task, failure_details)
    → follow A/B/C/D classification above
```

---

## Review BLOCKED Retry Flow

```
REVIEW returns BLOCKED:
  DISPATCH original engineer with:
    - All BLOCKING findings (verbatim from reviewer report)
    - Instruction: fix only the listed findings, no other changes

  Engineer returns fix.

  DISPATCH reviewer again (second review cycle):
    IF APPROVED or APPROVED_WITH_NOTES:
      → Continue to QA
    IF BLOCKED again:
      → Set phase BLOCKED
      → Escalate to human
```

---

## QA Failure Retry Flow

```
QA reports failures:
  IF new test fails (implementation bug):
    DISPATCH engineer with failing test + error output
    Engineer fixes production code
    DISPATCH qa again (second qa cycle)
    IF passes: → continue to BENCHMARK
    IF still failing: → escalate

  IF regression in another subsystem:
    Identify which phase's change caused regression
    DISPATCH that phase's engineer
    Fix + re-run qa
    Max 1 fix attempt before escalation
```

---

## Escalation Record Format

Every escalation writes to THREE state files atomically:

**execution-log.md:**
```
| LOG-NNN | <timestamp> | ESCALATED | T-N-NNN | <owner> | <stage> | <reason summary> |
```

**missed-items.md:**
```
## MI-NNN — <task name>
- **Status:** ESCALATED
- **Severity:** Critical | High
- **Task:** T-N-NNN
- **Stage:** IMPLEMENT | REVIEW | QA | BENCHMARK
- **Retries:** N / M
- **Failure Summary:** <details>
- **Classification:** IMPLEMENTATION_MISTAKE | ARCHITECTURE_ISSUE | REQUIREMENT_AMBIGUITY | ENVIRONMENT_ISSUE
- **Required Action:** <what human must do>
```

**open-issues.md:**
```
## OI-NNN — <issue title>
- **Severity:** Critical | High
- **Status:** OPEN
- **Phase:** N
- **Task:** T-N-NNN
- **Classification:** <from reviewer diagnosis>
- **Description:** <failure details>
- **Required Resolution:** <specific human action needed>
```

---

## Retry Counter Reset Rules

- Retry counters reset to 0 when a human issues `retry <task-id>` explicitly.
- Retry counters do NOT reset automatically between engine sessions.
- Retry counters are stored in `task-registry.md` (field: `retries`).
- After a human-forced retry, the failure classification from the previous cycle
  is included in the dispatch context as "prior failure context."
