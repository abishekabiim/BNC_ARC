# Release Workflow

> Used by: `master-orchestrator`  
> Triggered when all implementation phases (1–5) are marked COMPLETE and
> a production release is requested. This is Phase 6.
> Human approval is a mandatory hard gate — the master-orchestrator cannot
> approve a release unilaterally.

---

## Purpose

Perform a final comprehensive verification across all subsystems, produce a
release readiness report, and provide the human with a complete picture of
what is shipping, what known issues remain, and what requires explicit
acceptance before release.

---

## Responsible Agents

| Role | Agent | Action |
|---|---|---|
| Coordinator | `master-orchestrator` | Drives the entire workflow |
| Final reviewer | `reviewer` | Full-codebase review (not just last phase) |
| Final QA | `qa` | Full suite run on a clean build |
| Final benchmarks | `benchmark-agent` | All subsystem benchmarks in one run |
| Release approver | Human | Hard gate — must sign off before release |

---

## Prerequisites

All of the following must be true before the release workflow begins:

- [ ] Phase 1 — COMPLETE in completed-items.md
- [ ] Phase 2 — COMPLETE in completed-items.md
- [ ] Phase 3 — COMPLETE in completed-items.md
- [ ] Phase 4 — COMPLETE in completed-items.md
- [ ] Phase 5 — COMPLETE in completed-items.md
- [ ] Zero OPEN Critical issues in open-issues.md
- [ ] Zero OPEN High issues in open-issues.md (or each has explicit human ACCEPTED status)
- [ ] `tsc --noEmit` passes on the main branch

---

## Workflow Steps

```
STEP 1 — Pre-release gate check
  Read ALL state files.
  Verify all phase prerequisites above.
  If any prerequisite fails: stop and report which gates are not met.

STEP 2 — Full codebase review
  Dispatch reviewer with the scope: entire src/ directory.
  Focus areas: cross-subsystem interfaces, public API surface, error handling.
  If BLOCKED: open Critical issue. Stop and escalate to human.
  If APPROVED or APPROVED WITH NOTES: record and proceed.

STEP 3 — Full test suite run
  Dispatch qa with instruction: run full vitest suite, report all failures.
  Expected: zero failures.
  If failures exist:
    - Pre-existing (in missed-items.md): note them, do not block.
    - New failures: open Critical issue. Stop. Escalate to human.

STEP 4 — Full benchmark run
  Dispatch benchmark-agent with all subsystem targets.
  Compare against baselines in metrics.md.
  If any regression > 2× from baseline: open High issue.
  If any regression > 5× from baseline: open Critical issue. Stop. Escalate.

STEP 5 — Missed items audit
  Read missed-items.md.
  Classify all OPEN items:
    - Critical/High: block release unless human has marked ACCEPTED.
    - Medium: list in release notes, do not block.
    - Low: list in release notes, do not block.

STEP 6 — Produce release readiness report
  Write the report using the format below.
  Present to human for review.

STEP 7 — Human approval gate
  STOP. Do not proceed until the human explicitly approves.
  The master-orchestrator cannot self-approve a release.
  Human response options:
    APPROVE  → proceed to STEP 8
    REJECT   → record rejection, stop, await new instructions
    CONDITIONAL <requirements> → address requirements, then return to STEP 6

STEP 8 — Record release
  Append PHASE_COMPLETE entry to execution-log.md for Phase 6.
  Update project-status.md: mark Phase 6 COMPLETE, overall progress 100%.
  Update metrics.md with final release metrics.
  Update current-phase.md: no next phase (project complete).
```

---

## Release Readiness Report Format

```markdown
# BNC ARC — Release Readiness Report
**Generated:** <ISO timestamp>
**Release Candidate:** Phase 6 — Production Release

---

## Gate Status

| Gate | Status | Notes |
|------|--------|-------|
| Phase 1 complete | ✓ PASS | — |
| Phase 2 complete | ✓ PASS | — |
| Phase 3 complete | ✓ / ✗ | — |
| Phase 4 complete | ✓ / ✗ | — |
| Phase 5 complete | ✓ / ✗ | — |
| Zero critical issues | ✓ / ✗ | [list if failing] |
| Zero high issues | ✓ / ✗ | [list or "all ACCEPTED"] |
| Full reviewer APPROVED | ✓ / ✗ | — |
| Full suite passing | ✓ / ✗ | [N passing / M failing] |
| All benchmarks MET | ✓ / ✗ | [list of misses] |
| TypeScript clean | ✓ / ✗ | — |

---

## Overall Verdict: READY | NOT READY

---

## Known Issues Shipping (human must explicitly accept each)

### Critical (must be resolved or explicitly accepted)
[list or "none"]

### High (explicitly accepted by human or must be resolved)
[list with ACCEPTED / UNRESOLVED status]

### Medium (shipping with known limitations)
[list or "none"]

---

## Test Summary
- Tests: N passing / M failing
- Pre-existing failures: [list]
- New failures: [none | list]

---

## Benchmark Summary
| Operation | Baseline | Current | Delta | Status |
|---|---|---|---|---|
| CFL 100 components | Xms | Xms | +N% | MET / MISSED |
| ...

---

## Release Notes (auto-generated from completed-items.md)
### Phase 2
- Component Definition Loader: 268 tests, full validation pipeline
- P0 fixes: 5 critical issues resolved

### Phase 3
[generated from completed items]

### Phase 4
[generated from completed items]

### Phase 5
[generated from completed items]

---

## Human Approval Required

**This report requires explicit human sign-off before release proceeds.**

To approve: respond with "APPROVE release"
To reject: respond with "REJECT — <reason>"
To request changes: respond with "CONDITIONAL — <requirements>"
```

---

## Success Criteria

- Human explicitly approves
- Zero OPEN Critical issues
- Zero OPEN High issues (or each marked ACCEPTED by human)
- Full test suite: zero failures introduced after Phase 1
- All benchmark targets MET or ≤ 5× miss with human acceptance

---

## Failure Criteria

- Human rejects the release
- A Critical issue is found during the release workflow that was not in open-issues.md
- The full test suite has new failures not present in missed-items.md

---

## Retry Policy

There is no automatic retry for the release workflow. Each iteration requires
human input. The human drives the cadence by responding APPROVE, REJECT, or
CONDITIONAL.

---

## Rollback Policy

If a release is rejected or a critical issue is found after deployment
(outside the scope of this workflow), the master-orchestrator:
1. Records the incident in execution-log.md.
2. Opens Critical issues in open-issues.md.
3. Records in missed-items.md.
4. Waits for human instructions — does NOT execute rollback operations unilaterally.
