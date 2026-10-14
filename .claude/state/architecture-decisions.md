# BNC ARC — Architecture Decisions

> Recorded by master-orchestrator as decisions are made during implementation.
> These are binding decisions. Changing them requires a new planner consultation.

---

## [AD-001] DSL subsystem owns expression evaluation (not CFL)

- **Decision:** `extractIdentifiers` and `evaluateExpression` live in `src/dsl/expressions.ts`. CFL imports from DSL, never the reverse.
- **Made:** Phase 3, T-3-005
- **Rationale:** CFL depends on DSL for template rendering; a CFL→DSL dependency is correct. DSL→CFL would be a circular dependency.
- **Impact:** CFL template-loader, validators/relationships, cfl/index all import from DSL layer.
- **Ref:** OI-005 (resolved)

---

## [AD-002] IRProgram.finalValue is nullable (IRValue | null)

- **Decision:** `IRProgram.finalValue` is typed as `IRValue | null`. Empty programs produce `null`, not `irNumber(0)`.
- **Made:** Phase 3, T-3-008 reviewer fix N3
- **Rationale:** `irNumber(0)` as a sentinel was ambiguous — Phase 4 could not distinguish an empty program from a zero-valued final expression.
- **Impact:** Phase 4 eval-ir.ts checks for `finalValue !== null` before evaluating.
- **Ref:** OI-022 (resolved)

---

## [AD-003] IRProgram.sketchCalls preserves ExprStmt nodes

- **Decision:** IR lowering collects `sketch_method` ExpressionStatement nodes into `IRProgram.sketchCalls: readonly IROpNode[]` in addition to the bindings map.
- **Made:** Phase 4, T-4-011 blocking fix BLOCKING-2
- **Rationale:** ExprStmt nodes are not assigned to variables and thus absent from `bindings`. Without `sketchCalls`, all sketch geometry operations were silently lost, causing every extrude/revolve to operate on an empty sketch.
- **Impact:** `eval-ir.ts` reads from `program.sketchCalls` to build the sketch before running extrude/revolve.

---

## [AD-004] sketch-builder reads method name from srcName

- **Decision:** `sketch-builder.ts` reads the sketch method operation name from `node.srcName`, not `node.args[1]`.
- **Made:** Phase 4, T-4-011 blocking fix BLOCKING-1
- **Rationale:** `srcName` carries the DSL function call name (e.g. `"lineTo"`). Reading `args[1]` was reading the second argument value, which is a coordinate, not the method name. This caused every sketch operation to throw "Unknown sketch method: <number>".
- **Impact:** All sketch operations (lineTo, arcTo, close, etc.) now dispatch correctly.

---

## [AD-005] numArg() helper for IRRef resolution in eval-ir.ts

- **Decision:** `eval-ir.ts` defines a private `numArg(v: IRValue, ctx: string): number` helper that (a) resolves IRRef chains through the bindings map, then (b) calls `asNumber()` on the resolved IRValue.
- **Made:** Phase 4, T-4-012 QA bug fix (OI-034)
- **Rationale:** `evalValue()` returns raw JS numbers for immediate arithmetic results, but `asNumber()` expects an `IRValue` wrapper. Calling `asNumber()` directly on a raw JS number returned `NaN` or threw, breaking all parametric substitution.
- **Impact:** All numeric arguments in `evalOp` (box, cylinder, sphere, translate, rotateX/Y/Z, fillet, chamfer, extrude, revolve) use `numArg()`.
- **Ref:** OI-034 (resolved)

---

## [AD-006] !result.stepData guard prevents double-compilation

- **Decision:** In `src/index.ts`, the DSL compile block is gated as `else if (result.codeLanguage === "dsl" && result.code && !result.stepData)`. The `!result.stepData` condition prevents re-running `compileAndRender()` when the LocalProvider generator fast-path has already attached `stepData`.
- **Made:** Phase 5, T-5-003
- **Rationale:** LocalProvider generator fast-path (e.g. gear/bearing/pulley) already returns `stepData` directly from the OCCT kernel. Without this guard, the route would attempt to compile the DSL again, performing redundant OCCT work and potentially producing a different output.
- **Impact:** Generator fast-path is efficient; DSL compilation only runs for AI-generated code.

---

## [AD-007] PARAM_NAME_RE guard in /api/cq-exec (ReDoS prevention)

- **Decision:** `/api/cq-exec` validates all incoming parameter names with `PARAM_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/` before using the name in any regex construction. Names failing validation return HTTP 400 immediately.
- **Made:** Phase 6, T-6-001 reviewer finding H1 (OI-036)
- **Rationale:** The route previously used `new RegExp(name, ...)` where `name` came from the HTTP request body unvalidated. A ReDoS attack using catastrophic backtracking patterns (e.g. `(a+)+`) could hang the Node.js event loop.
- **Impact:** Eliminates the ReDoS vector. All param names must match `[A-Za-z_][A-Za-z0-9_]*`.
- **Ref:** OI-036 (resolved)

---

## [AD-008] FCStd exporter targets ProgramVersion="1.1.1"

- **Decision:** `src/kernel/exporters/fcstd.ts` emits `ProgramVersion="1.1.1"` and `SchemaVersion="4"` in the FCStd XML.
- **Made:** Phase 4, T-4-011 reviewer finding HIGH-3
- **Rationale:** BNC CAD is version 1.1.1. Using ProgramVersion="0.21.0" (the FreeCAD community version) would cause import warnings or failures in BNC CAD. The internal version string is correct.
- **Ref:** OI-032 (resolved)

---

## [AD-009] WASM kernel loaded via vm.Script in a sandboxed context

- **Decision:** `occt-loader.cjs` uses Node.js `vm.Script` to load and instantiate the OpenCascade.js WASM module in an isolated sandbox with controlled global scope.
- **Made:** Phase 4, T-4-002
- **Rationale:** Emscripten-generated WASM modules pollute the global scope with side-effects and references to browser APIs. The vm.Script sandbox provides the necessary `performance`, `TextDecoder`, `TextEncoder`, and `URL` shims while isolating WASM memory from the main Node.js heap.
- **Impact:** WASM kernel cold-start is ~3.1s on dev hardware (hardware-dependent, one-time per process). Warm reuse is <0.01ms.

---

## [AD-010] Singleton WASM kernel (load-node.ts)

- **Decision:** `load-node.ts` exports a singleton `getKernel()` async function that initializes the OCCT WASM module once and caches it for the process lifetime.
- **Made:** Phase 4, T-4-002
- **Rationale:** WASM instantiation is expensive (~3s cold-start). Every `compileAndRender()` call must reuse the same kernel instance. Multiple simultaneous first-calls are coalesced via a single `initPromise`.
- **Impact:** First `compileAndRender()` call incurs cold-start cost. All subsequent calls amortize to ~0ms kernel overhead.
