# QA Workflow

> Used by: `master-orchestrator`, `project-manager`  
> Triggered after the review-workflow returns APPROVED or APPROVED WITH NOTES.
> A phase CANNOT be marked complete without qa reporting zero new test failures.

---

## Purpose

Ensure every production change has adequate test coverage and introduces no
regressions. The qa agent writes tests for all behaviours specified by the
engineer and reviewer, then runs the full suite. This is a hard gate.

---

## Responsible Agents

| Role | Agent | Action |
|---|---|---|
| Dispatcher | `master-orchestrator` or `project-manager` | Initiates the workflow |
| Test Author | `qa` | Writes tests and runs the suite |
| Fix Owner | The implementer | Resolves production bugs revealed by new tests |
| Verifier | `master-orchestrator` | Checks suite results |

---

## Inputs Required

1. **Engineer's completion report** — section: "Tests needed from qa"
2. **Reviewer's report** — section: "Coverage Signal"
3. **Phase context** — plan phase with acceptance criteria
4. **Changed files list** — from implementation-workflow output

---

## Workflow Steps

```
STEP 1 — Dispatch qa agent
  Invoke Agent(subagent_type=qa, prompt=<engineer output + reviewer report + phase context>)
  Append DISPATCH entry to execution-log.md

STEP 2 — Receive qa report
  Read the qa agent's output.
  Extract: tests written, behaviours covered, subsystem results, full suite results, regressions.

STEP 3 — Evaluate coverage
  For each behaviour in "Tests needed from qa":
    [ ] Is it marked [x] in qa's "Behaviours Covered" section?
  For each item in reviewer's "Coverage Signal":
    [ ] Is it marked [x] in qa's "Behaviours Covered" section?
  Record any uncovered behaviours in missed-items.md.

STEP 4 — Evaluate test results

  Case A — All passing, no regressions:
    → Proceed to STEP 7 (record and advance)

  Case B — New tests fail (not regressions — the implementation is wrong):
    → The failing test reveals a production bug.
    → Return to the implementer with the failing test and error output.
    → Implementer fixes the production code (not the test).
    → Re-run qa after the fix.

  Case C — Regressions in other subsystems:
    → Determine which phase's change caused the regression.
    → Return to that implementer for a fix.
    → Re-run qa after the fix.

  Case D — Pre-existing failures (existed before this plan):
    → Record in missed-items.md (category: pre-existing).
    → Do NOT block the current phase for pre-existing failures.
    → Open a Medium issue in open-issues.md.
    → Proceed to STEP 7.

STEP 5 — Fix and re-run (for cases B and C)
  After implementer provides fix:
  Dispatch qa again with the same inputs plus the fix description.
  Max one re-run before escalation.

STEP 6 — Escalation (if re-run still fails)
  Set phase status to BLOCKED.
  Append ESCALATED entry to execution-log.md.
  Record in missed-items.md.
  Open High issue in open-issues.md.
  Stop and request human input.

STEP 7 — Record and advance
  Update metrics.md: test counts, passing/failing, coverage estimate.
  Append COMPLETED entry to execution-log.md (event: QA_COMPLETE).
  Update project-status.md: advance phase to BENCHMARK (if applicable) or COMPLETE.
  If plan specifies benchmark targets: hand off to benchmark-workflow.
  If no benchmark targets: proceed to PHASE_COMPLETE.
```

---

## Test Quality Gates

All of the following must be true before qa-workflow succeeds:

- [ ] All behaviours from "Tests needed from qa" have a test
- [ ] All items from reviewer's "Coverage Signal" have a test
- [ ] Zero new test failures (tests written in this workflow)
- [ ] Zero regressions in other subsystems introduced by this plan
- [ ] No `any` casts added to tests to suppress TypeScript errors
- [ ] Integration tests use real filesystem (`fs.mkdtempSync`) — no mocked fs
- [ ] Tests assert on `e.code` (not `e.message`) for errors that have a code field

---

## Success Criteria

- Zero new test failures
- Zero regressions introduced by this plan
- All specified behaviours covered
- `vitest run` (full suite) completes without plan-introduced failures

---

## Failure Criteria

- New tests fail and the implementer's fix does not resolve them after one retry
- Regressions introduced and not resolved after one fix cycle
- qa cannot write tests because a production interface is ambiguous or wrong

---

## Retry Policy

1. **First failure:** Return specific failing test + error output to the implementer. One fix attempt.
2. **Second failure:** Escalate. Set phase BLOCKED.

**Maximum qa cycles before escalation:** 2

---

## Rollback Policy

If escalated:
1. Do NOT delete newly written test files.
2. Record which tests are failing and what they reveal about the production code.
3. Open issues for each distinct production problem.
4. Human decides: fix production code, accept the test gap, or revert.
