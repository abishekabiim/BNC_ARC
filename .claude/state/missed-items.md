# BNC ARC — Missed Items

> **Nothing is removed from this file until explicitly resolved.**
> The master-orchestrator appends on every failure, skip, postponement,
> architecture violation, or incomplete implementation.
> Resolution requires either: (a) a completed fix recorded in completed-items.md,
> or (b) explicit human decision to accept/defer, recorded in the Resolution field.

---

## Format

```
## [MI-NNN] <title>
- **Status:** OPEN | RESOLVED | DEFERRED | ACCEPTED
- **Severity:** Critical | High | Medium | Low
- **Phase:** <number>
- **Category:** skipped-validation | failed-review | incomplete-implementation | architecture-violation | postponed | deferred
- **Detected:** <ISO date>
- **Detected By:** <agent>
- **Description:** <precise description of what was missed>
- **Impact:** <what breaks or degrades if not resolved>
- **Resolution:** <blank until resolved — must include date, agent, and completed-items.md reference>
```

---

## Open Items

## [MI-001] `display_order` uniqueness not validated in semantic.ts
- **Status:** OPEN
- **Severity:** Medium
- **Phase:** 2
- **Category:** skipped-validation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `validateSemantic` checks `build_index` uniqueness but not `display_order`. Two params with the same `display_order` silently produce non-deterministic UI ordering.
- **Impact:** UI parameter ordering becomes non-deterministic for components with duplicate display_order values.
- **Resolution:**

## [MI-002] `param_bindings` params not cross-checked with `template.param_refs`
- **Status:** OPEN
- **Severity:** High
- **Phase:** 2
- **Category:** skipped-validation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** No check that all params referenced in feature_node `param_bindings` appear in `template.param_refs`. A component can bind `length: '{{width_mm}}'` while `template.param_refs: []`, silently producing a broken template.
- **Impact:** Template instantiation fails at runtime for affected components.
- **Resolution:**

## [MI-003] Example params not checked for `is_required` completeness
- **Status:** OPEN
- **Severity:** Low
- **Phase:** 2
- **Category:** skipped-validation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `relationships.ts` checks that example param keys reference real params, but does not verify that all `is_required: true` params appear in each example.
- **Impact:** Examples that omit required params will fail at template instantiation time.
- **Resolution:**

## [MI-004] `industry.priority` duplicate value within a component not checked
- **Status:** OPEN
- **Severity:** Low
- **Phase:** 2
- **Category:** skipped-validation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** Two industries on the same component can both have `priority: 1`. No semantic or schema check prevents this.
- **Impact:** Queries that assume a single primary industry produce undefined results.
- **Resolution:**

## [MI-005] O(n×M) `feature_nodes.find()` in semantic.ts build-index check
- **Status:** OPEN
- **Severity:** High
- **Phase:** 2
- **Category:** incomplete-implementation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `validateSemantic` uses `c.feature_nodes.find(x => x.node_id === depId)` inside a nested loop for the build-index check. For N nodes with M dependencies, this is O(N×M).
- **Impact:** Performance degrades quadratically for components with many feature nodes and dependency edges.
- **Resolution:**

## [MI-006] Two-pass `conflicts_with` loop in `dependency.ts`
- **Status:** OPEN
- **Severity:** Low
- **Phase:** 2
- **Category:** incomplete-implementation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `validateDependency` iterates over `conflicts_with` twice — once for empties/duplicates, once for slug format. Both passes are O(n) and can be merged.
- **Impact:** Minor redundant work; no correctness issue.
- **Resolution:**

## [MI-007] `extractIdentifiers` lives in `template-loader.ts` (wrong subsystem)
- **Status:** OPEN
- **Severity:** High
- **Phase:** 2
- **Category:** architecture-violation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `extractIdentifiers` is a pure string utility that belongs in the DSL layer (`src/dsl/expressions.ts`). Its current location in `src/cfl/template-loader.ts` creates a cross-layer dependency when `relationships.ts` imports it.
- **Impact:** Architectural boundary violation. DSL utility code in CFL layer. Will be resolved in Phase 3.
- **Resolution:**

## [MI-008] `SLUG_RE` duplicated in `dependency.ts` and `relationships.ts`
- **Status:** OPEN
- **Severity:** High
- **Phase:** 2
- **Category:** architecture-violation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** Identical `SLUG_RE` regex defined independently in two validator files. Two copies will silently diverge on change.
- **Impact:** Inconsistent slug validation if one copy is updated without the other.
- **Resolution:**

## [MI-009] Schema sub-validators re-exported through `schema/index.ts`
- **Status:** OPEN
- **Severity:** Medium
- **Phase:** 2
- **Category:** architecture-violation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `validateParamSchema`, `validateFeatureNodeSchema`, etc. are re-exported from `schema/index.ts`, making them reachable through `cfl/index.ts`. These are internal implementation details.
- **Impact:** External callers can take dependencies on internal helper signatures.
- **Resolution:**

## [MI-010] `Date.now()` used for sub-millisecond stage timing
- **Status:** OPEN
- **Severity:** Medium
- **Phase:** 2
- **Category:** incomplete-implementation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `pipeline.ts` uses `Date.now()` (1ms resolution) for stage timing. Validators completing in < 1ms always record 0ms. `slowestValidationStage` metric is unreliable.
- **Impact:** Performance diagnostics are inaccurate. `benchmark-agent` should use `performance.now()`.
- **Resolution:**

## [MI-011] `DuplicateKeyChecker` nested/escaped key edge cases untested
- **Status:** OPEN
- **Severity:** Low
- **Phase:** 2
- **Category:** skipped-validation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** No tests for: duplicate keys in nested objects (not just top-level), keys containing escaped quotes, keys appearing in array-element objects.
- **Impact:** Nested duplicate keys silently pass through the checker.
- **Resolution:**

## [MI-012] No test that schema gate stops downstream validators for the same component
- **Status:** OPEN
- **Severity:** High
- **Phase:** 2
- **Category:** skipped-validation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** No test verifies that when `schemaValidator` produces an error, semantic/version/engineering validators are NOT called for that component.
- **Impact:** If the gate logic regresses, no test catches it.
- **Resolution:**

## [MI-013] No cycle detection test in semantic tests
- **Status:** OPEN
- **Severity:** Medium
- **Phase:** 2
- **Category:** skipped-validation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `detectCycle` in `semantic.ts` has no test that creates a genuine cycle in `dependency_node_ids` and verifies it is detected.
- **Impact:** Cycle detection regression would be undetected.
- **Resolution:**

## [MI-014] Scanner filename-duplicate detection fires before JSON is parsed
- **Status:** OPEN
- **Severity:** Medium
- **Phase:** 2
- **Category:** incomplete-implementation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** Scanner reports a `Duplicate filename` error based on basename alone, before JSON is read. Two files with the same filename can have different slugs (no collision). The slug-level dedup in `loader.ts` is authoritative.
- **Impact:** False-positive errors for valid setups where two category directories each have a file with the same name but different slugs.
- **Resolution:**

## [MI-015] `process.memoryUsage()` not guarded for non-Node environments
- **Status:** OPEN
- **Severity:** Low
- **Phase:** 2
- **Category:** incomplete-implementation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `diagnostics.ts` calls `process.memoryUsage().heapUsed` unconditionally. If the library is bundled for a browser/WASM context, this throws.
- **Impact:** Runtime crash if CFL library is ever used outside Node.js.
- **Resolution:**

## [MI-016] `walkDir` TOCTOU race: `existsSync` then `walkDir`
- **Status:** OPEN
- **Severity:** Low
- **Phase:** 2
- **Category:** incomplete-implementation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `scanner.ts` calls `fs.existsSync(componentsDir)` then `walkDir`. The directory could be deleted between these two calls.
- **Impact:** Theoretical race; negligible in practice for a seed-loading context.
- **Resolution:**

## [MI-017] `duplicateTemplates` counts content-identical templates as errors
- **Status:** OPEN
- **Severity:** Low
- **Phase:** 2
- **Category:** incomplete-implementation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** Two components can legitimately share identical DSL template content. The current `contentHash` check flags this as a warning even when intentional.
- **Impact:** Misleading `⚠ Duplicate templates: N` in diagnostic output.
- **Resolution:**

## [MI-018] `ws()` and `primitive()` in parser use regex per character
- **Status:** OPEN
- **Severity:** Low
- **Phase:** 2
- **Category:** incomplete-implementation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `DuplicateKeyChecker.ws()` and `primitive()` call `/\s/.test()` in tight loops. Should use charcode comparison for consistent performance.
- **Impact:** Minor performance degradation on large component files.
- **Resolution:**

## [MI-019] `string()` in parser uses character accumulation (`result += ch`)
- **Status:** OPEN
- **Severity:** Low
- **Phase:** 2
- **Category:** incomplete-implementation
- **Detected:** 2026-06-26
- **Detected By:** `reviewer`
- **Description:** `DuplicateKeyChecker.string()` builds strings character by character using `result += ch`. For long string keys this is O(n²). Should use `src.slice(start, this.pos - 1)` with a start index.
- **Impact:** O(n²) performance for components with very long string values; minimal in practice.
- **Resolution:**

---

## Resolved Items

## [MI-007] extractIdentifiers lives in template-loader.ts (wrong subsystem)
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** Moved to `src/dsl/expressions.ts` in Phase 3 T-3-005. CFL layer updated to import from DSL. Ref: OI-005.

## [MI-004-resolved] IRBoolNode no factory (Phase 3 reviewer N1)
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** irBool() factory added to ir.ts. Exported from index.ts. Ref: OI-020.

## [MI-005-resolved] Param.number() unassigned name (Phase 3 reviewer N2)
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** lower.ts now emits LowerError when Param.number used as ExprStmt. Ref: OI-021.

## [MI-006-resolved] finalValue ambiguous for empty programs (Phase 3 reviewer N3)
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** finalValue typed as IRValue|null; null for empty programs. Ref: OI-022.

## [MI-008-resolved] asNumber called on raw JS numbers (Phase 4 QA bug)
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** numArg() helper added to eval-ir.ts. All numeric arg positions converted. Ref: OI-034.

## [MI-009-resolved] FCStd JSDoc stale ProgramVersion (Phase 4)
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** fcstd.ts JSDoc updated to ProgramVersion="1.1.1". Ref: OI-032.

## [MI-010-resolved] ReDoS in /api/cq-exec (Phase 6 reviewer H1)
- **Status:** RESOLVED (2026-06-30)
- **Resolution:** PARAM_NAME_RE guard added to /api/cq-exec route in index.ts. Ref: OI-036.
