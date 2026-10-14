# BNC ARC — Completed Items

> **APPEND ONLY. Never modify or delete past entries.**
> The master-orchestrator appends one entry per completed task.
> This file is the authoritative record for dependency checking.
> Format: `## [PNNN-TTT]` where N = phase, T = task sequence number.

---

## Format

```
## [P<phase>-T<seq>] <task name>
- **Phase:** <number> — <name>
- **Owner:** <agent>
- **Completed:** <ISO date>
- **Files Changed:**
  - `path/to/file.ts` — [created|modified|deleted]
- **Verification:**
  - [x] Acceptance criterion 1
  - [x] Acceptance criterion 2
- **Tests:** N passing / M failing
- **Review:** APPROVED | APPROVED WITH NOTES
- **Notes:** <optional>
```

---

## Phase 1 — Database Schema & Migrations

## [P1-T001] PostgreSQL schema design
- **Phase:** 1 — Database Schema & Migrations
- **Owner:** `cfl-engineer`
- **Completed:** 2026-06-26 (reconstructed from git history)
- **Files Changed:**
  - `reverse-cad/backend/src/db/schema.ts` — created
  - `reverse-cad/backend/src/db/types.ts` — created
- **Verification:**
  - [x] Schema covers all CFL entity types
  - [x] TypeScript types match SQL schema
- **Tests:** N/A (schema definition)
- **Review:** APPROVED
- **Notes:** Covers component definitions, params, constraints, feature nodes, materials, processes, industries, templates, examples.

## [P1-T002] SQL migrations 001–005
- **Phase:** 1 — Database Schema & Migrations
- **Owner:** `cfl-engineer`
- **Completed:** 2026-06-26 (reconstructed from git history)
- **Files Changed:**
  - `reverse-cad/backend/seed/migrations/001_*.sql` — created
  - `reverse-cad/backend/seed/migrations/002_*.sql` — created
  - `reverse-cad/backend/seed/migrations/003_*.sql` — created
  - `reverse-cad/backend/seed/migrations/004_*.sql` — created
  - `reverse-cad/backend/seed/migrations/005_*.sql` — created
- **Verification:**
  - [x] Migrations are ordered and idempotent
  - [x] Indexes created
  - [x] Seed structure defined
- **Tests:** N/A (SQL migrations)
- **Review:** APPROVED
- **Notes:** Phase 1 architecture is frozen.

---

## Phase 2 — Component Definition Loader

## [P2-T001] Core types and errors
- **Phase:** 2 — Component Definition Loader
- **Owner:** `cfl-engineer`
- **Completed:** 2026-06-26 (reconstructed)
- **Files Changed:**
  - `src/cfl/types.ts` — created
  - `src/cfl/errors.ts` — created
- **Verification:**
  - [x] `SeedComponent`, `ComponentDefinition`, all domain types defined
  - [x] `ValidationError`, `CflLoaderError` defined
- **Review:** APPROVED

## [P2-T002] Scanner and parser
- **Phase:** 2 — Component Definition Loader
- **Owner:** `cfl-engineer`
- **Completed:** 2026-06-26 (reconstructed)
- **Files Changed:**
  - `src/cfl/scanner.ts` — created
  - `src/cfl/parser.ts` — created
- **Verification:**
  - [x] `walkDir` recurses and sorts deterministically
  - [x] `DuplicateKeyChecker` detects duplicate JSON keys
  - [x] `scanComponentFiles` returns `ScanResult`
  - [x] `parseJsonFile` returns `ParseResult`
- **Review:** APPROVED

## [P2-T003] Template loader
- **Phase:** 2 — Component Definition Loader
- **Owner:** `cfl-engineer`
- **Completed:** 2026-06-26 (reconstructed)
- **Files Changed:**
  - `src/cfl/template-loader.ts` — created
- **Verification:**
  - [x] `loadTemplate` reads `.dsl` file and computes SHA-256 hash
  - [x] `extractPlaceholders` returns `{{...}}` tokens
  - [x] `extractIdentifiers` returns param names from expressions
- **Review:** APPROVED
- **Notes:** `extractIdentifiers` boundary violation flagged (OI-007); will move to `src/dsl/expressions.ts` in Phase 3.

## [P2-T004] Validator pipeline (schema, semantic, version, constraint-syntax, dependency, relationships, engineering)
- **Phase:** 2 — Component Definition Loader
- **Owner:** `cfl-engineer`
- **Completed:** 2026-06-26 (reconstructed)
- **Files Changed:**
  - `src/cfl/validators/schema.ts` — created (thin shim)
  - `src/cfl/validators/schema/` — created (9 sub-files)
  - `src/cfl/validators/semantic.ts` — created
  - `src/cfl/validators/version.ts` — created
  - `src/cfl/validators/constraint-syntax.ts` — created
  - `src/cfl/validators/dependency.ts` — created
  - `src/cfl/validators/relationships.ts` — created
  - `src/cfl/validators/engineering.ts` — created
  - `src/cfl/validators/pipeline.ts` — created
- **Verification:**
  - [x] `ComponentValidator` interface with `isGate` support
  - [x] `DEFAULT_VALIDATORS` frozen array with 7 validators
  - [x] Schema validator is the only gate (`isGate: true`)
  - [x] `runValidatorPipeline` stops on gate error
- **Review:** APPROVED

## [P2-T005] Loader and registry
- **Phase:** 2 — Component Definition Loader
- **Owner:** `cfl-engineer`
- **Completed:** 2026-06-26 (reconstructed)
- **Files Changed:**
  - `src/cfl/loader.ts` — created
  - `src/cfl/registry.ts` — created
- **Verification:**
  - [x] `loadComponents` full pipeline: scan → parse → validate → template → registry
  - [x] `buildRegistry` returns frozen arrays and frozen `ComponentDefinition` wrappers
  - [x] EMPTY sentinel for cache misses
- **Review:** APPROVED

## [P2-T006] Diagnostics
- **Phase:** 2 — Component Definition Loader
- **Owner:** `cfl-engineer`
- **Completed:** 2026-06-26 (reconstructed)
- **Files Changed:**
  - `src/cfl/diagnostics.ts` — created
- **Verification:**
  - [x] `DiagnosticsCollector` with 9 extended metrics
  - [x] `LoaderDiagnostics` interface
  - [x] `formatDiagnostics` human-readable report
- **Review:** APPROVED

## [P2-T007] Public index and test suite (268 tests)
- **Phase:** 2 — Component Definition Loader
- **Owner:** `cfl-engineer` + `qa`
- **Completed:** 2026-06-26 (reconstructed)
- **Files Changed:**
  - `src/cfl/index.ts` — created
  - `src/cfl/__tests__/` — 14 test files created
- **Verification:**
  - [x] 268 tests passing / 0 failing
  - [x] 14 test files covering all modules
- **Review:** APPROVED

## [P2-T008] P0 Critical Fixes (5 fixes)
- **Phase:** 2 — Component Definition Loader
- **Owner:** `cfl-engineer`
- **Completed:** 2026-06-26
- **Files Changed:**
  - `src/cfl/errors.ts` — modified (added `code?: string`)
  - `src/cfl/loader.ts` — modified (simplified `schemaHalted`)
  - `src/cfl/registry.ts` — modified (freeze `ComponentDefinition` wrapper)
  - `src/cfl/scanner.ts` — modified (propagate readdir errors)
  - `src/cfl/validators/semantic.ts` — modified (template.version check, `DUPLICATE_PARAM`/`DUPLICATE_NODE_ID` codes)
  - `src/cfl/diagnostics.ts` — modified (filter on `code` not message strings)
  - `src/cfl/__tests__/diagnostics.test.ts` — modified (test fixtures updated for codes)
- **Verification:**
  - [x] 268 tests passing / 0 failing after fixes
  - [x] `schemaHalted` is a single `allErrors.some()` call
  - [x] `Object.freeze(def)` in `buildRegistry`
  - [x] `template.version !== component.version` error emitted
  - [x] Scanner emits error on `readdir` failure
  - [x] `duplicateParams`/`duplicateFeatureNodes` filter on `e.code`
- **Review:** APPROVED
- **Notes:** 19 non-blocking review items remain tracked in open-issues.md.

---

## Phase 3 — DSL Compiler & Template Engine

## [P3-T001] DSL Compiler architecture plan
- **Phase:** 3 — DSL Compiler & Template Engine
- **Owner:** `planner` (absorbed by master-orchestrator with full codebase context)
- **Completed:** 2026-06-30
- **Files Changed:** none (plan output)
- **Verification:**
  - [x] Module breakdown: expressions → tokenizer → ast → parser → ir → lower → template-engine → validators/constraint → index
  - [x] Dependency direction confirmed: CFL imports DSL, never DSL imports CFL
  - [x] OI-005 resolution path confirmed: move extractIdentifiers to src/dsl/expressions.ts
  - [x] IR contract for Phase 4 defined: IRProgram with bindings, params, finalValue
- **Review:** APPROVED

## [P3-T002] DSL tokenizer
- **Phase:** 3 — DSL Compiler & Template Engine
- **Owner:** `dsl-engineer`
- **Completed:** 2026-06-30
- **Files Changed:**
  - `src/dsl/tokenizer.ts` — created
- **Verification:**
  - [x] 17 token kinds: IDENT, NUMBER, STRING, EQUALS, DOT, LPAREN, RPAREN, LBRACKET, RBRACKET, LBRACE, RBRACE, COMMA, COLON, SEMICOLON, COMMENT, NEWLINE, EOF
  - [x] Each Token has `{ kind, value, offset, line, col }`
  - [x] Recoverable error strategy — continues after unknown char
  - [x] Handles string literals, numeric literals with scientific notation, identifiers, comments
  - [x] Returns `TokenizeResult` discriminated union `{ ok: true; tokens } | { ok: false; errors; tokens }`
- **Tests:** 14/14 passing (tokenizer.test.ts)
- **Review:** WAITING_REVIEW

## [P3-T003] DSL parser + AST
- **Phase:** 3 — DSL Compiler & Template Engine
- **Owner:** `dsl-engineer`
- **Completed:** 2026-06-30
- **Files Changed:**
  - `src/dsl/ast.ts` — created
  - `src/dsl/parser.ts` — created
- **Verification:**
  - [x] AST node types: NumberLit, StringLit, Identifier, CallExpr, MemberExpr, ArrayLit, ObjectLit (Expr union)
  - [x] Statement types: AssignStmt (kind=`assign`), ExprStmt (kind=`expr`) (Stmt union)
  - [x] All nodes carry `loc: SourceLocation`
  - [x] Recursive descent parser handles: assignments, function calls, method chains, arrays, objects, nested calls
  - [x] `walkExpr` and `collectRefs` helper utilities
  - [x] Returns `ParseResult = { ok, program, errors }`
- **Tests:** 11/11 passing (parser.test.ts)
- **Review:** WAITING_REVIEW

## [P3-T004] IR type definitions + lowering pass
- **Phase:** 3 — DSL Compiler & Template Engine
- **Owner:** `dsl-engineer`
- **Completed:** 2026-06-30
- **Files Changed:**
  - `src/dsl/ir.ts` — created
  - `src/dsl/lower.ts` — created
- **Verification:**
  - [x] IRValue union covers IRNumberNode | IRStringNode | IRBoolNode | IRRefNode | IRArrayNode | IRObjectNode | IROpNode
  - [x] 29 IROpKind values covering all BNC ARC DSL operations + `unknown`
  - [x] `OP_KIND_MAP` maps DSL function name strings to IROpKind
  - [x] `IRProgram = { bindings, params, finalValue }` — Phase 4 contract
  - [x] `Param.number()` hoisted into `IRProgram.params` with name back-filled from binding
  - [x] Factory functions: irNumber, irString, irRef, irArray, irObject, irOp
  - [x] Returns `LowerResult = { ok, program, errors }`
- **Tests:** 12/12 passing (lower.test.ts)
- **Review:** WAITING_REVIEW

## [P3-T005] expressions.ts — extractIdentifiers moved from CFL boundary (OI-005)
- **Phase:** 3 — DSL Compiler & Template Engine
- **Owner:** `dsl-engineer`
- **Completed:** 2026-06-30
- **Files Changed:**
  - `src/dsl/expressions.ts` — created (canonical new home)
  - `src/cfl/template-loader.ts` — modified (removed local extractIdentifiers + IDENT_RE, added import from DSL layer)
  - `src/cfl/validators/relationships.ts` — modified (import path updated from `../template-loader` to `../../dsl/expressions`)
  - `src/cfl/index.ts` — modified (re-export extractIdentifiers from `../dsl/expressions` not `./template-loader`)
  - `src/cfl/__tests__/template-loader.test.ts` — modified (import updated)
- **Verification:**
  - [x] OI-005 fully resolved — no upward CFL→DSL imports remain
  - [x] `evaluateExpression` recursive descent parser: +, -, *, /, %, **, unary minus, comparison operators, Math functions, string pass-through
  - [x] Division-by-zero returns error, never throws
  - [x] All 268 pre-existing CFL tests still pass (zero regressions)
- **Tests:** 31/31 passing (expressions.test.ts)
- **Review:** WAITING_REVIEW

## [P3-T006] DSL constraint syntax validator
- **Phase:** 3 — DSL Compiler & Template Engine
- **Owner:** `dsl-engineer`
- **Completed:** 2026-06-30
- **Files Changed:**
  - `src/dsl/validators/constraint.ts` — created
- **Verification:**
  - [x] `validateConstraintExpression(expression, paramNames: ReadonlySet<string>, field?)` — requires comparison operator
  - [x] `validateConstraintExpressions(expressions: { expression, field? }[], paramNames)` — batch validation
  - [x] `evaluateConstraint(expression, params): boolean` — throws on invalid
  - [x] `findViolatedConstraints(expressions, params): string[]` — fail-safe (treats invalid as violated)
  - [x] CFL-independent interface (no import of CFL types)
- **Tests:** 24/24 passing (validators/constraint.test.ts)
- **Review:** WAITING_REVIEW

## [P3-T007] DSL template engine + public index barrel
- **Phase:** 3 — DSL Compiler & Template Engine
- **Owner:** `dsl-engineer`
- **Completed:** 2026-06-30
- **Files Changed:**
  - `src/dsl/template-engine.ts` — created
  - `src/dsl/index.ts` — created
- **Verification:**
  - [x] `renderTemplate(template, params): RenderResult` — full `{{expression}}` substitution
  - [x] Number formatting: strips trailing zeros, 7-significant-digit precision
  - [x] String/boolean params passed through unchanged
  - [x] On error: leaves placeholder unsubstituted in output, records in `errors[]`
  - [x] `extractPlaceholders(template): string[]` — returns `{{...}}` bodies
  - [x] `validatePlaceholders(template, paramNames: ReadonlySet<string>): PlaceholderValidationError[]`
  - [x] `compileDsl(source): CompileResult` — tokenize → parse → lower in one call
  - [x] Public barrel re-exports all Phase 3 APIs
- **Tests:** 22/22 passing (template-engine.test.ts)
- **Review:** WAITING_REVIEW

## [P3-T009] Phase 3 QA — test suite
- **Phase:** 3 — DSL Compiler & Template Engine
- **Owner:** `qa`
- **Completed:** 2026-06-30
- **Files Changed:**
  - `src/dsl/__tests__/expressions.test.ts` — created (31 tests)
  - `src/dsl/__tests__/tokenizer.test.ts` — created (14 tests)
  - `src/dsl/__tests__/parser.test.ts` — created (11 tests)
  - `src/dsl/__tests__/lower.test.ts` — created (12 tests)
  - `src/dsl/__tests__/template-engine.test.ts` — created (22 tests)
  - `src/dsl/__tests__/validators/constraint.test.ts` — created (24 tests)
- **Verification:**
  - [x] 114 new Phase 3 tests written and passing
  - [x] Zero new failures introduced (pre-existing 9 failures unchanged)
  - [x] All 268 Phase 2 CFL tests still pass (zero regressions)
  - [x] Total suite: 928 tests / 919 passing / 9 failing (all pre-existing)
  - [x] TypeScript: zero new errors introduced (10 pre-existing errors in anthropic.ts unchanged)
- **Tests:** 919/928 passing (9 pre-existing failures confirmed before Phase 3)
- **Review:** APPROVED (QA self-verified)
