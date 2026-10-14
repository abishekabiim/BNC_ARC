# BNC ARC — Review Findings

> Aggregated reviewer findings across all phases.
> Blocking findings are resolved before marking the phase COMPLETE.
> Non-blocking findings are tracked in open-issues.md.

---

## Phase 2 Review (T-2-009) — 2026-06-26

**Verdict:** APPROVED WITH P0 FIXES (5 blocking, 19 non-blocking)

### Blocking Findings (all resolved as P0)

| # | Finding | Resolution |
|---|---|---|
| P0-1 | schemaHalted flag logic over-complicated | Simplified to `allErrors.some()` |
| P0-2 | ComponentDefinition not frozen in registry | `Object.freeze(def)` added in buildRegistry |
| P0-3 | template.version not validated against component.version | Version equality check added in semantic.ts |
| P0-4 | Scanner does not propagate directory read errors | Error propagation added to walkDir |
| P0-5 | ValidationError.code field absent; diagnostics filter on message strings (fragile) | `code?: string` added; stable codes defined; filter updated |

### Non-blocking Findings

OI-001 through OI-019 (19 items). See open-issues.md for full detail. Notable items:
- OI-001: param_bindings → template.param_refs cross-check missing (High)
- OI-002: O(n×M) find() in validateSemantic (High)
- OI-003: SLUG_RE duplicated (High)
- OI-004: No test for schema gate stopping downstream validators (High)
- OI-005: extractIdentifiers in wrong subsystem (High) — RESOLVED Phase 3
- OI-006: Schema sub-validators exposed through public index (High)

---

## Phase 3 Review (T-3-008) — 2026-06-30

**Verdict:** APPROVED WITH NOTES (0 blocking; 7 non-blocking; 3 fixed inline)

### Non-blocking Findings

| # | Finding | Status |
|---|---|---|
| N1 | IRBoolNode declared but no factory; never produced by lowerer | RESOLVED inline — irBool() added (OI-020) |
| N2 | Param.number() as expression statement produces IRParamDef with name='' | RESOLVED inline — LowerError emitted (OI-021) |
| N3 | IRProgram.finalValue is irNumber(0) sentinel for empty programs — ambiguous | RESOLVED inline — finalValue typed as IRValue\|null; null for empty (OI-022) |
| N4 | PLACEHOLDER_RE duplicated between template-loader.ts and template-engine.ts | OPEN (OI-023) |
| N5 | SLUG_RE duplicated (pre-existing from Phase 2) | OPEN — pre-existing; not Phase 3 rework item |
| N6 | parseCmp casts both operands as number before == / != | OPEN (OI-024) |
| N7 | String escape sequences in DSL tokenizer not processed | OPEN (OI-025) |

---

## Phase 4 Review (T-4-011) — 2026-06-30

**Verdict:** APPROVED WITH FIXES (2 blocking resolved; review cycle count: 1 retry)

### Blocking Findings (all resolved before PASSED)

| # | Finding | Resolution |
|---|---|---|
| BLOCKING-1 | sketch-builder reads method name from args[1] instead of srcName | Fixed: reads node.srcName |
| BLOCKING-2 | sketch_method ExprStmt nodes not in IRProgram.bindings — silently lost | Fixed: added sketchCalls field to IRProgram; lower.ts collects ExprStmt nodes |

### High Findings

| # | Finding | Status |
|---|---|---|
| HIGH-1 | Boolean ops retry with same potentially-mutated operand objects | OPEN (OI-026) |
| HIGH-2 | Date.now() for WASM load timing instead of performance.now() | OPEN (OI-027) |
| HIGH-3 | FCStd ProgramVersion="0.21.0" vs BNC CAD 1.1.1 | RESOLVED inline — changed to "1.1.1" |

### Medium Findings

| # | Finding | Status |
|---|---|---|
| MEDIUM-1 | performance undefined in vm.Script sandbox on Node < 16 | OPEN (OI-028) |
| MEDIUM-2 | Sketch segment build errors swallowed | OPEN (OI-029) |
| MEDIUM-3 | ZIP writer missing explicit BRep/ directory entries | OPEN (OI-030) |

### Low Findings

| # | Finding | Status |
|---|---|---|
| LOW-1 | Fillet/chamfer edge handle leaked if Add_2 throws | OPEN (OI-031) |
| LOW-2 | Stale fcstd.ts JSDoc comment references ProgramVersion="0.21.0" | RESOLVED inline (OI-032) |

---

## Phase 5 Review (T-5-006) — 2026-06-30

**Verdict:** APPROVED WITH NOTES (0 blocking; 5 findings; 3 fixed inline)

### Findings

| # | Finding | Status |
|---|---|---|
| N1 | 3 AnthropicProvider decomposition returns missing codeLanguage | RESOLVED inline — gear/bearing/pulley returns updated |
| N2 | MockProvider templates use JS chained-method syntax incompatible with DSL compiler | RESOLVED inline — templates rewritten to flat-assignment DSL |
| N3 | LocalProvider generator result missing codeLanguage | RESOLVED inline — added codeLanguage:"dsl" |
| N4 | No resource limits on compileAndRender calls driven by AI-generated DSL | OPEN (OI-035) |
| N5 | [withdrawn by reviewer] | N/A |

---

## Phase 6 Full Codebase Review (T-6-001) — 2026-06-30

**Verdict:** APPROVED WITH NOTES (0 blocking; 2 findings; 1 fixed inline)

### Findings

| # | Finding | Status |
|---|---|---|
| H1 | ReDoS in /api/cq-exec: new RegExp(name,...) with caller-controlled name | RESOLVED inline — PARAM_NAME_RE guard added (OI-036) |
| H2 | GenerateResult is mutable — in-place mutation fragile if provider returns frozen object | OPEN (OI-037) — Low severity; no current bug |

---

## Review Metrics Summary

| Phase | Review Cycles | Blocking Findings | Non-Blocking | Inline Fixes | Final Verdict |
|---|---|---|---|---|---|
| 1 | 1 | 0 | 0 | 0 | APPROVED |
| 2 | 1 | 5 (P0) | 19 | 5 | APPROVED |
| 3 | 1 | 0 | 7 | 3 | APPROVED WITH NOTES |
| 4 | 2 (1 retry) | 2 | 8 | 3 | APPROVED WITH FIXES |
| 5 | 1 | 0 | 5 | 3 | APPROVED WITH NOTES |
| 6 | 1 | 0 | 2 | 1 | APPROVED WITH NOTES |
