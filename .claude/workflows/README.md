# Workflows

This directory contains multi-agent workflow scripts for the BNC ARC platform.

Workflows are invoked via the `Workflow` tool and orchestrate multiple agents
deterministically. Each workflow script exports a `meta` object and a script
body using `agent()`, `pipeline()`, `parallel()`, and `phase()`.

## Available Workflows

_(None yet — workflows are added here as plan phases are completed.)_

## Naming Convention

```
<subsystem>-<action>.ts

Examples:
  cfl-full-validation.ts     — scan → validate → register all CFL components
  phase-execute.ts           — execute a planner-generated plan via PM + agents
  regression-suite.ts        — run all tests + benchmarks and produce a report
```

## Workflow Authorship

Workflows are authored by the planner or project-manager as part of a plan phase.
They are NOT authored by engineer agents.

Each workflow must:
1. Export `const meta = { name, description, phases }` as a pure literal.
2. Use `phase()` calls matching the `meta.phases` array exactly.
3. Use `pipeline()` by default. Only use `parallel()` when all results from a
   prior stage are genuinely needed before the next stage can begin.
4. Never hardcode file paths — receive them via `args`.
5. Never use `Date.now()` or `Math.random()` (breaks resume).
