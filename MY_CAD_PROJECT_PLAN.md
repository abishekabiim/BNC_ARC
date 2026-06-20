# Code-First Parametric CAD — Build Plan

A serious plan to build a ForgeCAD-style, browser-based, code-first parametric CAD product.

**Decisions locked:**
- Platform: **Web / Browser-based** (SaaS-friendly, no install)
- Script language: **JavaScript / TypeScript** (`.forge.js`-style model files)
- Geometry kernel: **OpenCascade (OCCT)** via WebAssembly — reuse, do NOT build from scratch
- Team: **1–2 developers** → scope must stay tight, reuse open-source aggressively

> Strategy in one line: We do NOT build a geometry engine. We build a *friendly JS API + a great web editor* on top of an existing kernel (OCCT). That is the whole product.

---

## 1. What we are actually building

ForgeCAD = thin friendly API + code runtime + 3D viewport, sitting on top of a geometry kernel.

```
┌───────────────────────────────────────────────┐
│  BROWSER (React app)                            │
│                                                 │
│  ┌────────────┐   ┌──────────────────────────┐ │
│  │  Monaco     │   │  Three.js 3D Viewport     │ │
│  │  editor     │   │  (orbit, render meshes)   │ │
│  │ (.forge.js) │   └──────────────────────────┘ │
│  └────────────┘   ┌──────────────────────────┐ │
│  ┌────────────┐   │  Params panel (sliders)   │ │
│  │ Run / errors│   └──────────────────────────┘ │
│  └────────────┘                                  │
└──────────────────────┬──────────────────────────┘
                        │ postMessage
        ┌───────────────▼────────────────┐
        │  WEB WORKER (off main thread)   │
        │                                 │
        │  1. Run user .forge.js in       │
        │     sandbox, inject globals     │
        │     (box, cylinder, Param...)   │
        │  2. Each global calls OCCT      │
        │  3. Tessellate result -> mesh   │
        │  4. Send mesh back to viewport  │
        │                                 │
        │  ┌───────────────────────────┐  │
        │  │  opencascade.js (WASM)     │  │  <- the geometry kernel (reused)
        │  │  OCCT compiled to WASM     │  │
        │  └───────────────────────────┘  │
        └─────────────────────────────────┘

   (Later) Backend: Supabase — auth, project storage, share links
```

**The real engineering work for us = the API wrapper layer.** OCCT's native API is huge and verbose. Our job is to wrap it into clean globals:

```js
// What the USER writes (.forge.js)
const w = Param.number("Width", 90, { min: 50, max: 160 });
const base = box(w, 56, 12);
const hole = cylinder(36, 5).translate(0, 0, -6);
return base.subtract(hole);
```

```js
// What WE implement behind box()/cylinder()/subtract()
//  -> calls OCCT: BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder,
//     BRepAlgoAPI_Cut, then BRepMesh_IncrementalMesh to tessellate
```

---

## 2. Tech stack

| Layer | Choice | Why |
|-------|--------|-----|
| Build/tooling | **Vite + TypeScript** | Fast, modern, simple for small team |
| UI framework | **React** (or Svelte) | Big ecosystem; r3f for 3D |
| 3D rendering | **Three.js** + **react-three-fiber** + drei | Standard, well-documented |
| Code editor | **Monaco** (`@monaco-editor/react`) | Same editor as VS Code |
| Geometry kernel | **opencascade.js** (OCCT → WASM) | Exact geometry, STEP/STL, reuse |
| Worker comms | **Comlink** | Clean RPC between main thread & worker |
| Sandbox exec | Web Worker + `new Function` / `Function` constructor | Run user code off-thread |
| Persistence (MVP) | **IndexedDB** (via `idb`) | Local save, no backend needed |
| Backend (later) | **Supabase** (Postgres + Auth + Storage) | Solo-dev friendly, auth+db+files in one |
| Export | OCCT built-in writers | STL, STEP, BREP, IGES |
| AI loop | Reuse `skills/` from this repo | Already free, MIT |

---

## 3. Roadmap (phased, realistic for 1–2 devs)

Each phase ends with a **demo-able milestone**. Do not skip ahead — Phase 1 proves the riskiest part.

### Phase 0 — Foundation (1–2 weeks)
- Vite + React + TS project skeleton
- Layout: Monaco editor (left) + Three.js canvas (right) + params panel
- Hardcode a spinning cube in the viewport (no kernel yet)
- **Milestone:** App runs, editor + 3D canvas both visible.

### Phase 1 — Kernel proof (4–6 weeks) ⚠️ HIGHEST RISK — do this early
- Load `opencascade.js` (WASM) inside a Web Worker
- Implement `box(w,d,h)` and `cylinder(h,r)` → real OCCT solids
- Tessellate OCCT shape → triangle mesh → send to Three.js → render
- Implement booleans: `union`, `subtract`, `intersect`
- **Milestone:** Type `box(50,50,50).subtract(cylinder(60,15))` in console, see the result in 3D.
- *If this phase works, the rest is "just" engineering. If WASM/perf is a wall, replan here.*

### Phase 2 — Code runtime + parameters (4–6 weeks)
- Execute user's editor text as `.forge.js` in the worker sandbox
- Inject globals (`box`, `cylinder`, `union`, `Param`, ...) into the exec scope
- `Param.number(name, default, {min,max,unit})` → auto-generate slider UI
- Live re-run on edit (debounced) and on slider change
- Error display (catch + show line/message)
- **Milestone:** Edit code, move a slider, model updates live.

### Phase 3 — Core API breadth (6–8 weeks)
- Primitives: `sphere`, `cone`, `torus`, `wedge`, `box`/`cylinder` variants
- Transforms: `.translate`, `.rotate`, `.scale`, `.mirror`, `.clone`
- Fillet / chamfer on edges (`.fillet(r)`, `.chamfer(d)`)
- `.color(...)`, named shapes (`return { "part": shape }`)
- Patterns: linear array, polar array
- **Milestone:** Can rebuild ~half the simple `examples/products/` models.

### Phase 4 — Sketches & 2D→3D (6–8 weeks)
- 2D sketch API: lines, arcs, circles, rectangles, closed profiles
- `extrude(profile, height)`, `revolve(profile, axis, angle)`
- Sketch-on-face
- (Optional/Later) constraint solver — reuse **planegcs** (FreeCAD's solver compiled to WASM) instead of writing your own
- **Milestone:** Make a part from a custom 2D profile.

### Phase 5 — Export & inspection (3–4 weeks)
- Export STL (mesh) + STEP (exact) via OCCT writers → download
- Measurement / bounding box / volume readout
- Section view (cut plane) in viewport
- **Milestone:** Design → download STEP → opens in FreeCAD/Fusion.

### Phase 6 — Accounts & projects (6–8 weeks)
- Supabase auth (email + Google/GitHub)
- Save/load projects, multi-file projects
- Share-by-link (public read)
- **Milestone:** Sign up, save a project, share a URL.

### Phase 7+ — Advanced (ongoing)
- Assemblies: parts + connectors + joints + collision check
- SDF / level-set / generative API
- CLI tool (`mycad run file.forge.js`) using node + OCCT
- Sheet metal, gears, text, NURBS surfacing
- AI agent loop (reuse this repo's `skills/`)

---

## 4. Effort & timeline summary (1–2 devs)

| Milestone | Realistic time |
|-----------|----------------|
| MVP (Phases 0–3): live parametric solids + booleans + export-ready core | **~4–5 months** |
| Genuinely useful tool (through Phase 5) | **~8–10 months** |
| Product with accounts + sharing (through Phase 6) | **~11–13 months** |
| ForgeCAD-level depth (assemblies, constraints, generative) | **~2+ years** |

Solo-dev reality: protect scope. Ship MVP, get users, then expand. Do NOT build assemblies/constraints before the core loop is solid.

---

## 5. Biggest risks & mitigations

| Risk | Mitigation |
|------|-----------|
| OCCT WASM is large (~10–30MB) & slow to load | Lazy-load worker, cache WASM, show loading state. Acceptable for a pro tool. |
| OCCT API is verbose / hard | Budget time in Phase 1; lean on opencascade.js examples + FreeCAD source as reference. |
| Tessellation perf on big models | Tune `BRepMesh` deflection; render in worker; reuse meshes when params unchanged. |
| Constraint solver is hard | Do NOT write your own — reuse planegcs (WASM). Defer to Phase 4+. |
| Scope creep (1–2 devs) | Strict phase gates. Each phase must demo before next. |

---

## 6. Legal / branding

- Building the same *features* is fully legal — features/ideas are not copyrightable.
- Do NOT copy ForgeCAD's proprietary code (it isn't public anyway).
- Do NOT use the name "ForgeCAD" or their branding — pick an original name.
- This repo's `examples/` and `skills/` are MIT — free to study and reuse.
- OCCT is LGPL — fine for commercial use if linked as a library (WASM module). Read LGPL terms.

---

## 7. Immediate next steps (this week)

1. Pick a product name.
2. `npm create vite@latest mycad -- --template react-ts`
3. Add Three.js + react-three-fiber + Monaco → get Phase 0 layout on screen.
4. Spike `opencascade.js`: load it in a worker, make one box, render it. (This de-risks everything.)
5. Once the box renders from OCCT → you have proven the architecture. Proceed to Phase 1 fully.
