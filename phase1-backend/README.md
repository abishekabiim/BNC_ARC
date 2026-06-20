# Reverse-CAD Backend — Phase 1

**Scope (this phase only):** `STEP upload → OpenCascade analysis → face detection → face classification → JSON output`.

No persistence, no queue, no auth, no future-phase pipelines (recognition / sketch / history). Synchronous request → JSON response.

## Architecture

```
HTTP (Express)
  POST /v1/analysis/step  (multipart: file)
        │
        ▼
  AnalysisController            ── HTTP boundary only (validate, delegate)
        │
        ▼
  AnalysisService               ── pipeline orchestration, timing, disposal
        ├─ StepParserService    ── validate STEP, delegate read+heal to kernel
        ├─ FaceDetectionService ── enumerate faces (topology)
        └─ FaceClassificationService ── face → typed FaceRecord + histogram
        │
        ▼
  CadKernel (interface)         ── kernel-agnostic contract
        └─ OcctKernel           ── opencascade.js (WASM) implementation
              ├─ occt-loader     ── one-time WASM instantiation (singleton)
              └─ occt-memory     ── OcctScope handle arena (no WASM leaks)
```

**Layering rule:** OCCT types never escape `src/services/occt/`. Everything above speaks in domain types (`FaceRecord`, `AnalysisResult`). Swapping the WASM kernel for a native OCCT N-API addon later = implement `CadKernel`, change one line in `occt-kernel.ts`. Services don't change.

## Folder structure

```
phase1-backend/
├── package.json
├── tsconfig.json
├── .env.example
├── README.md
├── src/
│   ├── index.ts                         # bootstrap: warm kernel, listen, graceful shutdown
│   ├── app.ts                           # express wiring (cors, logging, routes, errors)
│   ├── config/
│   │   └── env.ts                       # zod-validated environment (fail-fast)
│   ├── utils/
│   │   ├── logger.ts                    # pino
│   │   └── errors.ts                    # typed AppError hierarchy → RFC 7807
│   ├── domain/
│   │   └── types/
│   │       ├── geometry.ts              # Vec3, AABB, SurfaceType, SurfaceParams, FaceRecord
│   │       └── analysis.ts              # AnalysisResult (the JSON contract), metrics, healing
│   ├── services/
│   │   ├── occt/
│   │   │   ├── kernel.types.ts          # CadKernel / ParsedShape / FaceAccessor interfaces
│   │   │   ├── occt-loader.ts           # singleton WASM init + warmup
│   │   │   ├── occt-memory.ts           # OcctScope arena (handle lifetime)
│   │   │   └── occt-kernel.ts           # STEP read/heal, topology, face classification (OCCT)
│   │   ├── step/
│   │   │   └── step-parser.service.ts   # STEP validation + parse delegation
│   │   └── analysis/
│   │       ├── face-detection.service.ts
│   │       ├── face-classification.service.ts
│   │       └── analysis.service.ts      # orchestrator
│   └── api/
│       ├── routes.ts
│       ├── controllers/
│       │   └── analysis.controller.ts
│       ├── middleware/
│       │   ├── upload.middleware.ts     # multer (memory, .step/.stp, size cap)
│       │   └── error.middleware.ts      # 404 + RFC7807 error handler
│       └── validators/
│           └── analysis.schema.ts       # zod request schema
└── test/
    ├── analysis.e2e.test.ts
    └── fixtures/                        # drop cube.step etc. here
```

## API

### `POST /v1/analysis/step`
`multipart/form-data`
- `file` (required): `.step` / `.stp`
- `heal` (optional): `"true" | "false"` (default `true`)

**200** → `AnalysisResult`:

```jsonc
{
  "schemaVersion": 1,
  "analysisId": "uuid",
  "source": {
    "filename": "bracket.step",
    "bytes": 48211,
    "sha256": "…",
    "declaredUnit": "mm",
    "unitScaleToMm": 1
  },
  "healing": { "validOnImport": true, "healed": true, "notes": ["…"] },
  "metrics": {
    "faceCount": 14,
    "solidCount": 1,
    "shellCount": 1,
    "totalSurfaceArea": 12873.42,
    "volume": 38214.9,
    "bbox": { "min": [0,0,0], "max": [80,56,12], "size": [80,56,12] },
    "faceTypeHistogram": { "plane": 10, "cylinder": 4, "cone": 0, "sphere": 0, "torus": 0,
                           "bezier": 0, "bspline": 0, "revolution": 0, "extrusion": 0,
                           "offset": 0, "other": 0 }
  },
  "faces": [
    {
      "id": 0, "surfaceType": "plane", "orientation": "forward",
      "area": 4480, "bbox": { "min": [0,0,0], "max": [80,56,0], "size": [80,56,0] },
      "edgeCount": 4, "wireCount": 1,
      "params": { "kind": "plane", "origin": [0,0,0], "normal": [0,0,-1] },
      "closed": { "u": false, "v": false }
    },
    {
      "id": 5, "surfaceType": "cylinder", "orientation": "forward",
      "area": 314.16, "bbox": { "…": "…" }, "edgeCount": 2, "wireCount": 1,
      "params": { "kind": "cylinder", "origin": [25,28,0], "axis": [0,0,1], "radius": 5 },
      "closed": { "u": true, "v": false }
    }
  ],
  "timing": { "importMs": 120.4, "detectionMs": 8.1, "classificationMs": 3.7, "totalMs": 140.9 }
}
```

**Errors** (RFC 7807 `problem+json`): `400` validation, `413` too large / face-limit, `415` not STEP, `422` STEP parse failure, `504` analysis timeout.

```bash
curl -F "file=@bracket.step" http://localhost:4000/v1/analysis/step
```

## Run

```bash
cp .env.example .env
npm install
npm run dev          # tsx watch
# or
npm run build && npm start
```

> First request triggers a one-time WASM compile of OpenCascade (warmed at boot in `index.ts`). Expect a multi-second cold start; subsequent requests are fast.

## Engineering notes / known sharp edges

- **opencascade.js overload suffixes** (`_1`, `_2`, …) are version-specific. If a constructor/method is undefined at runtime, check the generated typings for the right suffix — the code shape is stable, only the suffix may shift.
- **Memory:** every OCCT handle goes through `OcctScope`. Do not `new oc.*()` outside a tracked scope, or the WASM heap leaks.
- **Unit detection** is best-effort (Interface_Static) for Phase 1; a full STEP unit-context parse is a later refinement. Geometry is reported in mm.
- **Native kernel swap:** implement `CadKernel` with a native OCCT N-API addon for ~5–20× speedup on large parts; no service changes required.
```
