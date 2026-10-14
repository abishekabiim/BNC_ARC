# BNC ARC — Performance Profile

> End-to-end performance of the full pipeline.
> All measurements on Windows 11, Node.js v24.13.1 (dev hardware).
> Production Linux hardware expected to be faster.

---

## Full Pipeline Latency (warm path)

```
User request → API → LocalProvider (generator fast-path):
  - Generator DSL synthesis: ~0ms (pure JS, in-memory)
  - compileDsl(): 0.175ms p95 (Phase 5 benchmark)
  - compileAndRender() box warm: 6.825ms p95 (WASM already loaded)
  - STEP buffer returned: included in above
  TOTAL warm (box): ~7ms p95

User request → API → AI provider (Anthropic/Cloudflare/Ollama):
  - AI provider latency: network-dependent (not measured)
  - compileDsl(): 0.175ms p95
  - compileAndRender() warm: 7–700ms p95 (box to mug)
  TOTAL warm (box): ~7ms p95 + AI latency
  TOTAL warm (complex mug shape): ~693ms p95 + AI latency
```

## Subsystem Breakdown

### DSL Compiler Layer
| Stage | p95 | Notes |
|---|---|---|
| Tokenize | 0.053ms | 1.32KB, 336 tokens |
| Parse | 0.015ms | token stream |
| Lower (AST → IR) | 0.011ms | informational |
| Full compileDsl() | 0.069ms | tokenize+parse+lower |
| renderTemplate() | 0.010ms | 7-placeholder template |

### OCCT Geometry Kernel
| Operation | p95 | Notes |
|---|---|---|
| WASM cold-start | 3138ms | One-time per process restart |
| WASM warm re-use | 0.004ms | Singleton cached |
| box() | 0.510ms | Simple B-Rep |
| cylinder() | 0.050ms | Simple B-Rep |
| Boolean union() | 36.6ms | Two primitives |
| fillet() | 84.5ms | Narrow margin vs 100ms target |
| STEP export | 4.6ms | Simple solid |
| STL export | 1.5ms | Simple solid |

### Full compileAndRender() (DSL text → STEP buffer, warm)
| Shape | p95 | Notes |
|---|---|---|
| box (simple) | 6.825ms | Well within 600ms target |
| tube (medium) | 25ms | Well within 200ms target |
| mug (complex) | 692ms | Within 2000ms target |

---

## Cold Start Cost

- **WASM cold-start:** 3138ms on dev hardware (Windows 11)
- **Production Linux:** Expected < 3000ms (hardware-dependent; OI-033 tracks re-measurement)
- **Impact:** One-time per process restart only. Singleton caches the kernel.
- **Mitigation:** Pre-warm the kernel on process startup (not yet implemented).

---

## Scalability Constraints

- **No concurrency limit:** OCCT operations are CPU-bound and not parallelized. Concurrent `compileAndRender()` calls will serialize on the singleton kernel (OCCT is not thread-safe in the WASM context). This is acceptable for single-user/low-traffic internal deployment but will bottleneck under load.
- **No timeout:** AI-generated DSL of arbitrary complexity (e.g. thousands of `union()` calls) is passed to `compileAndRender()` without a time cap. This is tracked as OI-035.
- **No input size cap:** DSL string length is unbounded. This is also tracked in OI-035.

---

## Memory Profile

- **WASM heap:** Emscripten allocates ~256MB of WASM linear memory at init. This is fixed per process.
- **B-Rep shapes:** OCCT shapes are heap-allocated in WASM memory; handles must be `.delete()`d to avoid leaks. The current implementation does delete handles after export.
- **Node.js heap overhead:** Minimal — the hot path only allocates small DSL parse results; B-Rep data lives in WASM memory.
