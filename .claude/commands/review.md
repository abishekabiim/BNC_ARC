---
description: >
  Invoke the reviewer agent to perform a production-quality code review of the
  files specified. Evaluates across 10 dimensions: correctness, type safety,
  immutability, boundary violations, error codes, performance, public API
  surface, architecture consistency, test coverage signal, and production
  readiness.

  Usage: /review <phase name or list of changed files>
---

Invoke the `reviewer` agent with the following input:

**Scope:** $ARGUMENTS

Read every file in the scope completely before forming any opinion.
Evaluate across all 10 review dimensions defined in `.claude/agents/reviewer.md`.
Classify every finding as BLOCKING, MAJOR, MINOR, or PASS.
Produce the structured review report defined in the reviewer's Output Format.

The verdict must be one of:
- **APPROVED** — zero blocking findings
- **APPROVED WITH NOTES** — zero blocking findings, one or more non-blocking
- **BLOCKED** — one or more blocking findings; do not mark the phase complete
