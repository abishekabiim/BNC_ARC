# Implementation Workflow

> Used by: `master-orchestrator`, `project-manager`  
> Governs every implementation phase (CFL, DSL, OCCT).
> This workflow must be completed in full before the review-workflow begins.

---

## Purpose

Define the standard execution contract for all engineer agents producing
production code. Ensures consistent input format, acceptance criteria checking,
failure handling, and state recording.

---

## Responsible Agents

| Role | Agent | Action |
|---|---|---|
| Dispatcher | `master-orchestrator` or `project-manager` | Initiates the workflow |
| Implementer | `cfl-engineer`, `dsl-engineer`, or `occt-engineer` | Executes the phase |
| Verifier | `master-orchestrator` | Checks output against acceptance criteria |

---

## Inputs Required

Before dispatching the implementer, the dispatcher must provide:

1. **Phase number and name**
2. **Goal** — one sentence describing the complete deliverable
3. **File manifest** — explicit list of files to create, modify, or delete
4. **Task list** — numbered, verifiable tasks in dependency order
5. **Acceptance criteria** — binary-checkable conditions for each task
6. **Constraints carried forward** — verbatim from the plan
7. **Interface contracts** — any cross-subsystem interfaces that must not break
8. **Prior state** — link to completed-items.md entries this phase depends on

---

## Workflow Steps

```
STEP 1 — Pre-flight checks
  [ ] All dependency phases are COMPLETE in completed-items.md
  [ ] No file in the manifest is currently owned by another active agent
  [ ] The plan has been approved by a human (not just the planner)
  [ ] TypeScript compiles cleanly on the current branch (tsc --noEmit)

STEP 2 — Dispatch implementer
  Invoke Agent(subagent_type=<engineer>, prompt=<full phase context>)
  Append DISPATCH entry to execution-log.md
  Update project-status.md: current task, owner, status=IN_PROGRESS

STEP 3 — Receive output
  Read the engineer's phase completion report.
  Extract: files changed, acceptance criteria results, tsc result, test results.

STEP 4 — Verify acceptance criteria
  For each acceptance criterion in the plan:
    [ ] Is it marked as passed in the engineer's output?
    [ ] Is evidence provided (test pass count, tsc result)?
  If any criterion is unmarked or marked failed: proceed to FAILURE HANDLING.

STEP 5 — Verify compilation
  [ ] Engineer reports tsc --noEmit: PASS
  If FAIL: send back to engineer as a retry with the TypeScript errors listed.

STEP 6 — Verify tests (in-scope only)
  [ ] Engineer reports test suite for this subsystem: N passing / 0 failing (for new tests)
  [ ] No regressions introduced in other subsystems
  If failures: proceed to FAILURE HANDLING.

STEP 7 — Record completion
  Append to completed-items.md (phase, task, owner, files, verification, date)
  Update current-phase.md (increment completion %)
  Update project-status.md (advance task pointer)
  Append COMPLETED entry to execution-log.md

STEP 8 — Hand off to review-workflow
  Trigger review-workflow with the list of changed files and phase context.
```

---

## Success Criteria

- All acceptance criteria marked [x] in engineer output
- `tsc --noEmit` passes
- Subsystem test suite: 0 failures on changed code
- No regressions in other subsystems
- All changed files are within the plan's file manifest (no undeclared changes)

---

## Failure Criteria

Any of:
- One or more acceptance criteria not met
- `tsc --noEmit` reports errors
- New test failures introduced
- Engineer output is missing or uninterpretable
- Changed files outside the declared manifest

---

## Retry Policy

1. **First failure:** Return to the same implementer agent with:
   - The original phase context
   - The specific failure reason (acceptance criterion, tsc error, or test failure)
   - Instruction to fix only the failing criterion — not to rewrite other code
2. **Second failure:** Escalate to the master-orchestrator.
   - Set phase status to BLOCKED
   - Append ESCALATED entry to execution-log.md
   - Record in missed-items.md
   - Open a High issue in open-issues.md
   - Stop and request human input

**Maximum retries:** 1 (one retry before escalation)

---

## Rollback Policy

If a retry fails and the phase must be abandoned:
1. Do NOT delete any partially completed files — leave them as-is for human inspection.
2. Record the exact state in missed-items.md.
3. Set phase status to BLOCKED.
4. The human must decide: revert changes via git, or continue with manual fixes.
5. Master-orchestrator does not execute git operations.
