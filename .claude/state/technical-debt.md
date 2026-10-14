# BNC ARC — Technical Debt

> All deferred open issues that represent known debt.
> Organized by severity. Not a blocker for v1.0.0 release.
> Must be addressed before significant scale or public exposure.

---

## High Priority (address before production scale)

### OI-035 — No resource limits on compileAndRender (Medium severity, BLOCKING for public)
- AI-generated DSL code is passed to `compileAndRender()` without a size cap, timeout, or concurrency limit.
- **Before public:** Add at minimum: (1) 32KB DSL input cap, (2) 30s timeout via Promise.race, (3) compile semaphore of width 1–2.
- **File:** `src/index.ts`, all 4 route branches that call `compileAndRender()`

### OI-026 — Boolean ops retry with same potentially-mutated operand objects (High severity)
- `union()`, `subtract()`, `intersect()` in `occt-node-ops.ts` retry failed ops without copying operands.
- **Fix:** `BRepBuilderAPI_Copy` before retry, or document OCCT immutability guarantee.
- **File:** `src/kernel/occt-node-ops.ts`

### OI-001 — param_bindings not cross-checked with template.param_refs (High severity)
- A component can bind a param not declared in `template.param_refs`, producing broken template output.
- **Fix:** Add cross-check in `validateRelationships` or a new validator.
- **File:** `src/cfl/validators/relationships.ts`

### OI-002 — O(n×M) find() in validateSemantic (High severity)
- Quadratic complexity for large feature node graphs.
- **Fix:** Replace with pre-built `Map<string, FeatureNode>` in `validateSemantic`.
- **File:** `src/cfl/validators/semantic.ts`

---

## Medium Priority (address before next major feature)

### OI-030 — ZIP writer missing BRep/ directory entries
- FCStd files may fail to open in some FreeCAD/BNC CAD builds that require explicit directory entries.
- **Fix:** Emit empty STORE-mode directory entry before each file entry.
- **File:** `src/kernel/exporters/zip-store.ts`

### OI-023 — PLACEHOLDER_RE duplicated in template-loader.ts and template-engine.ts
- Identical regex in two files will silently diverge.
- **Fix:** Import `extractPlaceholders` from `dsl/template-engine` in `cfl/template-loader.ts`.
- **Files:** `src/cfl/template-loader.ts`

### OI-028 — Node < 16 WASM init failure (platform constraint undocumented)
- WASM fails to load on Node < 16. Node 16+ requirement not documented in package.json.
- **Fix:** Add `"engines": { "node": ">=16" }` to package.json; replace undefined performance fallback with `require('perf_hooks').performance`.
- **File:** `src/kernel/occt-loader.cjs`, `package.json`

### OI-029 — Sketch segment build errors swallowed
- Silent console.warn with no detail in the final error message.
- **Fix:** Accumulate per-segment errors and include in the "no segments" exception.
- **File:** `src/kernel/sketch-builder.ts`

### OI-024 — parseCmp casts as number before == / != (Minor type safety)
- **Fix:** Use `left === right` directly instead of casting.
- **File:** `src/dsl/expressions.ts`

### OI-009 — Date.now() for stage timing (performance.now() preferred)
- **Fix:** Replace with `performance.now()` in `pipeline.ts`.
- **File:** `src/cfl/validators/pipeline.ts`

---

## Low Priority (backlog)

### OI-033 — WASM cold-start 3138ms vs <3000ms target (hardware-dependent)
- Re-measure on Linux production server. If under 3000ms, close. If over, investigate streaming WASM instantiation or adjust target.

### OI-037 — GenerateResult mutability (latent fragility, no current bug)
- Add `readonly` to all GenerateResult fields; use spread at mutation sites in index.ts.
- **File:** `src/llm/provider.ts`, `src/index.ts`

### OI-025 — String escape sequences in DSL tokenizer not processed
- Backslash sequences in DSL strings stored as-is (two characters, not one).
- **Fix:** Unescape in parser's string literal handling.
- **File:** `src/dsl/parser.ts`

### OI-031 — Fillet/chamfer edge handle leaked if Add_2 throws
- Minor memory leak per failed fillet edge. Wrap in try/finally.
- **File:** `src/kernel/occt-node-ops.ts`

### OI-027 — Date.now() for WASM load timing (cosmetic)
- Replace with `performance.now()` from `node:perf_hooks`.
- **File:** `src/kernel/load-node.ts`

### OI-003 — SLUG_RE duplicated in two validator files
- **Fix:** Extract to shared constants file and import.
- **Files:** `src/cfl/validators/dependency.ts`, `src/cfl/validators/relationships.ts`

### OI-006 — Schema sub-validators exposed through public index
- **Fix:** Remove re-exports from `schema/index.ts`; make them internal.
- **File:** `src/cfl/validators/schema/index.ts`, `src/cfl/index.ts`

### OI-004 — No test for schema gate stopping downstream validators
- **Fix:** Add test in `pipeline.test.ts` or `loader.test.ts`.

### OI-010 — No cycle detection test in semantic.ts
- **Fix:** Add test in `semantic.test.ts` with a genuine dependency cycle.

### OI-011 — Scanner false-positive: duplicate filename != duplicate slug
- **Fix:** Remove basename dedup from scanner; rely on slug-level dedup in loader.ts.
- **File:** `src/cfl/scanner.ts`

### OI-007 — display_order uniqueness not validated
- **Fix:** Add uniqueness check in `validateSemantic`.

### OI-008 — industry.priority duplicate value not caught
- **Fix:** Add uniqueness check in `validateSemantic`.

### OI-012 — DuplicateKeyChecker nested key edge cases untested
### OI-013 — process.memoryUsage() not guarded for non-Node environments
### OI-014 — walkDir TOCTOU race
### OI-015 — duplicateTemplates count misleading
### OI-016 — ws()/primitive() regex per character
### OI-017 — String accumulation in DuplicateKeyChecker.string()
### OI-018 — Example params not checked for is_required completeness
### OI-019 — Two-pass conflicts_with loop redundancy
