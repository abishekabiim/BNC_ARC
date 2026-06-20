# ForgeCAD V2 — Master Architecture Document

**Version:** 2.0  
**Status:** Authoritative — do not implement features that contradict this document without updating it first.

---

## 1. Design Principles

1. **Layered, not flat.** Every subsystem talks only to the layer directly below it. The UI never calls OCCT. The feature engine never calls Three.js.
2. **Backward compatible always.** Existing single-body DSL scripts must run unchanged through every future version. The multi-body and feature-tree paths are opt-in.
3. **No eval of user geometry.** `new Function()` is only acceptable for the legacy DSL path. All new FeatureNode execution is a typed interpreter — no string eval.
4. **Kernel is a black box.** Nothing outside `kernel/` knows about `TopoDS_Shape`, OCCT types, or WASM. The `CadKernel<H>` interface is the only contract.
5. **Topology references are first-class.** `TopoName` (Layer-2) and OCCT history (Layer-1) are mandatory for every operation that changes faces. No feature may store a raw ordinal.
6. **JSON-serializable document.** `FeatureDocument` must round-trip through `JSON.stringify / JSON.parse` with no shape handles. Shape handles are rebuilt on load.

---

## 2. Module Map

```
src/
├── cad/
│   ├── kernel/
│   │   ├── types.ts              CadKernel<H> interface — the only kernel contract
│   │   ├── opencascade-kernel.ts OpenCascadeKernel implements CadKernel<TopoDS_Shape>
│   │   └── occt/
│   │       ├── ops.ts            All raw OCCT B-Rep operations
│   │       └── load-browser.ts   WASM loader
│   │
│   ├── topology/
│   │   ├── types.ts              TopologyMap, FaceRecord, EdgeRecord, TopoName, EntityRef
│   │   ├── topo-naming.ts        Layer-2: assignStableIds, resolveRef, topoNameFrom*
│   │   ├── topo-history.ts       Layer-1: BRepTools_History wrapper (FUTURE — Phase 1)
│   │   └── picker.ts             resolveFaceHit, resolveEdgeHit, isStale
│   │
│   ├── feature/                  (NEW — Phase 1)
│   │   ├── types.ts              FeatureNode union, all feature interfaces
│   │   ├── tree.ts               FeatureTree, BodyStore
│   │   ├── engine.ts             FeatureEngine: rebuild(), regenFrom(), mutate()
│   │   ├── deps.ts               buildDependencyGraph(), downstream()
│   │   ├── history.ts            FeatureHistory undo/redo stack
│   │   ├── persistence.ts        FeatureDocument JSON, v1→v2 migration
│   │   └── executors/
│   │       ├── sketch.ts
│   │       ├── extrude.ts
│   │       ├── revolve.ts
│   │       ├── hole.ts
│   │       ├── fillet.ts
│   │       ├── chamfer.ts
│   │       ├── shell.ts
│   │       ├── pattern.ts
│   │       ├── mirror.ts
│   │       └── boolean.ts
│   │
│   ├── assembly/                 (FUTURE — Phase 3)
│   │   ├── types.ts              AssemblyNode, MateConstraint
│   │   ├── tree.ts               AssemblyTree
│   │   └── solver.ts             3D mate constraint solver
│   │
│   ├── sketch/
│   │   ├── solver.ts             Constraint solver (keep as-is)
│   │   └── types.ts              SketchSegment, SketchConstraint
│   │
│   ├── regen/
│   │   ├── engine.ts             Legacy DSL step engine (keep — backward compat)
│   │   └── types.ts              StepRecord, RegenResult
│   │
│   ├── generators/               (NEW — Phase 1 quick wins)
│   │   ├── gear.ts               Involute gear (spur, helical)
│   │   └── thread.ts             Helix thread profile
│   │
│   ├── dsl.ts                    CadNode IR, Shape, MultiBody, createDslScope
│   ├── evaluate.ts               build() tree walker, multi-body path
│   ├── executor.ts               runScript() — legacy DSL entry point
│   ├── params.ts                 ParamRegistry, ParamDef
│   ├── feature-parser.ts         Display-only DSL text parser (keep)
│   └── validator.ts              DSL pre-flight validation
│
├── reconstruct/                  Reverse CAD pipeline
│   ├── index.ts                  Public API
│   ├── step-reader.ts            OCCT STEP import + ShapeFix (keep)
│   ├── face-analyzer.ts          Surface classification (extend)
│   ├── detectors/                (REWRITE — Phase 2)
│   │   ├── hole-detector.ts
│   │   ├── fillet-detector.ts
│   │   ├── chamfer-detector.ts
│   │   ├── extrude-detector.ts
│   │   ├── revolve-detector.ts
│   │   └── pattern-detector.ts
│   ├── sketch-builder.ts         Face boundary → SketchDef (NEW)
│   ├── feature-node-generator.ts Detections → FeatureNode[] (NEW, replaces dsl-generator.ts)
│   └── types.ts                  Feature union, ClassifiedFace
│
└── lib/
    ├── settings.ts
    └── zip.ts
```

---

## 3. Multi-Body Architecture

### Problem
`executor.ts:117` hard-enforces `result instanceof Shape`. This is the single ceiling blocking every serious use case: assemblies, BOM, named body export, multi-body booleans.

### Solution
`MultiBody` is a first-class return type from `runScript()`. It holds an ordered array of `NamedBody`, each with a name, optional color, and its own `CadNode` subtree. The `CadNode` IR itself does NOT change — each body's node is a standard single-body CadNode tree.

### Data Flow
```
runScript(code) returns RunResult { node, paramDefs, multiBody }
  │
  ├─ multiBody === null → existing single-body path (unchanged)
  │
  └─ multiBody !== null → MultiBodyResult { bodies: NamedBody[] }
       each NamedBody.node is built independently via build(node, kernel)
       merged union built for topology picking
       each body exported as separate STEP entity
```

### Key Types
```typescript
// In dsl.ts
interface NamedBody { name: string; color?: string; node: CadNode }
class MultiBody { constructor(readonly bodies: NamedBody[]) {} }

// In executor.ts
interface RunResult {
  node:      CadNode;           // single-body node OR union of all multi-body nodes
  paramDefs: ParamDef[];
  multiBody: MultiBodyResult | null;
}
interface MultiBodyResult {
  bodies: Array<{ name: string; color?: string; node: CadNode }>;
}

// In kernel/types.ts
interface MultiBodyMeshResult {
  bodies: Array<{ name: string; color?: string; mesh: MeshResult }>;
  merged: MeshResult;           // union for raycasting / topology
}
```

### DSL surface
```typescript
// New scope functions
body(name: string, shape: Shape, color?: string): MultiBody
assembly(...parts: Array<MultiBody | Shape>): MultiBody

// Example
assembly(
  body("Motor",  cylinder(80, 40).color("#8a909a")),
  body("Frame",  box(200, 100, 50).color("#4a90d9")),
  body("Wheel",  cylinder(20, 30).translate(0, 0, 60))
)
```

### Backward Compatibility Rules
1. A script that returns `Shape` follows the existing code path with zero changes.
2. `RunResult.node` is always populated — for MultiBody it is the union of all bodies, enabling existing topology/picking code to work unchanged.
3. `multiBody === null` in all legacy results.

---

## 4. Feature Tree Architecture

### Core Principle
Features are **structured data** (FeatureNode), not code strings. The feature engine is a typed interpreter, not `new Function()`.

### FeatureNode Union
Every FeatureNode has the `FeatureBase` fields:
```
id, name, suppressed, params: FeatureParam[], error: string | null
```
Plus kind-specific fields. Full interfaces in `feature/types.ts`.

### Feature Kinds (complete list)
| Kind | Inputs | Outputs | OCCT API |
|---|---|---|---|
| sketch | plane ref, segments, constraints | SketchDef | — |
| extrude | sketchId, depth, operation, bodyId | body shape | BRepPrimAPI_MakePrism |
| revolve | sketchId, axisRef, angle, operation | body shape | BRepPrimAPI_MakeRevol |
| hole | faceRef, type, diameter, depth | cut body | BRepFeat_MakeCylindricalHole |
| fillet | bodyId, edgeRefs[], radius | modified body | BRepFilletAPI_MakeFillet |
| chamfer | bodyId, edgeRefs[], distance | modified body | BRepFilletAPI_MakeChamfer |
| shell | bodyId, openFaces[], thickness | modified body | BRepOffsetAPI_MakeThickSolid |
| pattern | sourceIds[], type, count, spacing | array of bodies | BRepBuilderAPI_Transform |
| mirror | sourceIds[], planeRef | mirrored bodies | BRepBuilderAPI_Transform |
| boolean | bodyA, bodyB, operation | merged body | BRepAlgoAPI_Fuse/Cut/Common |
| primitive | params (w/d/h or r/h) | new body | BRepPrimAPI_MakeBox/Cylinder/Sphere |

### Regeneration Order
1. Walk `FeatureTree.features` in array order (user-controlled sequence)
2. Skip suppressed features
3. Respect rollback bar — features after it are skipped
4. Each executor receives `(node: FeatureNode, bodyStore: BodyStore, kernel: CadKernel<H>) => void`
5. On success: update BodyStore, assign new TopologyMap, run `assignStableIds()`
6. On failure: mark `node.error`, propagate to downstream dependents

### Dependency Graph Rules
- `sketchId` reference → the sketch FeatureNode must precede this node
- `bodyId` reference → the body must exist in BodyStore at execution time
- `edgeRefs / faceRef` → the body referenced must have been built in a prior step
- Circular references are a hard validation error — reject at tree construction time

### Undo/Redo Strategy
- `FeatureHistory` stores `FeatureDocument` snapshots (not shape handles — those are rebuilt)
- `structuredClone()` is acceptable for up to ~200 features; beyond that, switch to structural sharing
- Shape handles are NOT stored in history — they are always recomputed on undo/redo
- Limit: 100 history entries

---

## 5. Topological Naming Strategy

### Two Layers, Two Purposes

| Layer | Mechanism | Survives | Breaks on | Status |
|---|---|---|---|---|
| Layer-2 | Content-addressed face signature (FNV-1a of geometry + adjacency) | Dimension changes | Topology changes (add/remove face) | ✅ Implemented |
| Layer-1 | OCCT `BRepTools_History` propagation | Topology changes | Nothing (it's the ground truth) | ⏳ Phase 1 |

### Layer-1 Implementation Plan
```
Trigger: every operation in OcctOps that changes topology
         (fillet, chamfer, boolean, hole, extrude, revolve, pattern)

For each operation:
  1. Before: collect TopoDS_Face set from input shape (HashCode map)
  2. Run operation → output shape
  3. BRepTools_History.Generated(oldFace)  → new faces born from this face
  4. BRepTools_History.Modified(oldFace)   → same face, trimmed/extended
  5. BRepTools_History.IsDeleted(oldFace)  → face consumed (fillet eats two planes)

Store as: Map<string (old stableId), string[] (new stableIds)>
This map is returned alongside the new TopologyMap from toMesh().
The FeatureEngine uses it to update stored TopoName refs in downstream features.
```

### Reference Resolution Priority
```
1. Layer-1 history propagation   (exact, topology-change-safe)
2. Layer-2 stableId match        (exact, dimension-change-safe)
3. Geometric proximity fallback  (approximate, for UI warning only)
4. Null → "re-select" warning    (last resort)
```

---

## 6. Reverse CAD Roadmap

### Phase 1 (Months 1–3): Prismatic Parts
Target: Any prismatic machined part (box body with holes, bosses, fillets, chamfers)

Detection order (strict — later detectors depend on earlier results):
```
1. Base shape         → bounding box / convex hull
2. Planar faces       → group coplanar adjacent faces → sketch profile candidates
3. Cylindrical faces  → any-axis, classify as hole (concave) / boss (convex)
4. Conical faces      → chamfer (adj to planar) vs. cone primitive
5. Small-r cylinders  → fillet (r < min_dim * 0.15 and adj to planar faces)
6. Patterns           → centroid clustering of holes/bosses → LinearPattern / CircularPattern
7. Sketch reconstruction → closed edge loops on base planes → SketchDef
8. Operation ordering → topological depth sort (deeper in body = earlier feature)
```

Deliverable: `reconstruct()` returns `FeatureDocument` with confidence scores per feature.

### Phase 2 (Months 4–6): Revolved + Multi-body Parts
- Revolve detection: common axis among cylindrical face chain → revolve candidate
- Multi-body STEP: each STEP product → one NamedBody in MultiBodyResult
- Loft detection: ruled surface chains between parallel planar profiles

### Phase 3 (Months 7–12): STL + Advanced
- STL surface fitting: RANSAC plane + cylinder fitting on normal-clustered patches
- Thread detection: helical face recognition from B-spline edge approximation
- Sheet metal: constant-thickness shell + bend detection
- Assembly semantics: NOT in scope for 12 months

### Confidence Scoring
```typescript
interface RecognizedFeature {
  node:        FeatureNode;
  confidence:  number;    // 0.0–1.0
  source:      "exact" | "approximate" | "inferred";
  warnings:    string[];
}
```
Features below 0.7 confidence are flagged in the UI and not auto-committed to the tree.

---

## 7. Assembly Architecture

### Scope (Phase 3 — Months 7–9)
Phase 3 ships rigid assembly only (components + transforms, no DOF solving).
Mate constraints (DOF-reducing) are Phase 4.

### Document Model
```typescript
interface AssemblyDocument {
  version:    3;
  name:       string;
  components: AssemblyComponent[];
}

interface AssemblyComponent {
  id:          string;
  name:        string;
  /** Reference to a FeatureDocument by path/ID */
  documentRef: string;
  transform:   Matrix4x4;   // 4×4 column-major rigid body transform
  color?:      string;
  suppressed:  boolean;
  children:    AssemblyComponent[];   // sub-assembly support
}
```

### Mate Constraints (Phase 4)
DOF model: each component starts with 6 DOF. Each mate removes 1–6 DOF.

| Mate Type | DOF Removed | OCCT Support |
|---|---|---|
| Coincident (point-point) | 3 | Analytic |
| Coplanar (face-face, same normal) | 3 | Analytic |
| Coaxial (cylinder axis aligned) | 4 | Analytic |
| Tangent (face-face, touching) | 1 | BRep proximity |
| Distance | 1 | Analytic |
| Angle | 1 | Analytic |
| Fully Fixed (ground) | 6 | Trivial |

Solver: iterative Jacobian-based constraint solver (same approach as sketch solver). Start with the sketch `solver.ts` as the template — it already implements the numerical framework.

---

## 8. Engineering Library Architecture

### Generator Philosophy
All generators produce `FeatureDocument` output (not raw geometry), so they integrate with the feature tree and are re-editable.

### Involute Gear Generator
```
Inputs: module, teeth, pressure_angle, face_width, helix_angle (0 = spur)
Algorithm:
  1. Compute base circle, pitch circle, addendum circle, dedendum circle
  2. Generate involute curve points: (r_base * (cos(t) + t*sin(t)), r_base * (sin(t) - t*cos(t)))
  3. Mirror involute for tooth flanks
  4. Add root fillet (trochoidal undercut for z < 17)
  5. Circular array N teeth → closed polygon
  6. Extrude face_width
Output: FeatureDocument with one PrimitiveFeatureNode (gear) + params
File: generators/gear.ts
OCCT: BRepBuilderAPI_MakePolygon + BRepBuilderAPI_MakeFace + BRepPrimAPI_MakePrism
```

### Thread Generator
```
Inputs: nominal_diameter, pitch, length, thread_form (ISO/UNC/UNF)
Algorithm:
  1. Build helix path: BRepBuilderAPI_MakeEdge with Geom_BSplineCurve approximating helix
  2. Build triangular/trapezoidal thread profile as a closed SketchDef
  3. BRepOffsetAPI_MakePipe to sweep profile along helix
  4. Subtract thread solid from cylinder for internal thread
Output: Shape (not yet FeatureDocument — complex to parameterize)
```

### Standard Fastener Library
```
Source: ISO 4762 (socket head cap), ISO 4017 (hex bolt), ISO 4032 (hex nut)
Method: Parametric generator (not imported STL/STEP meshes)
File: library/fasteners.ts
Storage: No file storage — fully computed on demand from standard dimensions table
```

---

## 9. Implementation Sequence

Strict order. Do not start phase N+1 before phase N is tested and merged.

```
Phase 1  (Months 1–3)  Foundation
  1.1  Multi-body: MultiBody class, body()/assembly() DSL, RunResult.multiBody
  1.2  Involute gear generator (2 days, high ROI)
  1.3  Shell feature in OcctOps (1 day)
  1.4  Hole wizard: counterbore, countersink, tapped (OcctOps extension)
  1.5  Layer-1 topological naming (BRepTools_History) in OcctOps
  1.6  FeatureNode types.ts + tree.ts (data structures only, no engine yet)
  1.7  FeatureEngine rebuild() + regenFrom() — extrude + revolve only
  1.8  FeatureHistory undo/redo
  1.9  FeatureDocument persistence (JSON round-trip)

Phase 2  (Months 4–6)  Reverse CAD + Feature Tree complete
  2.1  Reverse CAD v1: reconstruct/ rewrite (hole, fillet, chamfer, pattern)
  2.2  Sketch reconstruction from planar face boundaries
  2.3  STEP → FeatureDocument pipeline
  2.4  Remaining FeatureNode executors (hole, fillet, chamfer, shell, pattern, mirror, boolean)
  2.5  Multi-body boolean operations (BRepAlgoAPI_BuilderAlgo multi-body variant)
  2.6  FeatureEngine mutate() + suppress/resume
  2.7  Feature panel UI (replace DSL sidebar)

Phase 3  (Months 7–9)  Assembly + Engineering Library
  3.1  AssemblyDocument + AssemblyComponent (rigid transforms only)
  3.2  STEP assembly export (AP214, one product per NamedBody)
  3.3  Fastener library (ISO bolts, nuts, washers)
  3.4  Hole wizard integration with fastener library
  3.5  Drawing export: auto-dimensions from FeatureParam values
  3.6  BOM generation from AssemblyDocument
  3.7  Mate constraints Phase 1 (coincident, coaxial, coplanar)

Phase 4  (Months 10–12)  Advanced AI + Reverse CAD
  4.1  Revolve detection in Reverse CAD
  4.2  Loft / ruled surface detection
  4.3  STL surface fitting (RANSAC plane + cylinder)
  4.4  Text-to-CAD → FeatureNode JSON (replace DSL text generation)
  4.5  Thread detection in Reverse CAD
  4.6  Full mate constraint solver (Jacobian-based, 6-DOF)
```

---

## 10. Invariants (Never Break These)

1. `CadKernel<H>` is the only API surface for geometry. No OCCT types outside `kernel/`.
2. `FeatureDocument` is always JSON-serializable. No shape handles stored.
3. `TopoName.id` is always populated before storing in a FeatureNode. Never store ordinals.
4. Backward compatibility: `runScript(legacyDsl)` returns `multiBody: null` forever.
5. Every OcctOps operation that changes topology must call `assignStableIds()` on the result.
6. `isStale()` in `picker.ts` is the single source of truth for reference validity. No inlined staleness checks elsewhere.
