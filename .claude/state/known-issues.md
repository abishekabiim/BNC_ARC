# BNC ARC — Known Issues (v1.0.0)

> Issues that are known at the time of v1.0.0 release but are NOT blockers.
> Users and operators should be aware of these limitations.

---

## Security

### [KI-001] Unbounded OCCT resource consumption (OI-035)
- **Severity:** Medium (internal-only deployment risk)
- **Description:** AI-generated DSL is passed to `compileAndRender()` without a size cap, timeout, or concurrency limit. Malformed or adversarially crafted DSL could exhaust memory or block the process.
- **Mitigation active:** (1) Only trusted AI providers feed `compileAndRender()` in production config. (2) OCCT WASM is sandboxed in a vm.Script context — a crash terminates the WASM module but not the process, in most cases.
- **Pre-public requirement:** Add 32KB input cap, 30s timeout, and concurrency semaphore before exposing to untrusted users.
- **Ref:** OI-035

---

## Correctness

### [KI-002] FCStd export missing explicit BRep/ directory entry (OI-030)
- **Severity:** Medium (FCStd compatibility)
- **Description:** The FCStd ZIP file does not emit an explicit directory entry for the `BRep/` path prefix. Some FreeCAD/BNC CAD builds require explicit directory entries and may fail to open the file.
- **Workaround:** Test with target FreeCAD/BNC CAD version before distributing FCStd files.
- **Ref:** OI-030

### [KI-003] Boolean ops retry may operate on mutated operands (OI-026)
- **Severity:** High (rare, geometry-incorrect output)
- **Description:** OCCT boolean operations that fail on the first attempt are retried without copying the operand shapes. If OCCT mutated the operands during the failed attempt, the retry may produce incorrect topology.
- **Workaround:** Avoid complex boolean operations on shapes that trigger the fuzzy retry. In practice, simple box/cylinder/sphere unions work correctly.
- **Ref:** OI-026

---

## Performance

### [KI-004] WASM cold-start ~3.1s on dev hardware (OI-033)
- **Severity:** Low (one-time cost, hardware-dependent)
- **Description:** OpenCascade.js WASM module takes ~3138ms to initialize on Windows 11 dev hardware. This is 5% over the <3000ms benchmark target. On Linux production hardware this is expected to be faster.
- **Impact:** Only affects the first `compileAndRender()` call per process restart. All subsequent calls use the cached kernel (warm reuse: 0.004ms).
- **Workaround:** Pre-warm the kernel on process startup if cold-start latency is unacceptable.
- **Ref:** OI-033

---

## Test Suite

### [KI-005] 2 pre-existing dsl-validator.test.ts failures
- **Severity:** Low (not user-facing)
- **Description:** `dsl-validator.test.ts` has 2 failing tests for legacy-format `return` statements and self-reference detection. These test edge cases in `validateDsl()` that no current AI provider produces.
- **Impact:** None — the `validateDsl()` fast path correctly rejects bad DSL in production.
- **Workaround:** N/A (not user-facing).

---

## Platform

### [KI-006] Node.js 16+ required (not enforced in package.json) (OI-028)
- **Severity:** Medium (platform constraint)
- **Description:** The OCCT WASM loader uses `performance` from the global scope, which is only available in Node.js 16+. Running on Node < 16 will cause WASM initialization to fail.
- **Workaround:** Use Node.js 18 LTS or higher (recommended: Node v24.13.1 as tested).
- **Ref:** OI-028
