# BNC ARC Reverse-CAD — System Architecture

*Codebase analysis measured from source. 261 files, ~50,000 lines of TypeScript, 1.8 GB reference CAD.*

---

## At a glance

| Metric | Value |
|---|---|
| Source files | 261 |
| Lines of TypeScript | ~50,000 |
| HTTP endpoints | 30 |
| LLM providers | 9 |
| Test files | 64 (55 backend, 9 frontend) |
| Reference CAD assets | 1.8 GB across 11 categories |
| Procedural generators | 26 (keyless) |

Backend: 162 files / ~27,900 lines · Frontend: 93 files / ~21,600 lines · MCP server: 6 files / ~500 lines

---

## 1. What the system is

Three deployable pieces sharing one geometry language:

- **Backend** — Express + TypeScript
- **Frontend** — React + Vite + Three.js
- **MCP server** — exposes the platform as tools an AI agent can call

The central idea is **CAD-as-code**. A model is never a mesh blob — it is a short program in the ARC DSL. That program can be regenerated, re-parameterised by sliders, diffed, validated, and exported to real CAD formats, because geometry is rebuilt from source every time rather than baked once.

Two independent loops write to the same viewport:

**Interactive loop** — a person types a prompt or attaches a reference image in the browser → LLM provider layer emits DSL → compile + evaluate → Three.js viewport with parts, parameters and DFM.

**Agent loop** — a browser prompt with Engine set to ARC is queued rather than sent to an LLM → an external AI agent claims it over MCP → authors DSL → pushes the result back into the open tab over Server-Sent Events. The tab never reloads.

---

## 2. The generation pipeline

| Stage | What happens | Location |
|---|---|---|
| 1 · Intake | `POST /api/generate` carries prompt, effort level, optional reference image | `backend/src/index.ts` |
| 2 · Grounding | Prompt matched against 11 asset categories; keyword match first, local-embedding semantic index as fallback | `reference-library.ts`, `rag/category-index.ts` |
| 3 · Synthesis | One of nine providers writes DSL, primed with a 30 KB spec as system prompt | `llm/`, `dsl-spec.ts` |
| 4 · Compile | Tokenizer → parser → AST → lowering → typed IR; parameters hoisted for UI binding | `backend/src/dsl/` |
| 5 · Evaluate | IR drives real B-Rep operations in OpenCascade; tessellates to mesh | `kernel/eval-ir.ts`, `occt/ops.ts` |
| 6 · Present | Each `color()` becomes a named selectable part; sliders re-run the pipeline | frontend |

---

## 3. The DSL and its compiler

Deliberately small and declarative: bare assignments, no control flow, ending in a final shape expression. Millimetres, Z up. `box`/`cylinder` sit on the ground plane; `sphere` centres on the origin.

**Operation set:**
- Primitives — `box`, `cylinder`, `sphere`
- Sketching — `line`, `arc`, `circle`, `polygon`, `spline`, `ellipse`
- Generative — `extrude`, `revolve`, `loft`, `sweep`
- Booleans — `union`, `subtract`, `intersect`
- Machining — `hole`, `shell`, `draft`, `offset`, `rib`
- Finishing — `fillet`, `chamfer`
- Patterning — `circularPattern`, `linearPattern`, `mirror`

**Two features carry most of the value:**

`Param.number()` declarations are hoisted into the IR and become live sliders — a generated model is a *family* of models, not one instance.

`color(shape, hex, label)` takes a third material label selecting a physically-based rendering recipe — cast alloy, brushed steel, glass with real transmission, rubber, ceramic, automotive paint. Materials are semantic, not decorative.

**Compiler modules:**

| Module | Responsibility |
|---|---|
| `tokenizer.ts` | Source string → flat token stream |
| `parser.ts` | Tokens → AST |
| `ast.ts` | AST node type definitions |
| `lower.ts` | AST → typed IR; hoists parameters; marks final shape |
| `ir.ts` | IR node types — contract between compiler and kernel |
| `expressions.ts` | Identifier extraction, expression evaluation |
| `template-engine.ts` | Placeholder rendering and validation |
| `validators/constraint.ts` | Constraint expression checking |

Unknown calls lower to an `unknown` IR op rather than crashing, so a model with one unsupported operation still builds everything else.

---

## 4. Geometry kernel

OpenCascade — the kernel underneath FreeCAD — compiled to WebAssembly and running in **two places**:

- **Browser** — evaluates DSL live inside a Web Worker, so the UI stays responsive during boolean-heavy rebuilds
- **Node** — same operations headless, for validation and file export

The browser operations module (`cad/kernel/occt/ops.ts`) is the largest file in the project at ~117 KB. B-Rep modelling, tessellation, edge/vertex extraction and topology mapping live there.

### Topological naming

A deterministic layer assigns content-addressed stable IDs to every face, edge and vertex. IDs are pure functions of surface geometry, orientation and local adjacency, so they survive dimension changes that don't alter topology — width 50 → 60, fillet 2 → 4. This keeps selections and downstream features attached to the right face after a parameter change. It is the hard problem in every parametric CAD system.

### Regeneration

A regeneration engine re-runs the model when parameters move, reusing unchanged CAD nodes rather than rebuilding the whole tree.

---

## 5. The provider layer

Nine backends behind one interface, with auto-detection and explicit `LLM_PROVIDER` override.

**Cloud:** Anthropic Claude · OpenAI · Groq · Moonshot Kimi · Zhipu · Cloudflare Workers AI

**Keyless:** Local (26 procedural generators) · Ollama (any local model) · Mock (offline templates)

The keyless path matters more than it appears. `cad/generators/` holds 26 hand-written procedural builders — mug, table, chair, bottle, gear, bearing, pulley, wrench, drone, laptop, phone, car, and the in-house BNC Challenger scooter among them — so the platform produces real parametric models with **no API key and no network**. `/api/engine/mode` switches local ↔ cloud at runtime without a restart.

---

## 6. Reference asset system

~1.8 GB of real CAD and reference photography organised into self-describing category folders.

| Category | Size | Holds |
|---|---|---|
| BNC Challenger | 873 MB | In-house e-scooter, 149-part STL set |
| Royal Enfield | 710 MB | Motorcycle, extracted per-part STEP files |
| Mountain cycle | 144 MB | Seed real-parts category |
| Car | 78 MB | Photo-trained (train + validate sets) |
| Cycle | 32 MB | Photo-trained |
| Pizza makeline | 0.3 MB | 1,737-line DSL, 226 named parts |
| Shape library | — | 32 kernel-verified recipes + material reference |

A category can carry any of three payloads, and the difference determines how a prompt is answered:

1. **Extracted STEP parts** — real per-part geometry, pushed straight to the viewer by filename, each separately named and coloured.
2. **A stored DSL model** plus a `SKILL.md` documenting its envelope, station list, parameter table, and a "load-bearing details" section recording construction facts that fail *silently* if ignored.
3. **Training photographs** in `image/` and `validate/` folders, uploaded through the app's training module.

### The shape library

32 recipes verified against the real kernel, paired with a written record of which operations **silently degrade** — returning a plausible but wrong result instead of an error. Documented cases include:

- `shell()` handing back the original solid
- `thread()` returning a plain cylinder
- `fillet()` returning **empty** geometry when radius ≥ half the thinnest wall
- `union`/`subtract`/`intersect` returning the first operand unchanged on failure
- Profile winding direction differing between `xz` and `yz` sketch planes, inverting solids that still report OK

This is institutional memory about the kernel's failure modes.

---

## 7. The MCP agent bridge

The part that turns the app from a tool into an automatable service.

When the browser's engine selector is set to ARC, a typed prompt does not go to an LLM — it is queued at `POST /api/mcp-request`. An external AI agent connected over the Model Context Protocol polls for work, claims a job atomically, authors the DSL, and pushes the result into the open browser tab over SSE.

| MCP tool | Purpose |
|---|---|
| `get_dsl_reference` | Returns the full DSL specification |
| `validate_cad` | Builds DSL without writing a file; reports parts and errors |
| `preview_in_browser` | Pushes a model to the live viewer |
| `export_fcstd` | Writes an editable FreeCAD document |
| `get_pending_request` | Claims the oldest queued browser prompt |
| `mark_request_done` | Clears the browser's spinner |

The queue has both a polling endpoint and a **long-poll** variant that holds the connection open and responds the instant work arrives, so pickup is sub-second. Claims are atomic — two workers never take the same job. A 20-entry preview history backs an undo endpoint.

> **Design decision worth noting.** Model edits pushed through this channel are treated as temporary view state and are **never** written back to reference asset files. A session-only temp store handles edited parts, keyed by a `temp:` prefix. The curated reference library cannot be corrupted by an agent experiment.

---

## 8. Analysis and validation subsystems

| Subsystem | Location | What it does |
|---|---|---|
| **CFL** — Component Feature Library | `backend/src/cfl/` | Loads and validates component definitions through an eight-stage validator pipeline: schema, semantic, version, constraint syntax, relationships, dependency, engineering rules — with structured diagnostics |
| **EOG** — Engineering Operation Graph | `backend/src/cad/eog/` | Typed graph of operations with lifecycle states, engineering identities, symmetry and load cases; ~21 KB of validation alone |
| **GP** — Geometry Planner | `backend/src/cad/gp/` | Turns component specs into ordered build plans with attachment hints and staged execution |
| **Decomposition** | `cad/decomposition/` | Breaks a prompt into canonical components with size and assembly hints; design-intent module alone is ~51 KB |
| **Reconstruction** | `frontend/src/reconstruct/` | The reverse direction — imports STEP, analyses faces, detects features, emits parametric DSL |
| **DFM** | `frontend/src/cad/dfm.ts` | Manufacturability analysis: issues by severity plus quantitative statistics |
| **Injection DFM** | `cad/injection-dfm.ts` | Moulding-specific analysis with material profiles (wall limits, shrinkage), AI path plus deterministic fallback |
| **Mesh → B-Rep** | `occt/mesh-to-brep.ts` | Converts tessellated STL into real B-Rep: weld, segment planar regions, extract loops, rebuild faces with holes |

**Reconstruction closes the loop the project is named for.** The main pipeline goes prompt → DSL → solid; reconstruction goes solid → DSL, recovering an editable parametric program from an imported STEP file.

---

## 9. Export

Four output paths, all built from the same IR:

- **STEP** (ISO 10303) — the interchange standard, written through OCCT
- **STL** — tessellated, for printing and downstream meshing
- **FCStd** — a genuinely *editable* FreeCAD document. The exporter maps DSL nodes onto native Part workbench objects (`Part::Box`, `Part::Cylinder`, `Part::Fuse`, `Part::Cut`) rather than dumping a mesh, so the result opens as a live feature tree. Placement transforms are pushed down to leaf primitives because that matches how FreeCAD actually evaluates booleans.
- **Technical drawings** — 2D drawing export module

A separate **CadQuery** path exists as well — a Python execution bridge with its own 24 KB specification and template set, giving a second scripted-CAD route alongside the native DSL.

---

## 10. Interface

A persistent 3D viewport with tabbed panels either side.

**Left panel:** feature tree · DSL source · parameter sliders · DFM results · direct-edit controls · image generation · training module

**Right panel:** AI chat · format converter · DFM reporting

**Viewport:** face/edge/vertex selection with a BVH picker · hover and selection highlighting · measurement tool · per-part property editing · per-topology inspectors · undo · engine-mode and MCP-health status badges

### Endpoint groups

| Group | Count | Representative routes |
|---|---|---|
| Generation | 5 | `/api/generate`, `/api/modify`, `/api/generate-image`, `/api/cq-exec` |
| Live preview | 5 | `/api/preview`, `/stream`, `/latest`, `/undo`, `/status` |
| Reference parts | 5 | Category-scoped part serving, combine, temp store |
| MCP bridge | 6 | Queue, claim, long-poll wait, complete, status |
| Training | 5 | Upload, list, thumbnail, validate, delete |
| Engine + health | 4 | `/api/health`, `/api/engine/status`, `/mode` |

---

## 11. Engineering practices observed

**Testing.** 55 backend and 9 frontend test files, plus dedicated benchmark suites for the compiler, the kernel, and the full DSL-to-API pipeline. The backend exposes per-step test scripts (`test:step1` … `test:step9`), suggesting the decomposition engine was built and verified incrementally.

**Failure documentation.** The most distinctive practice in this codebase is how carefully silent failures are recorded. Comments explain not just what the code does but what went wrong before:

- A Vite proxy keep-alive agent added because Windows held TIME_WAIT sockets for ~120 s
- `127.0.0.1` used instead of `localhost` because IPv6 loopback intermittently stalled
- Cache-busting on part fetches because a stale copy renders the wrong geometry under the right part name

**Graceful degradation.** No API key still produces models. No matching keyword still finds a category, via embeddings. A failed fillet retries at reduced radii before giving up. An oversized reference assembly is pre-tessellated server-side because a 193 MB STEP would freeze the browser tab.

---

## 12. Notes on this analysis

> **The README is stale.** It describes an early prototype — three primitives, two booleans, and an explicit "no STEP import, feature recognition, or reconstruction" scope note. All three now exist. Anyone onboarding from the README alone would substantially under-estimate the system.

Everything above was read from source: file trees, module headers, route registrations, validator pipelines, and asset directories. Counts are measured — file and line counts from a full recursive scan excluding `node_modules`, asset sizes from directory totals.

**Two limits worth stating plainly:**

1. This is a **static reading**. It describes what the code is structured to do, not a runtime verification that every path works.
2. The LLM prompt-construction logic was **not audited in depth**. `anthropic.ts` alone is 57 KB and contains substantial domain guidance that would need its own review to summarise fairly.

---

*Analysis of `d:\BNC_ARC\reverse-cad` · measured from source*
