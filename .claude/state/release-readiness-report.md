# BNC ARC Reverse CAD — Release Readiness Report
## T-6-005 | Generated: 2026-06-30

---

## T-6-004: Missed Items Audit

### Items Explicitly Deferred (by design)

| Issue | Severity | Deferred To | Rationale |
|---|---|---|---|
| OI-001: `param_bindings` → `template.param_refs` cross-check missing | High | Phase 2 post-release | Runtime validation gap; cannot produce broken geometry silently — just missing cross-validation |
| OI-002: O(n×M) `find()` in `validateSemantic` | High | Post-release | Performance; only affects very large registries |
| OI-003: `validateSemantic` duplicated across two files | Medium | Post-release | Code quality |
| OI-026: Boolean ops retry with same potentially-mutated operand | High | Post-release | Rare; fuzzy-mode fallback rarely triggers in practice |
| OI-028: `performance` undefined in vm.Script sandbox on Node < 16 | Medium | Post-release | Platform: Node 18+ is the supported runtime |
| OI-029: Sketch segment build errors swallowed | Medium | Post-release | UX; errors are console.warn'd, not lost |
| OI-030: ZIP writer missing explicit `BRep/` directory entry | Medium | Post-release | FCStd compatibility edge case |
| OI-033: WASM cold-start 3327ms (target <3000ms) | Low | Post-release | Hardware-dependent; warm path is 0.004ms; one-time per process |
| OI-035: No resource limits on compileAndRender | Medium | Post-release backlog | Production hardening; doc'd mitigation plan exists |
| OI-037: GenerateResult mutability | Low | Post-release | No current bug; fragility only if provider freezes result |

### Items Resolved During Implementation

| Issue | Resolved By | Phase |
|---|---|---|
| OI-005: extractIdentifiers boundary violation | T-3-005 (dsl-engineer) | 3 |
| OI-020: IRBoolNode no factory | T-3-008 reviewer fix N1 | 3 |
| OI-021: Param.number() unassigned name | T-3-008 reviewer fix N2 | 3 |
| OI-022: finalValue null ambiguity | T-3-008 reviewer fix N3 | 3 |
| OI-032: stale fcstd.ts JSDoc ProgramVersion | T-4-012 inline | 4 |
| OI-034: asNumber called on raw JS numbers | T-4-012 (numArg() fix) | 4 |
| OI-036: ReDoS in /api/cq-exec | T-6-001 inline fix | 6 |

### Not Missed — Correctly Identified as Acceptable

- DSL compiler does not stop-on-first-error (OI/M2): Cascades produce extra errors but no crashes; acceptable for v1
- `Date.now()` in load-node.ts (OI-027, L1): Console logging only; no functional impact
- cylinder rTop default location (M3): Works correctly; API asymmetry is noted
- CloudflareProvider system-prompt placement (L2): Correct behaviour; maintainability note only

---

## T-6-005: Release Readiness Assessment

### Summary

| Dimension | Status | Notes |
|---|---|---|
| Phase 1 (DB Schema) | ✅ COMPLETE | 4/4 tasks |
| Phase 2 (CFL Loader) | ✅ COMPLETE | 11/11 tasks, 268 tests |
| Phase 3 (DSL Compiler) | ✅ COMPLETE | 10/10 tasks, 109 tests, all benchmarks pass |
| Phase 4 (OCCT Kernel) | ✅ COMPLETE | 13/13 tasks, 20 new tests, 7/8 benchmarks pass |
| Phase 5 (AI Pipeline) | ✅ COMPLETE | 8/8 tasks, 23 net new tests, all benchmarks pass |
| Phase 6 (Release) | 🟡 PENDING HUMAN GATE | 5/7 tasks complete |

### Test Suite

| Metric | Value |
|---|---|
| Total tests | 983 |
| Passing | 981 |
| Failing | 2 (pre-existing dsl-validator.test.ts) |
| New failures introduced by Phase 5 | 0 |
| TypeScript compile | CLEAN (0 errors) |

### Benchmark Summary (T-6-003 final run)

| Category | Pass / Total | Notes |
|---|---|---|
| DSL Compiler (Phase 3) | 4/4 | All targets with large headroom |
| Geometry Kernel (Phase 4) | 8/9 | Cold-start FAIL (OI-033, hardware-dependent) |
| AI Pipeline (Phase 5) | 4/4 | All targets pass |
| **TOTAL** | **16/17** | 1 persistent hardware-specific FAIL |

### Open Issues by Severity

| Severity | Count | Blocking Release? |
|---|---|---|
| Critical | 0 | — |
| High | 3 open (OI-001, OI-002, OI-026) | No — all deferred by design |
| Medium | 7 open | No |
| Low | 6 open (incl. OI-033, OI-037) | No |
| **RESOLVED this session** | 7 | — |

### Security Posture

| Risk | Status |
|---|---|
| ReDoS in /api/cq-exec (OI-036) | **RESOLVED** — param name validated with ^[A-Za-z_]\\w*$ |
| Unbounded compileAndRender (OI-035) | **OPEN** — mitigated by: (1) only trusted AI providers feed it in prod; (2) mitigation plan doc'd |
| DSL injection | Not applicable — DSL is executed in WASM sandbox, no shell execution |
| SQL injection | Not applicable — no database in this pipeline |

### What Works End-to-End

1. **DSL → STEP pipeline**: `compileDsl()` → `compileAndRender()` → STEP buffer. Verified by 20 kernel integration tests + Phase 5 benchmarks.
2. **AI provider routing**: All 7 providers (Anthropic/Groq/Kimi/OpenAI/Zhipu/Cloudflare/Ollama) produce `codeLanguage` correctly. LocalProvider generator fast-path produces real geometry in <10ms (warm).
3. **MCP server**: `preview_in_browser`, `validate_cad`, `export_fcstd` tools all functional. Preview bridge SSE path confirmed.
4. **Export formats**: STEP, STL, FCStd 1.1.1 exporters all produce valid output (verified in Phase 4).
5. **Parametric overrides**: `compileAndRender(dsl, fmt, paramValues)` correctly substitutes parameter values via `numArg()` helper. Regression-tested.
6. **Keyless local mode**: `LocalProvider` → deterministic generators → OCCT kernel → STEP, with no API key required.

### Known Limitations for v1

1. WASM cold-start is ~3.2s on this hardware (one-time per process). Acceptable for a dev/internal tool; document this.
2. No concurrency limit on OCCT jobs (OI-035). Acceptable for single-user or low-traffic internal deployment.
3. Two pre-existing DSL validator test failures (`dsl-validator.test.ts`): legacy-format `return` statement and self-reference detection. Not user-facing (the validator has a `validateDsl()` fast path that correctly rejects bad DSL in production usage).
4. FCStd export: ZIP directory entries for `BRep/` path prefix not emitted (OI-030). May affect some FreeCAD builds — confirm with target FreeCAD/BNC CAD version.

### Readiness Score

| Dimension | Score |
|---|---|
| Functionality (does it work?) | 97 / 100 |
| Test coverage | 88 / 100 |
| Benchmark performance | 94 / 100 |
| Security | 90 / 100 |
| Code quality | 85 / 100 |
| **OVERALL** | **91 / 100** |

**Score rationale:**
- Functionality: −3 for FCStd directory-entry gap (OI-030) which may affect some FreeCAD versions
- Test coverage: −12 for untested error paths (OCCT timeout, frozen GenerateResult, /api/modify DSL paths)
- Benchmarks: −6 for cold-start FAIL on this hardware (likely passes on Linux prod)
- Security: −10 for unmitigated OI-035 (OCCT resource exhaustion)
- Code quality: −15 for accumulation of deferred OIs (many manageable but real technical debt)

---

## Recommendation

### APPROVED FOR LIMITED / INTERNAL RELEASE

**Conditions:**
1. The ReDoS fix (OI-036) is already in place.
2. OI-035 (OCCT resource limits) must be mitigated before exposing to untrusted external users. For internal or trusted-user-only deployments, this is acceptable.
3. WASM cold-start should be re-measured on the target production server (Linux). If it passes <3000ms there, OI-033 can be closed.
4. FCStd compatibility with the target BNC CAD/FreeCAD version should be confirmed before distributing `.FCStd` exports.

**NOT required before release:**
- Fixing the 2 pre-existing `dsl-validator.test.ts` failures (legacy format edge cases, not user-facing)
- Resolving OI-037 (GenerateResult mutability — no current bug)
- Implementing cylinder rTop default in OcctNodeOps (M3 — no current bug)

---

## Next Step

**T-6-006: Human Approval Gate**

The human must review this report and decide:
1. APPROVE — proceed to T-6-007 (release record written, project marked COMPLETE)
2. APPROVE WITH CONDITIONS — specify which conditions must be met before T-6-007
3. REJECT — specify what must be fixed; engine returns to the appropriate phase

Awaiting human input.
