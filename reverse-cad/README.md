# CAD-as-Code (ForgeCAD-style) — Prompt → 3D Model

Type a prompt (e.g. **"Create a coffee mug"**) → an LLM adapter emits CAD DSL code → the
browser executes it → a CSG solid renders live in a Three.js viewer. Edit the code and
press Run to regenerate.

```
prompt ─► /api/generate (LLM adapter: Anthropic | mock) ─► DSL code
       ─► runtime executor (DSL → IR tree, in browser)
       ─► CSG evaluator (IR → Three.js mesh via three-bvh-csg)
       ─► R3F viewer (orbit, grid, auto-fit)
```

## Stack
- **Frontend:** React, TypeScript, Vite, Three.js, @react-three/fiber, @react-three/drei, three-bvh-csg
- **Backend:** Node.js, Express, TypeScript
- **LLM:** Anthropic Claude (Messages API) with a deterministic **mock** fallback

## The DSL
Millimetres, Z up. `box`/`cylinder` base on z=0, `sphere` centered at origin.
```js
box(width, depth, height)
cylinder(height, radius)            // also cylinder(height, rBottom, rTop)
sphere(radius)
union(a, b)        a.union(b)
subtract(a, b)     a.subtract(b)
shape.translate(x, y, z)
shape.rotateX(deg)  shape.rotateY(deg)  shape.rotateZ(deg)
// end with: return <shape>;
```
Example (coffee mug):
```js
const outer = cylinder(95, 42);
const inner = cylinder(88, 36).translate(0, 0, 8);
const body  = outer.subtract(inner);
const ringOuter = cylinder(14, 26).rotateX(90);
const ringInner = cylinder(20, 17).rotateX(90);
const handle = ringOuter.subtract(ringInner).translate(54, 0, 52);
return body.union(handle);
```

## LLM adapter
- **No key →** `mock` provider: pattern-matches the prompt (mug/cup, box, sphere, tube, bowl, …) to a built-in DSL template. Works fully offline.
- **`ANTHROPIC_API_KEY` set →** real Claude (`claude-sonnet-4-6` by default, override with `LLM_MODEL`). The DSL spec is sent as the system prompt so output is runnable.
- Force a provider with `LLM_PROVIDER=mock|anthropic`.

## Run

**Backend** (http://localhost:4000):
```bash
cd backend
npm install
npm run dev
# optional real LLM:  set ANTHROPIC_API_KEY=sk-ant-...   (PowerShell: $env:ANTHROPIC_API_KEY="...")
```

**Frontend** (http://localhost:5173, proxies `/api` → 4000):
```bash
cd frontend
npm install
npm run dev
```
Open the frontend, type a prompt, click **Generate** (it also auto-loads a mug on first open).
Edit the DSL in the side panel and press **▶ Run** (or Ctrl/Cmd+Enter).

## API
`POST /api/generate` — `{ "prompt": "Create a coffee mug" }` → `{ code, model, provider }`
`GET /api/health` → `{ "status": "ok", "provider": "mock" }`

## Layout
```
reverse-cad/
├── backend/src/
│   ├── index.ts            # express: POST /api/generate
│   ├── dsl-spec.ts         # DSL description (LLM system prompt)
│   └── llm/
│       ├── index.ts        # provider factory
│       ├── provider.ts     # interface + code extraction
│       ├── anthropic.ts    # Claude Messages API
│       └── mock.ts         # offline templates
├── frontend/src/
│   ├── App.tsx             # prompt input + code editor + viewer
│   ├── api.ts              # POST /api/generate
│   ├── cad/
│   │   ├── dsl.ts          # Shape + builders -> IR
│   │   ├── executor.ts     # run DSL code -> IR
│   │   └── evaluate.ts     # IR -> Three.js mesh (CSG)
│   └── components/Viewer.tsx
└── frontend/verify-cad.ts  # headless pipeline check (npx tsx verify-cad.ts)
```

## Scope
Minimum ForgeCAD workflow only: prompt → DSL → execute → render, with box/cylinder/sphere/
union/subtract (+ transforms). **No** STEP import, feature recognition, or reconstruction.

> Note: the browser executor runs generated code via the Function constructor — fine for a
> local tool, not hardened. A Web Worker sandbox is the production path (out of scope here).
```
