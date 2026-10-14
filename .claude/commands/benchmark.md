---
description: >
  Invoke the benchmark-agent to measure performance for a specified subsystem
  or set of operations. Compares results against the platform default targets
  (or targets specified in the current plan). Reports p50/p95/p99 timing and
  identifies regressions.

  Usage: /benchmark <subsystem or operation name>
---

Invoke the `benchmark-agent` with the following input:

**Target:** $ARGUMENTS

Use the default performance targets defined in `.claude/agents/benchmark-agent.md`
unless a plan phase has specified overrides.

Follow the Measurement Protocol exactly:
- 50 warm-up iterations (discarded)
- 100 measurement iterations
- Report mean, p50, p95, p99
- Evaluate pass/fail against p95

If any target is missed by more than 5×, escalate to the project-manager
rather than silently marking it as a failure.
