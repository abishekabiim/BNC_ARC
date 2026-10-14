# BNC ARC — Open Issues

> Maintained by the master-orchestrator.
> Issues are appended on failure or on reviewer finding.
> Status transitions: OPEN → IN_PROGRESS → RESOLVED | DEFERRED | ACCEPTED
> Only the human or a completed fix may close a Critical or High issue.

---

## Format

```
### [OI-NNN] <title>
- **Severity:** Critical | High | Medium | Low
- **Phase:** <number>
- **Owner:** <agent or "unassigned">
- **Status:** OPEN | IN_PROGRESS | RESOLVED | DEFERRED | ACCEPTED
- **Detected:** <date>
- **Description:** <precise statement of the issue>
- **Impact:** <what breaks without resolution>
- **Resolution:** <blank until resolved>
- **Ref:** <completed-items.md or missed-items.md cross-reference>
```

---

## Critical

_No critical issues currently open._

---

## High

### [OI-001] `param_bindings` → `template.param_refs` cross-check missing
- **Severity:** High
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Description:** Params used in feature node `param_bindings` are not verified against `template.param_refs`. A component can reference a param in a binding that is not declared in the template ref list, silently producing broken template output.
- **Impact:** Template instantiation failure at runtime; not caught at load time.
- **Resolution:**
- **Ref:** MI-002

### [OI-002] O(n×M) `find()` in `validateSemantic` build-index check
- **Severity:** High
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Description:** `c.feature_nodes.find(x => x.node_id === depId)` inside a nested loop creates O(N×M) complexity. Should be replaced with a pre-built Map.
- **Impact:** Quadratic performance degradation for components with large feature node graphs.
- **Resolution:**
- **Ref:** MI-005

### [OI-003] `SLUG_RE` defined in two validator files
- **Severity:** High
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Description:** Identical regex defined independently in `validators/dependency.ts` and `validators/relationships.ts`. Will silently diverge on maintenance.
- **Impact:** Inconsistent slug validation between the two validators.
- **Resolution:**
- **Ref:** MI-008

### [OI-004] No test: schema gate stops downstream validators
- **Severity:** High
- **Phase:** 2
- **Owner:** `qa`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Description:** No test verifies that when `schemaValidator` (isGate: true) produces an error, subsequent validators are not called for that component.
- **Impact:** Gate regression would not be caught by the test suite.
- **Resolution:**
- **Ref:** MI-012

### [OI-005] `extractIdentifiers` is in the wrong subsystem
- **Severity:** High
- **Phase:** 2 → 3
- **Owner:** `dsl-engineer` (Phase 3)
- **Status:** RESOLVED
- **Detected:** 2026-06-26
- **Description:** `extractIdentifiers` lived in `src/cfl/template-loader.ts` but is a DSL-layer utility.
- **Impact:** CFL layer had a structural dependency on DSL logic. Cross-layer import from `validators/relationships.ts`.
- **Resolution:** Resolved in Phase 3 T-3-005 (2026-06-30). `extractIdentifiers` + `evaluateExpression` now live in `src/dsl/expressions.ts`. `template-loader.ts`, `validators/relationships.ts`, `cfl/index.ts`, and `cfl/__tests__/template-loader.test.ts` all updated to import from DSL layer. Zero regressions in 268 CFL tests.
- **Ref:** P3-T005

### [OI-006] Schema sub-validator internals exposed through public index
- **Severity:** High (API surface pollution)
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Description:** `schema/index.ts` re-exports `validateParamSchema`, `validateFeatureNodeSchema`, etc. These are reachable through `cfl/index.ts`, making them an unintended public API.
- **Impact:** External callers can take dependencies on internal helpers; breaking them becomes a public API break.
- **Resolution:**
- **Ref:** MI-009

### [OI-020] `IRBoolNode` declared but no factory and never produced by lowerer
- **Severity:** High
- **Phase:** 3
- **Owner:** `dsl-engineer`
- **Status:** RESOLVED
- **Detected:** 2026-06-30
- **Description:** `IRBoolNode` was part of `IRPrimitive` union but `irBool()` factory did not exist.
- **Resolution:** Added `irBool(v: boolean): IRBoolNode` factory to `ir.ts` and exported from `index.ts`. 2026-06-30.
- **Ref:** Phase 3 review finding N1

### [OI-021] `Param.number()` as expression statement produces `IRParamDef` with `name: ''`
- **Severity:** High
- **Phase:** 3
- **Owner:** `dsl-engineer`
- **Status:** RESOLVED
- **Detected:** 2026-06-30
- **Description:** Bare `Param.number(...)` (not assigned to variable) produced empty-name IRParamDef.
- **Resolution:** `lower.ts` now emits `LowerError` when `Param.number` is used as expression statement (not assignment). Guard via `inAssignment` flag. Test added in lower.test.ts. 2026-06-30.
- **Ref:** Phase 3 review finding N2

### [OI-022] `IRProgram.finalValue` is `irNumber(0)` sentinel for empty programs — ambiguous
- **Severity:** High
- **Phase:** 3
- **Owner:** `dsl-engineer`
- **Status:** RESOLVED
- **Detected:** 2026-06-30
- **Description:** Empty DSL programs returned `finalValue = irNumber(0)` which Phase 4 couldn't distinguish from a real zero.
- **Resolution:** `IRProgram.finalValue` now typed as `IRValue | null`; `lower.ts` returns `null` for empty programs. Test updated in lower.test.ts. 2026-06-30.
- **Ref:** Phase 3 review finding N3

---

## Medium

### [OI-023] `PLACEHOLDER_RE` duplicated between `cfl/template-loader.ts` and `dsl/template-engine.ts`
- **Severity:** Medium
- **Phase:** 3
- **Owner:** `dsl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** Identical `/\{\{([^}]+)\}\}/g` regex defined independently in both files. `cfl/template-loader.ts` also re-implements `extractPlaceholders` locally instead of importing from `dsl/template-engine`.
- **Impact:** Silent drift if one regex is updated without the other.
- **Resolution:** Import `extractPlaceholders` from `../dsl/template-engine` in `cfl/template-loader.ts` and remove local copy.
- **Ref:** Phase 3 review finding N4

### [OI-024] `parseCmp` casts both operands as `number` before comparison operators
- **Severity:** Medium
- **Phase:** 3
- **Owner:** `dsl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** `const l = left as number; const r = right as number;` in `expressions.ts:parseCmp` casts unconditionally before applying `==` / `!=`. The cast documents intent incorrectly (non-numeric operands would fail at `parseAdd` before reaching the cast, not at the cast itself).
- **Impact:** Minor type safety issue; `==` / `!=` cannot be used for string equality as documented.
- **Resolution:** Remove `as number` casts; use `left === right` directly for equality comparisons.
- **Ref:** Phase 3 review finding N6

### [OI-025] String escape sequences in DSL tokenizer are not processed
- **Severity:** Medium
- **Phase:** 3
- **Owner:** `dsl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** Backslash sequences in DSL string literals (e.g. `\"`, `\n`, `\\`) are kept as raw two-character sequences in the token value. `\"` in a label becomes `\"` in the `IRParamDef.label` string.
- **Impact:** Low priority (DSL strings currently used only for Param labels, not arbitrary data). Surprises if escape sequences are used in production.
- **Resolution:** Add unescaping step in parser's string literal handling (`\"` → `"`, `\\` → `\`, `\n` → newline).
- **Ref:** Phase 3 review finding N7

### [OI-007] `display_order` uniqueness not validated
- **Severity:** Medium
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Description:** `validateSemantic` does not check for duplicate `display_order` values across a component's params.
- **Impact:** Non-deterministic UI ordering for affected components.
- **Resolution:**
- **Ref:** MI-001

### [OI-008] `industry.priority` duplicate value not caught
- **Severity:** Medium
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Description:** Two industry tags on the same component can share the same `priority` value with no validation error.
- **Impact:** Undefined behavior in queries that assume a unique primary industry.
- **Resolution:**
- **Ref:** MI-004

### [OI-009] `Date.now()` for stage timing — sub-millisecond accuracy lost
- **Severity:** Medium
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Description:** `pipeline.ts` uses `Date.now()` (1ms resolution) for per-validator stage timing. Validators completing in < 1ms always record 0ms.
- **Impact:** `slowestValidationStage` metric is inaccurate; performance profiling is misleading.
- **Resolution:**
- **Ref:** MI-010

### [OI-010] No cycle detection test in semantic.ts
- **Severity:** Medium
- **Phase:** 2
- **Owner:** `qa`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Description:** No test creates a genuine dependency cycle in `feature_nodes.dependency_node_ids` and verifies that `detectCycle` catches it.
- **Impact:** Cycle detection regression goes undetected.
- **Resolution:**
- **Ref:** MI-013

### [OI-011] Scanner false-positive: duplicate filename ≠ duplicate slug
- **Severity:** Medium
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Description:** Scanner emits a `Duplicate filename` error based on basename alone, before JSON is parsed. Two files with the same name but different slugs are valid. The loader's slug-level dedup is the authoritative check.
- **Impact:** False-positive errors for valid seed structures.
- **Resolution:**
- **Ref:** MI-014

---

## Low

### [OI-012] `DuplicateKeyChecker` nested key edge cases untested
- **Severity:** Low
- **Phase:** 2
- **Owner:** `qa`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Ref:** MI-011

### [OI-013] `process.memoryUsage()` not guarded for non-Node environments
- **Severity:** Low
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Ref:** MI-015

### [OI-014] `walkDir` TOCTOU race
- **Severity:** Low
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Ref:** MI-016

### [OI-015] `duplicateTemplates` count misleading for intentional content sharing
- **Severity:** Low
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Ref:** MI-017

### [OI-016] `ws()`/`primitive()` regex per character in parser
- **Severity:** Low
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Ref:** MI-018

### [OI-017] String accumulation in `DuplicateKeyChecker.string()`
- **Severity:** Low
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Ref:** MI-019

### [OI-018] Example params not checked for `is_required` completeness
- **Severity:** Low
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Ref:** MI-003

### [OI-019] Two-pass `conflicts_with` loop redundancy
- **Severity:** Low
- **Phase:** 2
- **Owner:** `cfl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-26
- **Ref:** MI-006

### [OI-026] Boolean operations retry with same potentially-mutated operand objects
- **Severity:** High
- **Phase:** 4
- **Owner:** `occt-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** `union()`, `subtract()`, `intersect()` in `occt-node-ops.ts` retry failed boolean ops by constructing a new `BRepAlgoAPI_Fuse_3` (or Cut/Common) with the original `a` and `b` handle objects. If OCCT mutated the input shapes during the failed first attempt, the retry operates on corrupted topology.
- **Impact:** Rare but possible silent wrong geometry or OCCT assertion failure on complex boolean ops that fail their first attempt.
- **Resolution:** Copy operands with `BRepBuilderAPI_Copy` before retry, or document with evidence that OCCT guarantees operand immutability.
- **Ref:** Phase 4 review finding HIGH-1

### [OI-027] `Date.now()` used for WASM load timing instead of `performance.now()`
- **Severity:** Low
- **Phase:** 4
- **Owner:** `occt-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** `load-node.ts` uses `Date.now()` for WASM cold-start timing. Resolution is 1ms; `performance.now()` gives sub-millisecond resolution.
- **Impact:** Cosmetic — startup log is imprecise. No functional impact.
- **Resolution:** Replace `Date.now()` with `performance.now()` from `node:perf_hooks`.
- **Ref:** Phase 4 review finding HIGH-2

### [OI-028] `performance` in vm.Script sandbox may be `undefined` on Node < 16
- **Severity:** Medium
- **Phase:** 4
- **Owner:** `occt-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** `occt-loader.cjs` provides `performance: typeof performance !== 'undefined' ? performance : undefined` to the vm sandbox. On Node < 16, `performance` is not a global and resolves to `undefined`, causing Emscripten's timing calls to throw at WASM init time.
- **Impact:** WASM fails to load on Node < 16. Phase 4 requires Node 16+; this is not yet documented.
- **Resolution:** Replace with `require('perf_hooks').performance` as fallback, or add a Node ≥ 16 engine constraint to `package.json`.
- **Ref:** Phase 4 review finding MEDIUM-1

### [OI-029] Sketch segment build errors swallowed — opaque "no segments" error
- **Severity:** Medium
- **Phase:** 4
- **Owner:** `occt-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** `sketch-builder.ts` silently catches and `console.warn`s per-segment build errors. The final "has no segments" error includes no segment-level detail, making debugging malformed sketches difficult.
- **Impact:** Poor developer experience when sketch method args are wrong. Silent data loss in error messages.
- **Resolution:** Accumulate segment errors and include them in the "no segments" exception message.
- **Ref:** Phase 4 review finding MEDIUM-2

### [OI-030] ZIP writer omits explicit directory entries for `BRep/` path prefix
- **Severity:** Medium
- **Phase:** 4
- **Owner:** `occt-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** `zip-store.ts` writes `BRep/Shape.brp` without a preceding directory entry for `BRep/`. Some ZIP implementations (including some FreeCAD/minizip builds) require explicit directory entries.
- **Impact:** Generated `.FCStd` files may fail to open in certain FreeCAD/BNC CAD builds.
- **Resolution:** Emit a directory entry (method=STORE, data=empty Buffer) for each path prefix before the file entry.
- **Ref:** Phase 4 review finding MEDIUM-3

### [OI-031] Fillet/chamfer edge handle leaked if `Add_2` throws
- **Severity:** Low
- **Phase:** 4
- **Owner:** `occt-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** `tryFillet` and `tryChamfer` in `occt-node-ops.ts` call `edge.delete()` after `maker.Add_2(radius, edge)`. If `Add_2` throws, the edge handle is not deleted.
- **Impact:** Minor memory leak per failed fillet/chamfer edge. Accumulated under intensive use.
- **Resolution:** Wrap in `try { maker.Add_2(radius, edge); } finally { edge.delete(); }`.
- **Ref:** Phase 4 review finding LOW-1

### [OI-032] Stale JSDoc comment in `fcstd.ts` still references `ProgramVersion="0.21.0"`
- **Severity:** Low
- **Phase:** 4
- **Owner:** `occt-engineer`
- **Status:** RESOLVED (2026-06-30)
- **Detected:** 2026-06-30
- **Description:** The module-level JSDoc block in `fcstd.ts` line 10 still documents `ProgramVersion="0.21.0"` after the fix changed the actual XML to `"1.1.1"`.
- **Impact:** Misleading documentation only.
- **Resolution:** Updated line 10 to `ProgramVersion="1.1.1"` in fcstd.ts JSDoc.
- **Ref:** Phase 4 review finding LOW-3 (NEW finding)

---

## Resolved Issues

### [OI-005] `extractIdentifiers` is in the wrong subsystem
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** Moved to `src/dsl/expressions.ts` in Phase 3 T-3-005. CFL layer updated.

### [OI-020] `IRBoolNode` declared but no factory
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** `irBool()` factory added to `ir.ts` in Phase 3 reviewer fix N1.

### [OI-021] `Param.number()` as expression statement produces `IRParamDef` with `name: ''`
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** `lower.ts` now emits `LowerError` when `Param.number` is not in assignment context.

### [OI-022] `IRProgram.finalValue` is `irNumber(0)` sentinel — ambiguous
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** `finalValue` now typed `IRValue | null`; `null` for empty programs.

### [OI-034] `asNumber` in `eval-ir.ts` called on raw JS values returned by `evalValue`
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** Added `numArg()` helper inside `evalIR` that resolves IRRef chains through the bindings map then calls `asNumber` on the IRValue, never on raw JS numbers. All numeric arg positions in `evalOp` (box, cylinder, sphere, translate, rotateX/Y/Z, fillet, chamfer, extrude, revolve) converted to use `numArg()`.

### [OI-036] ReDoS via caller-controlled parameter names in `/api/cq-exec`
- **Severity:** High
- **Phase:** 6
- **Owner:** `occt-engineer`
- **Status:** RESOLVED (2026-06-30)
- **Detected:** 2026-06-30
- **Description:** `POST /api/cq-exec` used `new RegExp(name, ...)` where `name` came directly from the HTTP request body without validation or escaping. An attacker could send a param name like `(a+)+` to trigger catastrophic regex backtracking (ReDoS), hanging the Node.js event loop.
- **Resolution:** Added `PARAM_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/` validation in `src/index.ts` at the `/api/cq-exec` route. Param names that fail validation now return HTTP 400 immediately. Fixed inline in T-6-001 review phase.
- **Ref:** T-6-001 reviewer finding H1

### [OI-037] `GenerateResult` is mutable — in-place mutation fragile if provider returns frozen object
- **Severity:** Low
- **Phase:** 6
- **Owner:** `dsl-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** `GenerateResult` has no `readonly` fields. `src/index.ts` mutates `result.stepData` and `result.warning` on the object returned by `provider.generate()`. If any provider returns a frozen or sealed object, this silently throws at runtime. No current provider does this, but it is a latent fragility.
- **Impact:** Potential runtime `TypeError: Cannot assign to read only property` if a provider defensively freezes its output.
- **Resolution:** Add `readonly` to all fields of `GenerateResult` in `provider.ts` and use spread (`{ ...result, stepData: ... }`) at write sites in `index.ts`.
- **Ref:** T-6-001 reviewer finding H2

### [OI-035] No resource limits on compileAndRender calls driven by AI-generated DSL
- **Severity:** Medium
- **Phase:** 5
- **Owner:** `occt-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** `result.code` from AI providers is passed directly into `compileAndRender()` with no size cap, timeout wrapper, or concurrency limit. Malformed or adversarially crafted DSL (e.g. thousands of `union()` calls) could exhaust memory or run for minutes in the OCCT WASM kernel, blocking the Node.js process.
- **Impact:** Potential DoS on the backend via a single large/complex DSL response from an AI provider. OCCT WASM crashes also take down the backend process.
- **Resolution options:** (1) Add a character-length cap on `result.code` before calling `compileAndRender` (e.g. 32 kB). (2) Wrap in a `Promise.race` timeout (e.g. 30s). (3) Add a compile semaphore of width 1-2 to prevent concurrent OCCT invocations.
- **Ref:** Phase 5 review finding N4

### [OI-033] WASM cold-start 3138ms vs <3000ms target (5% over on this hardware)
- **Severity:** Low
- **Phase:** 4
- **Owner:** `occt-engineer`
- **Status:** OPEN
- **Detected:** 2026-06-30
- **Description:** Phase 4 benchmark measured WASM cold-start at 3138ms on this dev machine (Windows 11, Node v24.13.1). Target is <3000ms. The overage (138ms) is hardware-dependent — dominated by vm.Script compilation of the 30MB opencascade.full.js and Emscripten WASM instantiation.
- **Impact:** Server cold-start slightly exceeds target on this hardware. Singleton caching means this only occurs on first use per process restart.
- **Resolution options:** (1) Accept as environment-dependent — re-measure on target prod hardware. (2) Investigate streaming WASM instantiation to reduce compile time. (3) Adjust target to 4000ms if prod hardware measurement confirms.
- **Ref:** T-4-013 benchmark FAIL
