# Review Workflow

> Used by: `master-orchestrator`, `project-manager`  
> Triggered after every implementation-workflow completes successfully.
> A phase CANNOT be marked complete without a passing review verdict.

---

## Purpose

Ensure every production change is independently reviewed across 10 quality
dimensions before being accepted. The review is a hard gate — not advisory.
BLOCKING findings must be resolved before the QA workflow begins.

---

## Responsible Agents

| Role | Agent | Action |
|---|---|---|
| Dispatcher | `master-orchestrator` or `project-manager` | Initiates the workflow |
| Reviewer | `reviewer` | Performs the review |
| Fix Owner | The implementer that produced the change | Resolves BLOCKING findings |
| Verifier | `master-orchestrator` | Checks verdict and routes findings |

---

## Inputs Required

1. **List of changed files** — from the implementation-workflow output
2. **Phase context** — original plan phase (goal, tasks, acceptance criteria, constraints)
3. **Engineer's completion report** — what was changed and why
4. **Completed-items.md reference** — the completed implementation task entry

---

## Workflow Steps

```
STEP 1 — Dispatch reviewer
  Invoke Agent(subagent_type=reviewer, prompt=<changed files + phase context>)
  Append DISPATCH entry to execution-log.md

STEP 2 — Receive review report
  Read the reviewer's structured output.
  Extract: verdict, blocking findings, non-blocking findings, coverage signal.

STEP 3 — Route by verdict

  If verdict = APPROVED:
    → Proceed to STEP 6 (record and hand off to qa-workflow)

  If verdict = APPROVED WITH NOTES:
    → Record all non-blocking findings in open-issues.md
    → Proceed to STEP 6

  If verdict = BLOCKED:
    → Proceed to BLOCKING RESOLUTION (STEP 4)

STEP 4 — Blocking resolution
  For each BLOCKING finding:
    a. Create or update an entry in open-issues.md (severity: Critical or High)
    b. Record in missed-items.md
    c. Return the blocked finding to the original implementer:
       Dispatch Agent(subagent_type=<engineer>, prompt=<original phase + blocking finding details>)
       Append DISPATCH entry to execution-log.md (event: RETRY)
    d. Receive the fix.
    e. Verify the fix addresses the specific blocking finding.

STEP 5 — Re-review after fix
  Dispatch reviewer again with the same files + fix description.
  If verdict = APPROVED or APPROVED WITH NOTES: proceed to STEP 6.
  If verdict = BLOCKED again:
    → Set phase status to BLOCKED
    → Append ESCALATED entry to execution-log.md
    → Stop and request human input. Do not proceed to qa-workflow.

STEP 6 — Record and advance
  Update open-issues.md: add all non-blocking findings.
  Update metrics.md: increment review cycle count, record findings.
  Append COMPLETED entry to execution-log.md (event: REVIEW_COMPLETE).
  Update project-status.md: advance phase to QA status.
  Hand off to qa-workflow.
```

---

## Review Dimensions

The reviewer evaluates all 10 dimensions defined in `.claude/agents/reviewer.md`:

1. Correctness
2. Type Safety
3. Immutability (Registry and Frozen Structures)
4. Boundary Violations
5. Error Codes
6. Performance
7. Public API Surface
8. Architecture Consistency
9. Test Coverage Signal
10. Production Readiness

---

## Success Criteria

- Reviewer verdict is APPROVED or APPROVED WITH NOTES
- Zero unresolved BLOCKING findings
- All non-blocking findings recorded in open-issues.md
- Review coverage signal captured for qa-workflow input

---

## Failure Criteria

- Reviewer verdict is BLOCKED after one retry cycle
- Reviewer cannot read one or more files in the change manifest
- Fix introduced by the engineer causes a new BLOCKING finding

---

## Retry Policy

1. **First BLOCKED verdict:** Return specific BLOCKING findings to the implementer for fixes. One fix attempt.
2. **Second BLOCKED verdict:** Escalate. Set phase BLOCKED. Stop.

**Maximum review cycles before escalation:** 2

---

## Rollback Policy

If a phase is BLOCKED after the maximum retry count:
1. Do NOT revert code — leave for human inspection.
2. Record all unresolved BLOCKING findings in missed-items.md.
3. Open Critical issues in open-issues.md.
4. The human must decide whether to revert, continue with manual fixes, or accept the risk.
