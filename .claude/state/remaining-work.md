# BNC ARC — Remaining Work (Post-Release Backlog)

> Work that remains after v1.0.0 is released.
> Organized by priority: do-before-public, medium-term, long-term.

---

## Must-Do Before Public Exposure

### 1. OI-035 — OCCT resource limits
- Add 32KB DSL input cap before `compileAndRender()` in all 4 route branches
- Add 30s `Promise.race` timeout around `compileAndRender()`
- Add compile semaphore (width 1–2) to prevent concurrent OCCT invocations
- **File:** `src/index.ts`
- **Effort:** Small (1–2 hours)

### 2. OI-030 — FCStd ZIP directory entries
- Emit explicit STORE-mode directory entry for `BRep/` before the BRep file entry
- **File:** `src/kernel/exporters/zip-store.ts`
- **Effort:** Small (30 minutes)
- **Dependency:** Confirm whether target BNC CAD/FreeCAD version requires this

---

## Medium-Term (before next feature phase)

### 3. OI-026 — Boolean ops retry safety
- Add `BRepBuilderAPI_Copy` before retry in `union()`, `subtract()`, `intersect()`
- **File:** `src/kernel/occt-node-ops.ts`
- **Effort:** Small

### 4. OI-001 — param_bindings cross-check
- Validate that all params used in `feature_nodes.param_bindings` appear in `template.param_refs`
- **File:** `src/cfl/validators/relationships.ts`
- **Effort:** Medium

### 5. OI-002 — O(n×M) semantic validator
- Replace `find()` with `Map` in `validateSemantic`
- **File:** `src/cfl/validators/semantic.ts`
- **Effort:** Small

### 6. OI-023 — PLACEHOLDER_RE deduplication
- Import `extractPlaceholders` from `dsl/template-engine` in `cfl/template-loader.ts`
- **Effort:** Small

### 7. OI-028 — Node version constraint
- Add `engines: { node: ">=16" }` to `package.json`
- Replace vm.Script performance fallback with `require('perf_hooks').performance`
- **Effort:** Small

### 8. OI-033 — WASM cold-start re-measurement
- Re-run WASM cold-start benchmark on Linux production server
- Close if under 3000ms; otherwise investigate streaming instantiation
- **Effort:** Small (measurement only)

---

## Long-Term (backlog)

- OI-003: SLUG_RE deduplication
- OI-004: Schema gate test
- OI-006: Public index API surface
- OI-007: display_order uniqueness validation
- OI-008: industry.priority duplicate validation
- OI-009: performance.now() in pipeline.ts
- OI-010: Cycle detection test
- OI-011: Scanner filename false-positive
- OI-012: DuplicateKeyChecker edge cases
- OI-013: process.memoryUsage() guard
- OI-014: walkDir TOCTOU
- OI-015: duplicateTemplates count
- OI-016: ws()/primitive() regex per char
- OI-017: string() accumulation
- OI-018: is_required completeness check
- OI-019: conflicts_with two-pass loop
- OI-024: parseCmp type cast
- OI-025: DSL string escape sequences
- OI-027: load-node.ts Date.now()
- OI-029: Sketch segment error accumulation
- OI-031: Fillet/chamfer edge handle leak
- OI-037: GenerateResult mutability
- Fix 2 pre-existing dsl-validator.test.ts failures (legacy return format, self-reference detection)
