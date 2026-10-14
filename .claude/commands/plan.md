---
description: >
  Invoke the planner agent to produce an implementation plan for a feature,
  bug fix, or architectural change. Accepts a natural-language description of
  the work and any hard constraints. Produces a structured plan document for
  human review before execution.

  Usage: /plan <description of what to build or fix>
---

Invoke the `planner` agent with the following input:

**Request:** $ARGUMENTS

**Platform context:**
- Repository: BNC ARC Reverse CAD platform
- Active architecture: Phase 2 (CFL Component Definition Loader) — frozen
- Hard constraints to carry forward:
  - Do NOT modify public APIs without explicit plan authorisation
  - Do NOT modify SQL schema or migrations
  - Do NOT implement Phase 3 features
  - Do NOT add PostgreSQL dependencies to the CFL subsystem
  - Only one agent owns each subsystem (see Subsystem Map in planner.md)

Produce a complete plan document following the Output Format specified in
`.claude/agents/planner.md`. Surface all open questions before proposing phases.
Stop if any architectural constraint would be violated.
