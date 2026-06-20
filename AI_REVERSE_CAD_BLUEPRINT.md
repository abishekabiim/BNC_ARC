# AI Reverse CAD Platform — Technical Blueprint v1.0

> Implementation-level architecture for a browser-based, AI-powered reverse-engineering CAD platform.
> Audience: founding engineering team. Author posture: Principal CAD Architect / CTO.
> Scope: STEP → editable parametric CAD-as-code, with a closed verification loop.

---

## 0. Stated Assumptions (read first)

These are explicit assumptions the rest of the document depends on. Challenge them before building.

| # | Assumption | Impact if wrong |
|---|-----------|-----------------|
| A1 | Primary input is **B-Rep STEP (AP203/AP214/AP242)**, not mesh (STL). Mesh RE is a separate, harder track (segmentation-first). | Mesh-only changes the entire analysis pipeline (Section 9 alt-path). |
| A2 | Target parts are **mechanical / machined / prismatic + revolved** parts (brackets, housings, shafts, plates). NOT organic/freeform/Class-A surfaces initially. | Freeform needs surface-fitting + NURBS RE, out of MVP. |
| A3 | We **reuse OCCT** for all geometry. We never implement boolean/fillet/tessellation math ourselves. | If OCCT WASM perf is unacceptable, native backend service required. |
| A4 | **Determinism over completeness**: a partial but verified reconstruction beats a complete but wrong one. The verification engine is the product's spine. | Without verification gating, output is untrustworthy. |
| A5 | AI (Claude/GPT) is an **orchestrator + disambiguator + code synthesizer**, NOT the geometry authority. Ground truth = OCCT measurements. | LLM hallucination corrupts dimensions if trusted blindly. |
| A6 | Initial concurrency target: **hundreds of users, single-digit parallel heavy jobs per node**. Not Google-scale day one. | Architecture is horizontally scalable but tuned for SMB scale. |
| A7 | Units normalized to **millimeters** internally; STEP unit context parsed and converted on import. | Unit bugs are the #1 silent dimensional error source. |

---

## 1. Executive Summary

We are building a platform that ingests a STEP solid, recovers a **parametric feature history** (sketches → constraints → extrude/revolve/hole/fillet/chamfer/pattern), emits **editable CAD-as-code** (TypeScript DSL), and **proves correctness** by regenerating geometry and comparing it to the original within tolerance — auto-repairing on failure.

This is fundamentally harder than ForgeCAD. ForgeCAD is **forward** CAD (code → geometry). We are **inverse** CAD (geometry → code), which is an ill-posed problem: many feature histories produce the same solid. Our differentiators:

1. **Verification-gated output.** Every emitted script is regenerated and geometrically diffed against the source. We never ship an unverified model.
2. **Hybrid recognition.** Deterministic graph algorithms (AAG / topology rules) for high-confidence features; ML + LLM for ambiguous decomposition and ordering.
3. **Editable history tree**, not a dumb dumb-solid import. The user edits a parameter and geometry regenerates.

The hard core is four pipelines (Feature Recognition, Sketch Recovery, Constraint Reconstruction, History Reconstruction) plus the Verification Engine. Everything else (frontend, kernel integration, storage, auth) is well-trodden engineering.

**Engineering reality:** MVP (verified extrude+hole+fillet RE on prismatic parts) is ~9–12 months for a small senior team. Competitive depth is multi-year.

---

## 2. System Architecture

### 2.1 Macro view

```
                         ┌──────────────────────────────────────────────┐
                         │                  BROWSER (SPA)                  │
                         │  React + Vite + TS                              │
                         │  ┌──────────┐ ┌──────────┐ ┌────────────────┐  │
                         │  │ Monaco   │ │ R3F/Three│ │ History Tree UI │  │
                         │  │ DSL edit │ │ viewport │ │ + Params panel  │  │
                         │  └──────────┘ └──────────┘ └────────────────┘  │
                         │  ┌──────────────────────────────────────────┐  │
                         │  │  CAD Runtime Worker (OCCT WASM)           │  │
                         │  │  forward eval of DSL → mesh (live edits)  │  │
                         │  └──────────────────────────────────────────┘  │
                         └───────────────┬───────────────┬────────────────┘
                                         │ REST/WS       │ presigned PUT/GET
                                         ▼               ▼
        ┌────────────────────────────────────────┐   ┌──────────────────┐
        │            API GATEWAY (Node/TS)         │   │  S3-compatible    │
        │  Auth · Projects · Jobs · WS hub         │   │  object storage   │
        └───────┬──────────────────────┬───────────┘   │ (STEP/STL/IR/    │
                │ enqueue               │ pg            │  meshes/renders) │
                ▼                       ▼               └──────────────────┘
        ┌───────────────┐       ┌──────────────┐
        │  Job Queue     │       │  PostgreSQL   │
        │  (BullMQ/Redis)│       │  (metadata,   │
        └──────┬─────────┘       │  history IR,  │
               │                 │  features,    │
               ▼                 │  jobs, users) │
   ┌──────────────────────────┐ └──────────────┘
   │   RE WORKER FLEET (Node)  │
   │   heavy OCCT native or    │
   │   headless OCCT.wasm      │
   │  ┌─────────────────────┐  │
   │  │ STEP Import          │  │
   │  │ Geometry Analysis    │  │
   │  │ Feature Recognition  │  │
   │  │ Sketch Recovery      │  │
   │  │ Constraint Recon     │  │
   │  │ History Recon        │  │
   │  │ Code Gen             │  │
   │  │ Verification Loop    │  │
   │  └─────────────────────┘  │
   │   calls AI Orchestrator ──┼──► Claude / GPT (tool-use)
   └──────────────────────────┘
```

### 2.2 Two OCCT execution contexts (critical distinction)

| Context | Where | Build | Purpose | Why separate |
|---------|-------|-------|---------|--------------|
| **Live runtime** | Browser Web Worker | `opencascade.js` (trimmed WASM build) | Fast forward eval of DSL when user edits params; tessellate to mesh | Interactivity, no round-trip |
| **RE engine** | Backend RE worker | **Native OCCT (C++) addon** preferred; OCCT WASM in Node fallback | Heavy import, analysis, recognition, verification booleans | RE is CPU/RAM heavy; native is 5–20× faster; keeps WASM bundle small |

> **Architectural decision:** the reverse-engineering math runs server-side on native OCCT (via a Node N-API addon or a thin C++ microservice exposed over gRPC). The browser only does forward evaluation and rendering. This is the single most important perf decision in the doc.

### 2.3 Request lifecycle (RE job)

```
upload STEP ──► presigned PUT to S3 ──► POST /projects/:id/jobs {type:"reverse", stepKey}
   │
API creates job row (status=queued) ──► enqueue BullMQ ──► WS subscribe job:<id>
   │
RE worker picks up ──► streams stage events over WS (analysis 12%, features 40%, ...)
   │
each stage writes artifacts to S3 + IR rows to PG
   │
verification passes ──► job status=succeeded, history IR + generated DSL persisted
   │
browser loads history tree + DSL ──► live runtime evaluates ──► user edits ──► export
```

### 2.4 Technology choices (system level)

| Concern | Choice | Rationale | Risk |
|---|---|---|---|
| Heavy geometry | Native OCCT N-API addon | Perf, full OCCT API (incl. `ShapeAnalysis`, `BRepGProp`, healing) | C++ build/CI complexity |
| Live geometry | opencascade.js WASM (custom trimmed) | In-browser interactivity | Bundle size 10–30MB |
| Queue | BullMQ on Redis | Mature, TS-native, retries/priorities | Redis as SPOF (cluster it) |
| Realtime | WebSocket (socket.io or native ws) | Stage progress, collab | Sticky sessions / pub-sub for scale |
| RPC to C++ | N-API in-process OR gRPC sidecar | In-process simplest; gRPC if isolating crashes | OCCT crashes can take down Node → prefer subprocess isolation |

---

## 3. Frontend Architecture

**Purpose:** author/edit CAD-as-code, drive RE jobs, visualize/diff geometry, edit history tree and parameters with live regeneration.

### 3.1 Module breakdown

```
src/
  app/                 # routing, providers, auth context
  editor/              # Monaco wrapper, DSL language service, diagnostics
    language/          # TextMate grammar, hover, completion (from DSL type defs)
  viewport/            # R3F scene, camera, gizmos, section plane, diff overlay
    renderers/         # mesh material, edges (LineSegments), selection
  runtime/             # worker client (Comlink), eval scheduler, mesh cache
  history/             # feature tree UI, drag-reorder, suppress/rollback bar
  params/              # auto-generated controls from Param metadata
  re/                  # RE job launcher, stage progress, confidence inspector
  diff/                # original-vs-reconstructed overlay, deviation heatmap
  state/               # Zustand stores (doc, selection, job, viewport)
  api/                 # REST client, WS client, presigned upload
```

### 3.2 Editor ↔ Runtime ↔ Viewport data flow

```
Monaco onChange ─debounce 250ms─► runtime.compile(source)
        │                              │ (in worker)
        │                              ▼
        │                        parse DSL → IR → OCCT eval → tessellate
        │                              │
        ▼                              ▼
   diagnostics                    {meshes[], edges[], bbox, errors[], featureMap}
   (squiggles)                         │
                                       ▼
                              viewport.applyScene(meshes) + history.sync(featureMap)
```

- **Mesh cache keyed by feature hash.** When a param changes, only features whose inputs changed re-tessellate (memoized IR node hashing). Avoids full-model recompute on a slider drag.
- **Selection sync:** clicking a face in viewport → maps mesh triangle → OCCT face id (`TopoDS` index baked into mesh attribute `faceId`) → highlights owning feature in history tree and the DSL line.

### 3.3 History tree component

- Renders the **Feature IR** (Section 13) as an ordered, collapsible tree.
- Operations: reorder (drag), suppress (toggle), rollback bar (evaluate up to feature N), edit params inline.
- Each node shows a **confidence badge** (from recognition) and a **verified/deviation badge** (from verification).
- Editing a node patches the IR → re-serialize to DSL → editor updates (two-way bind IR↔text via a canonical printer; text is source of truth, IR is a parse view).

### 3.4 APIs consumed (frontend → backend)

```ts
// REST
POST   /v1/projects                         -> {projectId}
POST   /v1/projects/:id/uploads             -> {uploadUrl, fileKey}   // presigned
POST   /v1/projects/:id/jobs                 body {type:'reverse'|'forward', fileKey?}
GET    /v1/jobs/:id                          -> JobStatus
GET    /v1/projects/:id/history              -> FeatureIR
PUT    /v1/projects/:id/document             body {source:string}     // DSL text
POST   /v1/projects/:id/export               body {format:'step'|'stl', source} -> {downloadUrl}

// WebSocket (topic: job:<id>)
event "stage"   {stage, pct, message, artifacts?}
event "feature" {feature: FeatureNode}        // streamed as recognized
event "verify"  {iteration, deviation, passed}
event "done"    {historyId, deviation}
event "error"   {stage, detail}
```

### 3.5 Risks / complexity

- **Risk:** two-way IR↔text editing drift. **Mitigation:** text is canonical; IR is a derived, regenerable view; never edit both independently.
- **Complexity:** Medium-High. The diff/deviation heatmap and confidence inspector are novel UI. The rest is standard R3F+Monaco work.

---

## 4. Backend Architecture

**Purpose:** stateless API surface + stateful job orchestration + persistence + storage brokerage. No geometry math lives here (delegated to RE workers).

### 4.1 Services

| Service | Responsibility | Stateless? | Scale unit |
|---|---|---|---|
| `api-gateway` | REST + WS, auth, validation, presigned URLs, job enqueue | Yes | replicas behind LB |
| `re-worker` | runs the RE pipeline, native OCCT, AI calls | No (per-job) | queue concurrency |
| `verify-worker` | regenerate + diff (can be same binary as re-worker) | No | queue concurrency |
| `export-worker` | DSL → OCCT → STEP/STL writer | No | light |
| `ai-orchestrator` | (library, in re-worker) prompt assembly, tool-use loop, provider routing | — | — |

### 4.2 Internal flow

```
api-gateway:
  authMiddleware → quota/rateLimit → zod-validate → controller → (pg | enqueue | s3-sign)

re-worker (per job):
  load STEP from S3 → run pipeline stages → after each stage:
     persist IR rows (pg) + artifacts (s3) + emit WS via redis pubsub → api WS hub
  on terminal: update jobs.status
```

### 4.3 Job state machine

```
queued ─► running ─► verifying ─┬─► succeeded
   ▲          │                  └─► repairing ─► verifying ...
   │          ├─► failed (max retries / unrecoverable)
   └── retry ─┘   (transient: OCCT timeout, OOM)
```

### 4.4 API contract conventions

- Auth: JWT (access 15m) + refresh (rotating, httpOnly cookie). Service-to-service: mTLS or signed internal tokens.
- All write endpoints idempotent via `Idempotency-Key` header.
- Errors: RFC 7807 problem+json `{type, title, status, detail, instance}`.
- Pagination: cursor-based (`?cursor=&limit=`).

### 4.5 Risks / scalability

- **Native OCCT crash blast radius:** run RE geometry calls in a **subprocess** (worker_threads can't isolate native segfaults). Crash → kill subprocess, fail job gracefully, never the node.
- **Long jobs:** cap per-stage wall-clock; checkpoint IR so a retry resumes from last good stage.
- Scale: workers are queue-bound; add nodes to raise parallel job throughput. API is stateless → horizontal.

---

## 5. CAD Runtime Architecture

**Purpose:** deterministic forward evaluation of the DSL to geometry, in both browser (live) and backend (verification), from a single shared TypeScript core.

### 5.1 Shared evaluation core (`@cad/runtime`)

Same package compiled for browser worker + Node. Pluggable kernel backend (`OcctWasm` | `OcctNative`).

```
DSL source ──► [Parser/Loader] ──► IR (Feature Graph) ──► [Evaluator] ──► KernelShape
                                                              │
                                                   [Tessellator] ──► Mesh (positions, normals, faceId)
```

### 5.2 Evaluation model

- DSL executes in a **sandboxed scope** with injected globals (`box`, `cylinder`, `extrude`, `hole`, `fillet`, `Param`, ...). In browser: Web Worker + restricted `Function`. In Node: `vm` context with frozen globals, no `require`/`process`.
- **Lazy + memoized:** each IR node has a content hash `H(op, params, childHashes)`. Kernel results cached by hash (LRU). Param edit invalidates only the affected subgraph.
- **Deterministic IDs:** faces/edges get stable persistent IDs derived from construction order + geometric signature, so selections survive regeneration (this is the classic "persistent naming / topological naming" problem — see Risks).

### 5.3 Kernel abstraction

```ts
interface CadKernel {
  box(w:number,d:number,h:number): Handle;
  cylinder(h:number,r:number): Handle;
  extrude(profile: SketchHandle, dist:number, opts?): Handle;
  revolve(profile: SketchHandle, axis:Axis, angle:number): Handle;
  boolean(op:'cut'|'fuse'|'common', a:Handle, b:Handle): Handle;
  fillet(shape:Handle, edges:EdgeRef[], r:number): Handle;
  chamfer(shape:Handle, edges:EdgeRef[], d:number): Handle;
  tessellate(shape:Handle, deflection:number): Mesh;
  free(h:Handle): void;                 // explicit OCCT memory release
}
```

### 5.4 Memory management (OCCT WASM gotcha)

OCCT objects are NOT GC'd by JS. Every handle must be `.delete()`-ed. The runtime wraps handles in a **scope/arena**: all intermediate handles created during one eval are tracked and bulk-freed after tessellation, except the cached survivors. Without this, the WASM heap leaks within minutes of live editing.

### 5.5 Risks / complexity

- **Topological naming problem:** when geometry regenerates, "the edge I filleted" must still resolve. Mitigation: geometric-signature-based persistent IDs + fallback heuristic + verification. This is genuinely hard and a known industry pain (FreeCAD struggled here for years). **High complexity.**
- Browser/Node OCCT behavioral parity: pin identical OCCT versions; golden-file tests run on both.

---

## 6. OpenCascade Integration

**Purpose:** the geometry authority for primitives, booleans, dress-up, healing, tessellation, STEP/BREP I/O, and geometric queries used across analysis and generation.

### 6.1 Build strategy

| Target | How |
|---|---|
| Browser | Custom `opencascade.js` build with **only required modules** (TKBRep, TKMath, TKG3d, TKGeomBase, TKPrim, TKBO (booleans), TKBool, TKFillet, TKMesh, TKSTEP, TKShHealing, TKTopAlgo, TKXSBase). Strip unused to cut WASM size. Emscripten `-O3`, `ALLOW_MEMORY_GROWTH`. |
| Backend | Native OCCT 7.x via vcpkg/conan, wrapped in an N-API addon (`node-addon-api`) **or** standalone C++ gRPC service. Prefer gRPC service for crash isolation + language-agnostic. |

### 6.2 OCCT subsystems we depend on (by pipeline)

| OCCT package | Used by | For |
|---|---|---|
| `STEPControl_Reader`, `XSControl` | STEP Import | read AP203/214/242, unit context |
| `ShapeFix_*`, `ShapeAnalysis_*` | Import healing, analysis | sew, fix orientation, find free edges, validity |
| `TopExp_Explorer`, `TopTools_IndexedDataMapOfShapeListOfShape` | Geometry Analysis | topology traversal, face↔edge adjacency (AAG) |
| `BRepAdaptor_Surface/Curve`, `GeomAbs_SurfaceType` | Feature Recognition | classify planar/cyl/cone/sphere/torus/bspline |
| `BRepGProp`, `GProp_GProps` | Analysis, Verification | volume, surface area, center of mass, inertia |
| `BRepBndLib`, `Bnd_Box` | everywhere | bounding boxes |
| `BRepExtrema_DistShapeShape` | Verification | min distance / deviation between shapes |
| `BRepAlgoAPI_Cut/Fuse/Common`, `BOPAlgo` | Generation, Verification | booleans, symmetric-difference volume |
| `BRepFilletAPI_MakeFillet/MakeChamfer` | Generation | dress-up |
| `BRepPrimAPI_*`, `BRepFeat_*`, `BRepOffsetAPI_*` | Generation | primitives, holes/pockets, sweeps/loft/draft |
| `BRepMesh_IncrementalMesh` | Tessellation | mesh for rendering + Hausdorff sampling |
| `BRepTools::Write/Read`, `STEPControl_Writer` | Export, caching | BREP cache, STEP out |

### 6.3 Geometric query service (shared utility)

A thin wrapper exposing the queries every pipeline needs, so OCCT details don't leak everywhere:

```ts
faceType(face): 'plane'|'cylinder'|'cone'|'sphere'|'torus'|'bspline'
faceParams(face): PlaneParams | CylinderParams | ...   // axis, radius, origin, normal
edgeType(edge): 'line'|'circle'|'arc'|'ellipse'|'bspline'
convexity(faceA, faceB, sharedEdge): 'convex'|'concave'|'tangent'|'smooth'
faceArea(face): mm²; solidVolume(shape): mm³; bbox(shape): AABB
adjacency(shape): AAG   // nodes=faces, arcs=edges+convexity
```

### 6.4 Risks

- **Build/CI:** OCCT C++ + Emscripten + native addon is the gnarliest part of devops. Budget a dedicated week to get reproducible builds in CI (Docker images per target).
- **WASM size & cold start:** mitigate with module trimming, gzip/brotli, streaming compile, persistent cache.
- **Native crashes:** OCCT throws C++ exceptions and can segfault on bad geometry → isolate in subprocess/gRPC.

---

## 7. CAD DSL Design

**Purpose:** the editable code representation that is both human-authored (forward) and machine-generated (reverse). Must be deterministic, diffable, and round-trippable with the IR.

### 7.1 Design principles

1. **Declarative, return-based** (ForgeCAD-style): a `.cad.ts` returns named shapes/assembly.
2. **Feature-oriented verbs** map 1:1 to IR feature nodes (`extrude`, `revolve`, `hole`, `fillet`, `pattern`).
3. **Selectors are stable references**, not raw indices: `faces.top(body)`, `edges.byTag("rim")`, `query(body, {type:'cylinder', dia:10})`.
4. **No side effects / no I/O** in user scope. Pure function of params.
5. **Typed** via shipped `.d.ts`; Monaco gets full intellisense.

### 7.2 Surface syntax (illustrative)

```ts
const width  = Param.number("width", 100, { min: 40, max: 200, unit: "mm" });
const depth  = Param.number("depth", 50);
const thick  = Param.number("thickness", 20);

// Sketch with constraints recovered from RE
const profile = sketch("XY", s => {
  s.rect(width, depth).centered();          // emits 4 lines + constraints
});

const body = extrude(profile, thick);

// Hole feature referencing a recovered face + position
hole(body, {
  on: faces.top(body),
  at: [25, 0],
  diameter: 10,
  depth: "through",
});

fillet(body, edges.vertical(body), 5);

return { part: body };
```

### 7.3 DSL ↔ IR mapping

Every statement compiles to exactly one IR `FeatureNode`. The **canonical printer** serializes IR → DSL deterministically (stable ordering, formatting) so generated code is diff-stable and re-parse yields identical IR. This bidirectionality is what makes the history tree editable both in code and UI.

### 7.4 Selector / persistent-naming strategy

Generated code must not say `fillet(body, edge[7], 5)` because index 7 changes on regen. Instead selectors are **semantic queries** resolved at eval time against geometric signatures:

```
edges.vertical(body)            -> edges whose direction ≈ Z within tol
edges.byTag("outer-rim")        -> tag assigned during RE, stored in IR
query(body,{type:'circle', r:5})-> topological+geometric predicate
```

Resolution returns a set; if ambiguous, RE attaches a disambiguating signature (adjacent face types, position) into the tag table.

### 7.5 Risks / complexity

- Selector robustness across regeneration = the topological naming problem again. Medium-High.
- Grammar/printer must be 100% round-trip stable → property-test it (parse∘print == id).

---

## 8. STEP Import Pipeline

**Purpose:** turn an arbitrary STEP file into a clean, valid, unit-normalized OCCT solid + a topology index, ready for analysis.

### 8.1 Stages

```
S3 STEP ─► [Read] STEPControl_Reader.ReadFile + TransferRoots
        ─► [Unit ctx] parse length unit → scale factor to mm
        ─► [Assembly flatten] resolve product structure; split into solids/components
        ─► [Heal] ShapeFix_Shape: sew faces, fix orientations, remove tiny edges,
                  fix wire order; ShapeUpgrade for face unification (optional)
        ─► [Validate] BRepCheck_Analyzer; classify issues (open shell? invalid?)
        ─► [Index] build TopoDS index: stable IDs for solids/shells/faces/edges/verts
        ─► [Metrics] volume, area, bbox, #faces by type
        ─► persist: solid.brep (S3), topology index (pg/json), metrics (pg)
```

### 8.2 Failure handling

| Issue | Action |
|---|---|
| Multiple solids / assembly | Treat each solid as a component; RE per component, recompose assembly IR |
| Open shells / non-manifold | Attempt sew; if fail, mark component "mesh-only RE" or reject with diagnostic |
| Tiny/degenerate edges | ShapeFix tolerance-based removal; log healing report |
| Non-mm units | scale all geometry to mm; record original unit for export |

### 8.3 API / artifacts

```ts
interface ImportResult {
  componentId: string;
  brepKey: string;            // S3 healed BREP
  unitScale: number;          // applied to reach mm
  metrics: { volume:number; area:number; bbox:AABB; faceCounts:Record<FaceType,number> };
  topology: TopologyIndex;    // id maps + adjacency seed
  healing: HealingReport;     // what was fixed (surfaced to user as trust signal)
  validity: 'valid'|'healed'|'degraded';
}
```

### 8.4 Risks

- STEP is a sprawling standard; real-world files are dirty. Healing is essential and imperfect. The **HealingReport must be visible to the user** — it's a trust/confidence input.
- Assemblies multiply complexity. MVP: single-solid parts; assemblies Phase 3+.

---

## 9. Geometry Analysis Pipeline

**Purpose:** compute the structured geometric/topological substrate that every downstream recognizer consumes. This is the "perception" layer.

### 9.1 Core artifact: the Attributed Adjacency Graph (AAG)

```
Nodes  = faces, attributed: {surfaceType, area, normal/axis, radius?, params, bbox}
Arcs   = shared edges, attributed: {edgeType, length, convexity (convex|concave|tangent),
                                    dihedral angle, edge geometry}
```

Built via `TopExp::MapShapesAndAncestors(face←edge)`; convexity from cross product of face normals along the shared edge vs. edge direction (sign test at edge midpoint).

### 9.2 Derived analyses

| Analysis | Method | Feeds |
|---|---|---|
| Face classification | `GeomAbs_SurfaceType` | recognition |
| Convexity graph | dihedral sign test | pockets/bosses/holes |
| Cylindrical clustering | group coaxial cylinders by axis+radius | holes, shafts, fillets |
| Planar clustering | group coplanar faces by plane eq | base faces, sketch planes |
| Symmetry detection | inertia tensor eigen-analysis (`GProp`), mirror plane search | revolve axis, pattern detection, sketch frame |
| Loop/pocket finder | concave-edge connected components in AAG | subtractive features |
| Blend/fillet candidates | cyl/torus faces tangent to ≥2 faces | dress-up features |
| Convex hull / OBB | OBB via inertia axes | sketch plane orientation, framing |

### 9.3 Data flow

```
healed solid ──► AAG builder ──► AAG (in-memory graph + persisted JSON)
                                   │
                ┌──────────────────┼─────────────────────┐
                ▼                  ▼                       ▼
        face clusters        convexity loops         symmetry/axes
                └──────────────► Analysis Context ◄──────┘
                                   (single object handed to recognizers)
```

### 9.4 Mesh path (assumption A1 false / STL input)

If input is mesh: region-growing segmentation by curvature/normal → fit primitive surfaces (plane/cylinder/cone/sphere via RANSAC) → synthesize pseudo-B-Rep → then rejoin the B-Rep pipeline. This is a **separate, harder pipeline**; flagged out of MVP.

### 9.5 Risks / complexity

- Convexity classification edge cases (tangent/smooth edges, seams of cylinders) are subtle and bug-prone. **Medium-High.** Extensive unit tests against known solids required.
- Symmetry detection numerically sensitive → tolerance bands + voting.

---

## 10. Feature Recognition Pipeline

**Purpose:** label subsets of the AAG as manufacturing features (hole, pocket, slot, boss, fillet, chamfer, base-extrude, revolve, pattern) with confidence scores.

### 10.1 Hybrid strategy

```
                ┌─────────────────────────────────────────┐
   AAG + ctx ──►│ 1. RULE-BASED (deterministic, high conf) │──► high-confidence features
                │   topology+geometry pattern matchers      │
                └───────────────┬───────────────────────────┘
                                │ unexplained faces / ambiguity
                                ▼
                ┌─────────────────────────────────────────┐
                │ 2. ML RECOGNIZER (B-Rep GNN)             │──► probabilistic labels
                │   UV-Net / BRepNet / AAGNet-style         │
                └───────────────┬───────────────────────────┘
                                │ conflicts / decomposition ambiguity
                                ▼
                ┌─────────────────────────────────────────┐
                │ 3. LLM ARBITER (Claude/GPT, tool-use)    │──► ordering & disambiguation
                │   reasons over feature candidates + ctx   │
                └─────────────────────────────────────────┘
```

### 10.2 Rule-based matchers (examples, MVP core)

| Feature | Topological/geometric signature |
|---|---|
| **Through hole** | single cylindrical face, axis A, two circular edges on opposite planar faces, fully concave w.r.t. neighbors, no bottom | 
| **Blind hole** | cylindrical face + bottom (planar ⟂ axis, or conical for drill point) + one mouth circle, concave |
| **Counterbore/sink** | coaxial cylinder cluster, stepped radii, planar shoulder / conical transition |
| **Fillet** | cylindrical (constant-r) or toroidal (variable) face tangent (G1) to exactly two faces sharing the original edge; radius = cyl radius |
| **Chamfer** | narrow planar face between two faces, at angle, replacing a convex edge |
| **Rectangular pocket** | connected concave planar/perp faces forming a closed loop with a planar floor |
| **Boss/pad** | convex counterpart of pocket |
| **Base extrude** | largest prismatic volume: a planar face whose perpendicular sweep generates the bulk; constant cross-section along one axis |
| **Revolve** | rotational symmetry about an axis (from symmetry analysis); cross-section profile in a half-plane |
| **Linear/polar pattern** | N congruent feature instances with constant translation/rotation (cluster features by geometric signature, fit transform) |

Each matcher emits `FeatureCandidate {kind, faces[], params, confidence, evidence}`.

### 10.3 ML recognizer (Phase 2+)

- **Architecture:** B-Rep graph neural net (faces+edges as graph; UV-grid sampled per face as node features — UV-Net style). Output: per-face feature-class probabilities + instance grouping.
- **Training data:** synthetic — generate millions of parametric parts with our OWN forward DSL (we know ground-truth features), tessellate/export STEP, train net to invert. This is a major asset: our forward engine is a labeled-data factory.
- **Role:** proposes labels for faces the rule engine couldn't explain; resolves overlapping rule claims via probability.

### 10.4 Conflict resolution & confidence

- Multiple matchers may claim a face (a fillet edge also borders a pocket). Resolve via a **priority + verification** scheme: dress-up (fillet/chamfer) recognized and "removed" first conceptually so the underlying prismatic features are clean (see History Recon — feature suppression order).
- Confidence = f(rule strictness, geometric residual, ML prob, LLM agreement). Persisted per feature, shown in UI.

### 10.5 APIs / artifacts

```ts
interface FeatureCandidate {
  id: string; kind: FeatureKind; faceIds: string[];
  params: Record<string, number|string>;     // diameter, depth, radius, axis...
  confidence: number;                          // 0..1
  evidence: string[];                          // human-readable why
  consumes: string[];                          // faceIds explained
}
interface RecognitionResult { candidates: FeatureCandidate[]; unexplainedFaces: string[]; }
```

### 10.6 Risks / complexity

- **Feature interaction** (features that modify each other's faces) is the classical hard problem in AFR. Rule matchers degrade on interacting features → ML+LLM+verification compensate. **Very High complexity** — this is the research frontier and the core moat.
- ML needs the data factory + training infra (separate ML pipeline / GPU).

---

## 11. Sketch Recovery Pipeline

**Purpose:** for each profile-based feature (extrude/revolve/pocket), recover the 2D sketch plane and closed 2D profile (lines/arcs/circles) that generated it.

### 11.1 Algorithm (extrude case)

```
feature faces ──► identify extrusion direction d (from base-extrude analysis / face normals)
             ──► pick base face F (planar, normal ∥ d) as sketch plane P (origin+X+Y frame)
             ──► gather the loop edges of F (outer wire + inner wires = holes-in-profile)
             ──► project each 3D edge onto P:
                     line→segment, circle→circle, arc→arc, bspline→fit to arcs/lines or keep spline
             ──► order edges into closed loops (wire orientation from OCCT)
             ──► emit Sketch2D {plane:P, loops:[Curve2D[]]}
```

Revolve case: sketch plane is the half-plane containing the revolve axis; profile = section curve (intersect solid with that plane via `BRepAlgoAPI_Section`).

### 11.2 Curve simplification

- Recovered edges may be over-segmented (CAD export artifacts). Run a **curve fitting / merge pass**: collinear segments → one line; arc fragments with common center/radius → one arc; near-tangent chains → keep. Tolerance-driven, with deviation budget tracked.

### 11.3 Frame canonicalization

- Sketch plane frame chosen to be **human/deterministic**: origin at profile centroid or a recognizable corner; X axis aligned to longest edge or global axis if near-aligned. Stored so constraints and dimensions read naturally and regeneration is stable.

### 11.4 API / artifact

```ts
interface Sketch2D {
  id: string;
  plane: { origin:[number,number,number]; x:[number,number,number]; n:[number,number,number] };
  loops: Curve2D[][];     // [outer, ...inner]
  sourceFeatureId: string;
  fitError: number;       // max deviation of fit vs original edges (mm)
}
type Curve2D =
  | { kind:'line'; a:Vec2; b:Vec2 }
  | { kind:'arc'; c:Vec2; r:number; a0:number; a1:number; ccw:boolean }
  | { kind:'circle'; c:Vec2; r:number }
  | { kind:'spline'; ctrl:Vec2[]; deg:number; knots:number[] };
```

### 11.5 Risks

- Splines and freeform profiles: fitting to canonical primitives is lossy; keep spline fallback. Medium.
- Choosing the "right" base face when several are candidates (e.g., symmetric extrude) → pick lowest-Z / most-positive-area; verify later.

---

## 12. Constraint Reconstruction Pipeline

**Purpose:** turn a recovered `Sketch2D` (raw coordinates) into a **constrained, parametric** sketch: geometric constraints (coincident, horizontal, vertical, parallel, perpendicular, tangent, concentric, equal, symmetric) + dimensional constraints (length, radius, distance, angle), ideally fully-constrained.

### 12.1 Pipeline

```
Sketch2D ─► [Snap] cluster near-equal coords/angles/radii to canonical values (tol+rounding)
        ─► [Infer geometric constraints] pairwise predicate tests:
              endpoints within tol → coincident
              edge angle ≈ 0/90° → horizontal/vertical
              two lines equal angle → parallel; differ 90° → perpendicular
              line meets arc with matching tangent dir → tangent
              circles same center → concentric; equal radius/length → equal
              mirror match across axis → symmetric
        ─► [Build constraint graph] geometry = variables, constraints = equations
        ─► [DOF analysis] count DOF; if >0, propose dimensional constraints to lock
        ─► [Dimension extraction] choose a minimal, human-sensible dimension scheme
              (datum-based: from origin/edges; avoid redundant chains)
        ─► [Validate] feed to a 2D constraint solver; must converge to original within tol
```

### 12.2 Constraint solver

- **Reuse, don't build:** integrate **planegcs** (FreeCAD's geometric constraint solver, available compiled to WASM/JS) as the verification + live-edit solver. We *infer* constraints; planegcs *solves* them. Writing a robust 2D solver is a multi-year effort — explicitly out of scope.

### 12.3 Dimension scheme selection

- Many valid dimension sets exist. Heuristic preference: **datum/baseline dimensioning** from the sketch origin and principal edges, minimal count to remove all DOF, prefer dimensions that correspond to recognized round numbers (likely original design intent), expose as `Param`s.
- LLM assist (optional): given the constrained geometry + measured values, propose parameter names and which dimensions are "design drivers" vs derived.

### 12.4 API / artifact

```ts
interface ConstrainedSketch extends Sketch2D {
  geomConstraints: GeomConstraint[];     // {kind, entities[]}
  dimensions: Dimension[];               // {kind:'length'|'radius'|'distance'|'angle', entities[], value, paramName?}
  dof: number;                           // should be 0 when fully constrained
  solverResidual: number;                // planegcs convergence error
}
```

### 12.5 Risks / complexity

- Constraint inference is **ambiguous and combinatorial**; over-constraining causes conflicts, under-constraining leaves floppy sketches. Tolerance tuning is delicate. **High complexity.**
- Mitigation: always validate inferred constraints by solving and comparing to original coordinates; reject constraint sets that don't reproduce geometry.

---

## 13. CAD History Reconstruction Engine

**Purpose:** assemble recognized features + recovered sketches into an **ordered, dependency-correct feature tree** (the IR) that, when evaluated forward, reproduces the solid.

### 13.1 The core problem

Inverse history is ill-posed: ordering and feature choice are non-unique. We pick a **canonical, manufacturable, verifiable** ordering and prove it by regeneration.

### 13.2 Ordering heuristic (default)

```
1. Base/stock feature       : largest extrude or revolve (the bulk volume)
2. Additive features        : bosses/pads (fuse) attached to base
3. Subtractive features     : holes, pockets, slots (cut), ordered by dependency
                              (a feature on a face created by an earlier feature comes after it)
4. Patterns                 : replace N instances with one feature + pattern node
5. Dress-up LAST            : fillets, chamfers (must apply after the edges they round exist)
```

Dependency edges: feature B depends on feature A if B references a face/edge created or modified by A. Build a DAG, topologically sort, break ties with the heuristic above.

### 13.3 Feature suppression / progressive validation

```
build tree ─► evaluate incrementally:
   eval(base) → compare partial vs (original minus later-feature volumes? no—)
   strategy: SUBTRACTIVE PEELING during recognition:
     conceptually "fill" holes/pockets and "unround" fillets to recover the base stock,
     so base recognition sees a clean prismatic shape.
   then forward-build and verify the full tree (Section 15).
```

### 13.4 IR schema (the central data structure)

```ts
interface FeatureIR {
  version: 1;
  params: ParamDef[];                       // exposed parameters
  features: FeatureNode[];                  // topologically ordered
  rootOutputs: { name:string; featureId:string }[];
}
interface FeatureNode {
  id: string;
  kind: 'sketch'|'extrude'|'revolve'|'hole'|'pocket'|'boss'|'fillet'|'chamfer'|'pattern'|'boolean';
  inputs: string[];                          // referenced feature ids
  sketchRef?: string;                        // for profile features
  params: Record<string, number|string|ParamRef>;
  selectors?: Selector[];                    // for dress-up/holes: semantic refs
  confidence: number;
  verified?: { passed:boolean; deviation:number };
  provenance: { faceIds:string[]; recognizer:'rule'|'ml'|'llm' };
}
```

### 13.5 Data flow

```
RecognitionResult + Sketches + Constraints
        │
   [dependency builder] ──► feature DAG
        │
   [topo sort + heuristic] ──► ordered FeatureNode[]
        │
   [param lifter] hoist repeated/numeric values to Param defs, link ParamRefs
        │
   [IR assembler] ──► FeatureIR  ──► (to Code Gen + Verification)
```

### 13.6 Risks / complexity

- This is **the** hard integrative stage. Wrong ordering → verification fails → repair loop. Feature interaction makes dependency detection imperfect.
- **Very High complexity.** Expect heavy reliance on the verification+repair loop and LLM arbitration here.

---

## 14. Parametric Code Generation Engine

**Purpose:** serialize `FeatureIR` into clean, idiomatic, editable DSL (`.cad.ts`) — the user-facing deliverable.

### 14.1 Pipeline

```
FeatureIR ─► [param emission] const <name> = Param.number(...)
          ─► [sketch emission] sketch("plane", s => { ... constraints/dims ... })
          ─► [feature emission] one statement per FeatureNode, selectors resolved to semantic queries
          ─► [canonical printer] deterministic formatting, stable var names
          ─► [self-check] parse generated code back → IR; assert IR-equivalence
          ─► [type-check] run tsc/ts language service on output; assert no errors
          ─► emit .cad.ts
```

### 14.2 Quality requirements

- **Idempotent round-trip:** `print(parse(code)) === code`.
- **Readable:** meaningful names (`width`, `boltHoleDia`) via LLM naming pass over measured params; comments noting confidence < threshold (`// ⚠ recovered fillet, r≈4.97→5`).
- **No magic indices:** all references are semantic selectors.

### 14.3 LLM role (bounded)

- LLM proposes **names, comments, grouping, and structure** — never numeric geometry (those come from OCCT measurement). LLM output is constrained to a schema and validated by re-parse + type-check; if it breaks round-trip, discard and fall back to deterministic printer.

### 14.4 Risks

- LLM-introduced inconsistency → mitigated by deterministic fallback printer that always works; LLM is a polish layer, not the source of truth. Low-Medium (because of fallback).

---

## 15. Geometry Verification Engine

**Purpose:** prove a reconstruction is correct by regenerating it and geometrically comparing to the original, then driving auto-repair. **This is the product's spine — assumption A4.**

### 15.1 Comparison metrics (cheap → expensive)

```
T0  Bounding box delta            (fast reject)
T1  Volume delta |Vᵣ - Vₒ| / Vₒ   (BRepGProp)
T2  Surface area delta
T3  Center-of-mass / inertia delta (catches asymmetry)
T4  Boolean symmetric difference: vol(orig XOR recon) via Cut both ways + Fuse
        ── strongest solid metric; localizes WHERE they differ
T5  Hausdorff / two-sided point sampling between meshes (BRepExtrema_DistShapeShape
        on sampled regions) → deviation heatmap for UI
```

Acceptance: configurable tolerance, e.g. `volErr < 0.1%` AND `symDiffVol < ε·Vₒ` AND `maxDeviation < tol_mm`.

### 15.2 Verification + auto-repair loop

```
                ┌────────────────────────────────────────────┐
   FeatureIR ──►│ regenerate (CAD runtime, native OCCT)        │
                └───────────────┬────────────────────────────┘
                                ▼
                        compute metrics T0..T5
                                │
                 pass? ── yes ──► ACCEPT (persist, status succeeded)
                   │ no
                   ▼
        [localize] symmetric-difference solid → which region/face is wrong
                   │
        [diagnose] map wrong region → responsible feature(s) in IR
                   │
        [repair strategies, tried in order]:
           R1 param nudge: snap radius/dia/depth to better-fit value (numeric optimize)
           R2 reorder: swap dependent features
           R3 reclassify: hole↔pocket, fillet↔chamfer (next-best recognition candidate)
           R4 re-sketch: re-run sketch recovery with tighter fit / different base face
           R5 LLM arbiter: feed deviation report + candidates → propose structural fix
                   │
        re-evaluate ──► loop (max N iterations / wall-clock budget)
                   │
        exhausted ──► partial accept: mark unverified features, deliver with warnings
```

### 15.3 Numeric repair (R1)

- For continuous params (radii, depths, positions), treat verification deviation as an objective and run a bounded local optimizer (Nelder-Mead / coordinate descent) over the suspect params to minimize `symDiffVol`. Cheap and high-yield (recovered values are often off by tessellation/rounding noise).

### 15.4 API / artifact

```ts
interface VerificationReport {
  passed: boolean;
  volErr: number; areaErr: number; symDiffVol: number; maxDeviation: number;
  deviationRegions: { bbox:AABB; magnitude:number; featureId?:string }[];
  iterations: { n:number; strategy:string; before:number; after:number }[];
}
```

### 15.5 Risks / complexity

- Symmetric-difference booleans on complex solids can be slow/fragile (OCCT BOP robustness). Budget time + fallback to mesh Hausdorff when BOP fails. **High complexity** but **highest value** — invest here.

---

## 16. AI Agent Architecture

**Purpose:** orchestrate LLMs (Claude/GPT, later fine-tuned) as bounded tools within the pipeline — for disambiguation, ordering arbitration, naming, and repair reasoning. **Never as the geometry source of truth (A5).**

### 16.1 Where AI is used (and not)

| Used | NOT used |
|---|---|
| Feature decomposition arbitration (conflicting candidates) | Computing dimensions/volumes (OCCT only) |
| History ordering when DAG is ambiguous | Booleans/tessellation |
| Parameter naming + design-intent grouping | Final geometric acceptance (verification engine) |
| Repair strategy suggestion from deviation report | Producing raw geometry |
| Natural-language editing ("make all holes 8mm") | — |

### 16.2 Tool-use loop

```
ai-orchestrator(context) → LLM with TOOLS:
   measure(faceIds)            -> exact OCCT measurements (ground truth)
   listCandidates(featureId)   -> alternative recognitions
   regenerateAndVerify(irPatch)-> applies patch, returns VerificationReport
   queryGeometry(predicate)    -> topological/geometric query
LLM proposes IR patch → tool regenerateAndVerify → report fed back → iterate (bounded)
Accept only patches that IMPROVE verification metrics. AI cannot override a failing verify.
```

### 16.3 Grounding & anti-hallucination

- LLM only sees **structured, measured facts** (AAG summaries, candidate lists, deviation reports), never asked to invent numbers.
- All LLM outputs are **schema-constrained** (tool/function calling with JSON schema) and **validated by execution** (regenerate+verify). Unvalidated suggestions are discarded.
- Provider abstraction: `LlmProvider` interface; route by task (cheap model for naming, strong model for arbitration); cache by prompt hash.

### 16.4 Fine-tuning track (future)

- Distill the rule+verification engine's accepted reconstructions into a dataset (STEP → IR). Fine-tune a model to propose IR directly, used as a *proposal* still gated by verification. Our forward DSL + synthetic generator is the data engine.

### 16.5 Risks

- Latency/cost of LLM in the hot loop → bound iterations, cache, prefer deterministic stages; LLM only on ambiguity. Medium.
- Determinism: LLM nondeterminism is contained because every suggestion must pass verification. Low risk to correctness, medium to reproducibility (log seeds/prompts).

---

## 17. Database Design (PostgreSQL)

**Purpose:** persist users, projects, documents, jobs, and the full reconstruction IR + features + verification provenance.

### 17.1 Schema (DDL excerpt)

```sql
-- Identity & tenancy
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext UNIQUE NOT NULL,
  password_hash text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE orgs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL, plan text NOT NULL DEFAULT 'free'
);
CREATE TABLE memberships (
  org_id uuid REFERENCES orgs(id), user_id uuid REFERENCES users(id),
  role text NOT NULL CHECK (role IN ('owner','admin','member','viewer')),
  PRIMARY KEY (org_id, user_id)
);

-- Projects & documents
CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid REFERENCES orgs(id) NOT NULL,
  name text NOT NULL,
  visibility text NOT NULL DEFAULT 'private',
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE documents (             -- the editable DSL source (versioned)
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES projects(id) NOT NULL,
  rev int NOT NULL,
  source text NOT NULL,              -- .cad.ts text (source of truth)
  ir jsonb,                          -- parsed FeatureIR cache
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(project_id, rev)
);

-- Source assets (uploaded STEP, exports)
CREATE TABLE assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES projects(id) NOT NULL,
  kind text NOT NULL CHECK (kind IN ('step_in','brep','stl_in','stl_out','step_out','render','mesh')),
  s3_key text NOT NULL, bytes bigint, sha256 text,
  meta jsonb, created_at timestamptz NOT NULL DEFAULT now()
);

-- Reverse-engineering jobs
CREATE TABLE jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES projects(id) NOT NULL,
  type text NOT NULL CHECK (type IN ('reverse','forward','export','verify')),
  status text NOT NULL CHECK (status IN ('queued','running','verifying','repairing','succeeded','failed')),
  input_asset uuid REFERENCES assets(id),
  stage text, progress real DEFAULT 0,
  error jsonb,
  started_at timestamptz, finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON jobs (project_id, status);

-- Reconstruction results
CREATE TABLE reconstructions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid REFERENCES jobs(id) NOT NULL,
  component_id text NOT NULL,         -- per solid in assembly
  ir jsonb NOT NULL,                  -- FeatureIR
  generated_source text,              -- emitted DSL
  unit_scale real NOT NULL DEFAULT 1,
  verification jsonb NOT NULL,        -- VerificationReport
  deviation real,                     -- headline metric
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON reconstructions (job_id);

-- Per-feature provenance (queryable; mirrors ir.features for analytics/UI)
CREATE TABLE features (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reconstruction_id uuid REFERENCES reconstructions(id) NOT NULL,
  feature_id text NOT NULL,           -- matches FeatureNode.id
  kind text NOT NULL,
  params jsonb NOT NULL,
  confidence real NOT NULL,
  recognizer text NOT NULL,           -- rule|ml|llm
  verified bool, deviation real,
  face_ids text[] NOT NULL
);
CREATE INDEX ON features (reconstruction_id, kind);

-- Analysis artifacts (AAG etc.) kept in S3, pointer here
CREATE TABLE analysis_artifacts (
  job_id uuid REFERENCES jobs(id), kind text, s3_key text,
  PRIMARY KEY (job_id, kind)
);
```

### 17.2 Design notes

- **IR stored as JSONB** (flexible, evolving schema) + a flattened `features` table for queries/analytics/UI without parsing JSON.
- Documents are **append-only revisions** (`rev`) → history/undo, collab base.
- Large binaries (STEP/BREP/mesh/AAG) never in PG → S3 with pointers.
- Multi-tenant via `org_id`; enforce row-level access in the API (or Postgres RLS).

### 17.3 Scalability

- Hot tables: `jobs`, `documents`. Partition `jobs` by month if volume grows. JSONB GIN indexes on `ir` only if we query into it (usually we query `features` instead).

---

## 18. File Storage Design (S3-compatible)

**Purpose:** durable storage for all binary artifacts with a clean key scheme and lifecycle policy.

### 18.1 Key scheme

```
org/{orgId}/proj/{projId}/uploads/{assetId}.step
org/{orgId}/proj/{projId}/brep/{componentId}.brep
org/{orgId}/proj/{projId}/jobs/{jobId}/aag.json
org/{orgId}/proj/{projId}/jobs/{jobId}/stage-{name}.json
org/{orgId}/proj/{projId}/meshes/{hash}.bin          # tessellation cache (content-addressed)
org/{orgId}/proj/{projId}/exports/{assetId}.step
```

### 18.2 Access pattern

- Browser uploads/downloads via **presigned URLs** (gateway never proxies bytes).
- Content-addressed mesh cache (`{hash}.bin`) shared across regenerations → CDN-cacheable.
- Lifecycle: stage artifacts expire (e.g. 30d) unless reconstruction succeeded; source STEP + final IR/exports retained per plan.

### 18.3 Risks

- Presigned URL scope/expiry must be tight (per-key, short TTL, method-limited). Security-sensitive.

---

## 19. Export Pipeline

**Purpose:** produce STEP (exact) and STL (mesh) from the current DSL/IR for download.

### 19.1 Flow

```
DSL source ─► CAD runtime (native OCCT) eval ─► OCCT solid
   ├─ STEP: STEPControl_Writer (set unit context back to original or mm), Transfer, Write
   ├─ STL : BRepMesh_IncrementalMesh(deflection) → StlAPI_Writer (binary)
   └─ BREP: BRepTools::Write (internal/debug)
   ─► upload to S3 ─► presigned download URL (returned to client)
```

- Export runs server-side (native OCCT) for fidelity/perf; large parts don't tax the browser.
- STEP export honors original units (A7): convert mm → original on write if requested.

### 19.2 Risks

- STEP writer config (schema AP214 vs AP242, units, names) affects downstream tool compatibility. Test against Fusion/FreeCAD/SolidWorks import. Medium.

---

## 20. Performance Optimization Strategy

| Layer | Technique |
|---|---|
| WASM load | Trimmed OCCT build, brotli, streaming compile, IndexedDB cache of compiled module, lazy-load worker on first geometry |
| Live edit | IR node hashing + memoized kernel cache → recompute only changed subgraph; debounce; tessellate in worker |
| Tessellation | Adaptive deflection (coarse on drag, refine on idle); reuse meshes by content hash; transferable ArrayBuffers (no copy) to main thread |
| RE workers | Native OCCT (5–20× WASM); per-stage caching keyed by input hash; checkpoint IR for resume |
| Verification | Cheap metrics first (bbox/volume) as fast-reject before expensive booleans/Hausdorff |
| Booleans | Prefer simplest op; pre-validate inputs (BRepCheck) to avoid BOP failures; timeout + fallback |
| Backend | Queue priorities (interactive verify > batch RE); autoscale worker fleet on queue depth |
| DB | flattened `features` table avoids JSONB scans; indexes on hot query paths |
| Network | presigned direct S3 I/O; mesh CDN; WS for progress instead of polling |

---

## 21. Security Strategy

| Surface | Control |
|---|---|
| Auth | JWT access + rotating refresh (httpOnly, SameSite); optional SSO/OIDC for orgs |
| AuthZ | org-scoped RBAC; Postgres RLS or API-layer guards on every resource |
| **User code execution** | DSL runs in **sandbox**: browser Web Worker (no DOM/network in worker scope), Node `vm` with frozen globals, NO `require`/`fs`/`process`/`net`. CPU + wall-clock + memory caps. This is the #1 risk: we execute user/LLM-generated TS. |
| Native OCCT | subprocess isolation; treat STEP as untrusted input (parser hardening, size/complexity limits, timeouts) |
| File upload | content-type + magic-byte validation; size caps; AV scan optional; presigned PUT scoped to single key |
| Secrets | KMS/secret manager; no provider keys in client; LLM calls server-side only |
| Multi-tenant isolation | per-org S3 prefixes + IAM-scoped credentials; never a shared bucket key in client |
| Rate limiting / quotas | per-org job quotas; LLM spend caps; abuse detection on heavy RE jobs |
| Supply chain | pin deps, SBOM, audit OCCT/emscripten builds reproducibly |

### 21.1 Why sandboxing is existential

We run arbitrary TypeScript generated by users AND LLMs. A naive `eval` on the server is an RCE. **All execution must be in a locked-down context with no host capabilities.** For server-side eval prefer a separate hardened subprocess (or microVM like Firecracker for paranoid isolation) over in-process `vm` (which is escapable). High priority, design-time, non-negotiable.

---

## 22. Multi-user Collaboration Strategy

**Phased — not MVP.**

| Phase | Capability | Mechanism |
|---|---|---|
| P1 | Single editor, project sharing (read links), revision history | `documents.rev` append-only |
| P2 | Async multiplayer (last-write-wins per doc, presence) | WS presence, optimistic locking on `rev` |
| P3 | Real-time co-editing of DSL text | **CRDT (Yjs)** on the Monaco buffer + WS provider; IR derived from converged text |
| P3+ | Shared viewport cursors, comments anchored to faces/features | feature-id-anchored annotations table |

- Geometry is derived from text, so collaboration is fundamentally **text collaboration** (Yjs) + deterministic regeneration — much simpler than collaborative B-Rep editing.
- Comments/annotations anchor to **persistent feature/face IDs**, not coordinates.

---

## 23. MVP Scope

**Goal:** prove the verified inverse loop on the part class that pays off first.

### In scope (MVP)
- Single-solid **prismatic + simple revolved** mechanical parts (STEP AP203/214).
- STEP import + healing + AAG analysis.
- Recognize: **base extrude, through/blind holes, simple rectangular pockets, constant-radius fillets, chamfers, linear/polar patterns**.
- Sketch recovery for the base extrude profile (lines/arcs/circles).
- Constraint reconstruction with **planegcs**; datum dimensioning; expose Params.
- History IR + DSL code generation (deterministic printer; LLM naming optional).
- **Verification engine** (volume + symmetric-diff + Hausdorff) with R1 numeric repair + R3 reclassify.
- Live forward editing in browser (WASM), param sliders, regenerate.
- Export STEP + STL.
- Auth, projects, single-user, job progress UI, confidence + deviation badges.

### Out of scope (MVP)
- Assemblies, freeform/NURBS surface RE, mesh/STL input RE, full ML recognizer, real-time collab, full constraint inference beyond core predicates, draft/shell/sweep/loft recognition.

### MVP acceptance criterion
> For a curated test set of N machined parts, ≥80% reconstruct to `volErr < 0.5%` and `maxDeviation < 0.1mm`, producing editable DSL whose param edits regenerate valid geometry.

---

## 24. Phase-by-Phase Roadmap

| Phase | Duration* | Deliverable | Key risk retired |
|---|---|---|---|
| **0. Foundations** | 4–6 wk | OCCT WASM + native addon building in CI; Vite/R3F/Monaco shell; forward DSL eval of box/cylinder/boolean rendered live; memory-arena | Build/devops + kernel viability |
| **1. Forward CAD core** | 6–8 wk | Full forward runtime (extrude/revolve/hole/fillet/chamfer/pattern), IR, canonical printer, params, export STEP/STL | DSL↔IR round-trip, topological naming v1 |
| **2. STEP import + analysis** | 6–8 wk | Import/heal pipeline, AAG builder, geometry query service, metrics | Dirty-STEP robustness, convexity correctness |
| **3. Recognition (rule-based)** | 8–10 wk | Holes/pockets/fillets/chamfers/base-extrude/patterns matchers + confidence | AFR feasibility on real parts |
| **4. Sketch + constraint recovery** | 8–10 wk | Sketch2D recovery, planegcs integration, constraint inference, dimensioning | Constraint ambiguity |
| **5. History recon + code gen** | 6–8 wk | DAG ordering, IR assembly, DSL emission end-to-end | Ordering correctness |
| **6. Verification + repair loop** | 8–10 wk | Metrics T0–T5, auto-repair R1/R3, deviation UI | **Closing the loop = MVP done** |
| **7. AI orchestration** | 6–8 wk | LLM arbitration/naming/repair as bounded tools | Hallucination containment |
| **8. Hardening + accounts** | 6–8 wk | Auth, quotas, sandbox hardening, job infra, observability | Security, prod readiness |
| **9. ML recognizer + data factory** | ongoing | Synthetic data gen, B-Rep GNN, fine-tune track | Scaling recognition coverage |
| **10. Assemblies / freeform / collab** | ongoing | Multi-solid, NURBS RE, Yjs co-edit | Market expansion |

*Estimates assume a small senior team (Section 25); serial-ish but phases 2/3/4 can overlap with parallel staffing. **MVP = phases 0–6 + minimal 8** ≈ 9–12 months.*

---

## 25. Team Requirements

| Role | Count (MVP) | Focus |
|---|---|---|
| CAD/geometry engineer (OCCT, C++) | 1–2 | kernel integration, analysis, recognition, verification booleans |
| Algorithms engineer (comp-geo) | 1 | AAG, sketch/constraint recovery, history ordering |
| Full-stack/frontend (React/R3F/TS) | 1–2 | editor, viewport, history UI, runtime worker |
| Backend/infra (Node/PG/queues/devops) | 1 | API, jobs, storage, CI for OCCT builds, security |
| ML engineer | 0 → 1 (Phase 9) | data factory, B-Rep GNN, fine-tuning |
| Product/PM-eng lead (you/CTO) | 1 | scope discipline, test corpus, acceptance gates |

**Minimum viable founding team: 3–4 strong generalists with one true OCCT/geometry specialist.** The OCCT/geometry specialist is the non-negotiable hire — without it this fails.

---

## 26. Cost Estimates (order-of-magnitude)

> Engineering-time dominated; infra is small until scale. Numbers are rough planning figures, region-dependent.

| Item | MVP (≈12 mo) |
|---|---|
| Team (4 senior eng, fully loaded) | the dominant cost — model at your local senior-eng rate × 4 × 12mo |
| LLM API (dev + bounded prod usage) | low–moderate; capped per job; cache aggressively |
| Compute (RE worker fleet, GPU only at Phase 9) | modest; CPU-bound autoscaling workers; GPU rental only for ML training bursts |
| Storage/CDN (S3 + egress) | small at SMB scale (STEP/mesh are KB–MB) |
| Postgres/Redis (managed) | small |
| CI (OCCT/WASM builds are heavy) | moderate; cache build layers |

**Cost driver = senior engineering headcount, not infrastructure.** Infra stays cheap until thousands of concurrent heavy jobs. Budget conservatively for the geometry specialist's time — recognition/verification is where months go.

---

## 27. Technical Risks (ranked)

| # | Risk | Severity | Mitigation |
|---|---|---|---|
| 1 | **Feature recognition on interacting features** is the unsolved-in-general problem | Critical | Hybrid rule+ML+LLM; verification-gated; scope part classes; the moat is here |
| 2 | **Verification booleans (OCCT BOP) fragile/slow** on complex solids | High | cheap-metrics-first; input healing; timeouts; mesh-Hausdorff fallback |
| 3 | **Topological naming** breaks selectors on regen | High | geometric-signature persistent IDs + verification fallback |
| 4 | **Constraint inference ambiguity** (over/under-constrain) | High | solve-and-compare validation; planegcs; conservative predicates |
| 5 | **Server-side execution of generated TS = RCE** | Critical (security) | hardened sandbox/microVM, no host caps, resource limits |
| 6 | **OCCT WASM size / cold start** hurts UX | Medium | trim build, cache, stream, native backend for heavy work |
| 7 | **Native OCCT crashes** take down workers | Medium | subprocess/gRPC isolation, graceful job failure |
| 8 | **LLM hallucination** corrupts output | Medium | grounding + schema + verification gate; AI never authoritative |
| 9 | **History ordering non-uniqueness** → verify failures | High | canonical heuristic + repair loop + LLM arbiter |
| 10 | **Dirty real-world STEP** | Medium | robust healing + visible HealingReport + reject path |
| 11 | **Scope creep** (assemblies/freeform too early) | High | strict MVP gate (Section 23) |

---

## 28. Competitive Comparison Against ForgeCAD

| Dimension | ForgeCAD | This platform |
|---|---|---|
| Direction | **Forward** CAD-as-code (code → geometry) | **Inverse** + forward (geometry → editable code → geometry) |
| Core problem | Well-posed (deterministic eval) | Ill-posed (inverse history) — harder, defensible |
| Kernel | Proprietary (OCCT-class; `occt/manifold/truck` backends referenced) | OCCT (reused), same class |
| Editing model | Code-first, params, assemblies, constraints | Same code-first model + recovered editable history from existing parts |
| Verification | Forward validation (run/inspect) | **Closed inverse verification loop** (regen + geometric diff + auto-repair) — unique |
| AI posture | Agent skills author/grade forward models | AI orchestrates *reconstruction* + repair, grounded in OCCT measurement |
| Moat | Polished forward product, browser workbench, ecosystem | RE accuracy + verification + recognition data factory |
| Maturity | Shipping product, broad API (sketch/SDF/sheet-metal/assembly) | Greenfield; must reach parity on forward core before RE shines |
| Risk | Lower (forward is tractable) | Higher (RE research frontier), higher ceiling/defensibility |

**Strategic read:** we must build a *credible forward CAD-as-code core* (phases 0–1) just to have the regeneration target for verification — i.e., we get a ForgeCAD-like product as a *byproduct*. The differentiator and moat is the **verified reverse pipeline + recognition data factory**, which ForgeCAD does not target. Do not try to out-breadth ForgeCAD's forward API early; win on RE depth.

---

## 29. Long-Term Vision

1. **From part to process.** Recover not just geometry but **manufacturing intent**: feature → process (drill/mill/turn), tolerances, GD&T, machinability flags. RE that outputs a machining plan, not just a model.
2. **Recognition data flywheel.** Every verified reconstruction (STEP→IR) becomes training data. The forward DSL is a synthetic-data factory. Over time a fine-tuned model proposes whole histories, still verification-gated — accuracy compounds with usage.
3. **Mesh & scan RE.** Extend from clean STEP to STL/3D-scan/point-cloud input (segmentation → primitive fit → parametric history). Opens reverse engineering of physical parts.
4. **Assemblies & kinematics.** Recover multi-body assemblies, joints, mates, and motion — inverse of ForgeCAD's assembly model.
5. **Design intent & edit-by-intent.** Natural-language edits grounded in the recovered parametric model ("increase wall thickness, keep bolt pattern"), verified automatically.
6. **Interoperability hub.** Be the trustworthy bridge: any CAD/STEP/mesh in → clean editable parametric model out → any format out, with a correctness guarantee competitors can't match.
7. **The guarantee as the brand.** "Reconstructed and verified to X tolerance" — turn the verification engine from an internal gate into the externally trusted product promise.

---

### Appendix A — End-to-end event flow (single reverse job)

```
client: presign upload → PUT step → POST /jobs{reverse}
api: insert jobs(queued) → enqueue → 202 {jobId} ; client WS subscribe job:<id>
worker:
  [import]      heal+index           → WS stage(import,10%)   → assets(brep), metrics
  [analysis]    AAG + clusters        → WS stage(analysis,25%) → aag.json
  [recognize]   candidates            → WS feature(...) ×k     → features(draft)
  [sketch]      Sketch2D per profile  → WS stage(sketch,55%)
  [constrain]   planegcs validate     → WS stage(constrain,65%)
  [history]     DAG → ordered IR      → WS stage(history,75%)
  [codegen]     IR → DSL (+typecheck) → WS stage(codegen,80%)
  [verify]      regen+diff            → WS verify(iter,dev) loop
                 fail → repair → re-verify
  [done]        persist reconstruction+features → jobs(succeeded) → WS done{dev}
client: GET /history → render tree+DSL → live edit → export
```

### Appendix B — Key invariants (test these relentlessly)

```
INV1  print(parse(code)) === code                          (DSL round-trip)
INV2  parse(print(ir)) ≅ ir                                (IR round-trip)
INV3  eval(ir) on WASM ≅ eval(ir) on native (within tol)   (kernel parity)
INV4  accepted reconstruction ⇒ verification.passed         (no unverified output)
INV5  every emitted selector resolves on regenerated geom   (naming stability)
INV6  no user/LLM code escapes the sandbox                  (security)
INV7  all units mm internally; export round-trips units     (no unit drift)
```
