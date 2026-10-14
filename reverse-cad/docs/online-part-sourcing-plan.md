# Online Part-Sourcing & Auto-Assembly — Design Plan

**Goal:** When a user searches for an object (e.g. "Royal Enfield"), the system
sources *individual* CAD parts (wheel, tyre, engine, frame…) from online CAD
platforms, normalizes them, and assembles them into a complete, coherent model
in the viewer — instead of relying only on a pre-extracted local library.

Status: DESIGN (no code yet). Grounded on the current backend in
`reverse-cad/backend/src`.

---

## 1. What already exists (reuse, don't rebuild)

The "assemble individual STEP parts into one model" half is **already built** and
shipping — the Royal Enfield renders from 44 separate components. Reusable pieces:

| Capability | Where | Reuse for |
|---|---|---|
| Push a parts list to the live viewer | `POST /api/preview` `{ partsRef, partsCategory }` (index.ts:1072) | Final render step — unchanged |
| Serve a part file to the browser | `GET /api/reference-parts/:category/:file` (index.ts:1148) | Serve fetched/cached parts |
| Session-only temp part store | `PREVIEW_TEMP_DIR` = `os.tmpdir()/bnc-arc-preview-temp/`, `temp:` prefix (index.ts:1109,1117) | Stage downloaded parts before they're promoted |
| Combine parts into one STEP | `POST /api/reference-parts/combine` → `ops.readSTEP` + compound (index.ts:1169) | Export the assembled result |
| STEP read / solid analysis | kernel `ops.readSTEP`, `analyzeSolids` (bbox/volume per solid) | Scale detection + alignment |
| Prompt→category/asset matching | `reference-library.ts`: `matchReferenceStepMatch`, `matchCadContext`, `matchReferenceImages` | Query understanding |
| Per-part auto-coloring by name | frontend `partHexFor()` | Coloring fetched parts — unchanged |

**Implication:** the new work is a *sourcing + normalization + alignment*
front-half that feeds the existing `partsRef` pipeline. The viewer/preview/export
layers do not change.

---

## 2. Architecture overview

```
 user query ("royal enfield")
      │
      ▼
 [1] Query planner ──────────► decompose into a PART LIST from a template
      │                        (wheel×2, tyre×2, engine, frame, fork, tank, seat…)
      ▼
 [2] Source connectors ──────► per-platform adapters (search + download)
      │                        gated by a licensing/ToS allowlist
      ▼
 [3] Fetch + cache ──────────► download STEP, dedupe, store in a parts cache
      │
      ▼
 [4] Normalize ──────────────► validate STEP, detect units/scale, recenter origin
      │
      ▼
 [5] Classify ───────────────► label each part (wheel/engine/…) semantically
      │
      ▼
 [6] Auto-assemble ──────────► scale-normalize + align parts onto a skeleton
      │                        (THE hard problem — see §7)
      ▼
 [7] Preview  ───────────────► existing POST /api/preview { partsRef }
```

New backend module: `src/sourcing/` with submodules `connectors/`, `catalog.ts`,
`normalize.ts`, `classify.ts`, `assemble.ts`, `planner.ts`.

---

## 3. Phase 1 — Query planner (part templates)

A search term rarely maps 1:1 to downloadable parts, and arbitrary part sets
never assemble cleanly (see §7). So drive sourcing from a **template** per object
class that lists the expected parts and their rough skeleton positions.

- `seed/templates/motorcycle.json`: ordered part slots
  `[{ slot:"rear-wheel", keywords:["wheel","rim"], anchor:[-675,0,325], required:true }, …]`
- Reuse the verified RE dimensions already captured (wheelbase 1350, 19"/18"
  wheels, etc.) as the skeleton coordinate frame.
- The planner turns "royal enfield" → motorcycle template → a list of *slots to
  fill*, each with search keywords + a target placement anchor.

This makes assembly tractable: we're filling known slots on a skeleton, not
free-assembling a pile of parts.

---

## 4. Phase 2 — Source connectors (LEGAL sourcing is the gate)

**Hard constraint:** most free CAD platforms prohibit automated scraping/bulk
download in their ToS and require login. Only build connectors for sources that
expose a sanctioned API or a permissive license. Each connector implements:

```ts
interface PartSource {
  id: string;                       // "traceparts" | "…"
  license: "api" | "permissive" | "manual";
  search(keywords: string[], opts): Promise<PartHit[]>;   // metadata only
  download(hit: PartHit): Promise<{ stepBytes: Buffer; license: string }>;
}
```

**Sourcing allowlist (to confirm per current ToS before implementing):**

| Source | Access | Format | Verdict |
|---|---|---|---|
| TraceParts | Partner/API programme | STEP | Best candidate IF API access granted |
| 3DContentCentral | Login, manual DL, ToS restricts automation | STEP | Manual-only connector (user-in-the-loop) |
| GrabCAD | Login, ToS prohibits scraping | STEP/mesh | ❌ not automatable |
| Manufacturer part portals (bearings, fasteners) | Many offer STEP + APIs | STEP | Good for standard hardware |
| User upload / local library | n/a | STEP | Always allowed; fallback |

**Guardrail:** a connector whose `license` is not `api`/`permissive` runs in
**manual mode** — it returns search hits and asks the *user* to click through and
download, rather than the server fetching automatically. No server-side scraping
of platforms that forbid it. This keeps us on the right side of ToS.

---

## 5. Phase 3–4 — Fetch, cache, normalize

- **Cache:** `assets/sourced-parts/<source>/<hash>.step` + a sidecar
  `<hash>.json` (source, license, original name, url, bbox, units). Content-hash
  dedupe so the same wheel from two queries downloads once.
- **Validate:** reject non-STEP / mesh-only / unreadable via `ops.readSTEP`
  in a try/catch (the STEP importer only reads `.step`/`.stp`).
- **Unit/scale detection:** STEP files carry unit metadata, but many are wrong or
  modeled at arbitrary scale. Use `analyzeSolids` bbox vs the template slot's
  expected real size (e.g. a wheel ≈ Ø650 mm) to compute a scale factor, then
  normalize to mm. This is the single most important normalization — parts from
  different authors differ 10–1000× in scale.
- **Recenter:** translate each part so its bbox center sits at origin, recording
  the original offset — gives assembly a known datum.

---

## 6. Phase 5 — Semantic classification

Map each fetched part to a template slot. Signals, cheap→expensive:
1. filename / source metadata keywords (fast, matches existing `partHexFor` style)
2. bbox aspect ratio + volume vs slot expectation (a tyre is a flat torus; a
   frame is long/thin) — reuse the size-based reasoning from the RE extraction.
3. (optional, later) a vision pass on a rendered thumbnail.

Output: `{ slot → chosen part hash }`, with confidence; unfilled required slots
are flagged.

---

## 7. Phase 6 — Auto-assembly / alignment  ⚠ the real hard problem

Downloading is easy; making mismatched parts line up is not. Approach, simplest
first:

- **Skeleton placement (v1):** each part is scale-normalized (§5) then dropped at
  its slot anchor from the template (§3), oriented by the slot's axis convention
  (e.g. wheels `rotateX 90` at ±675). This gets a *recognizable* bike immediately
  — same strategy the working RE assembly uses, just fed by fetched parts.
- **Bounding-box mating (v2):** snap adjacent parts by aligning their contact
  faces (axle bbox → fork-bottom bbox) using `analyzeSolids` extents. Refines the
  skeleton so parts touch instead of float.
- **True boolean-contact check (v3):** verify no severe interpenetration with
  `BRepAlgoAPI_Common` (the RE notes already use this) and nudge along the slot's
  free axis until overlap is minimal-but-touching.

Accept that fully automatic, physically-correct mating of arbitrary third-party
parts is a research problem — v1 skeleton placement is the deliverable; v2/v3 are
refinements. Manual per-part nudge (already possible via the temp store) remains
the escape hatch.

---

## 8. API additions

```
POST /api/sourcing/search   { query }                 → { plan, slots, hits[] }
POST /api/sourcing/assemble { query, chosen? }         → { partsRef[], partsCategory, unfilled[] }
GET  /api/sourced-parts/:source/:file                  → serve cached STEP (mirror of reference-parts)
```

`assemble` ends by handing a `partsRef` to the **existing** `POST /api/preview`
path — zero change to viewer/preview/export.

---

## 9. Legal / ToS guardrails (non-negotiable)

- No automated download from any platform whose ToS forbids it — those run
  manual-mode only.
- Persist license + source URL with every cached part; surface it in the UI.
- Respect `robots.txt` / rate limits for any permitted source.
- Treat every server-side fetch as an outward-facing action.

---

## 10. Risks & open questions

1. **Do we have API access to any true-STEP source?** (TraceParts partner key?)
   If not, the automatic path is thin and this leans on manual-mode + local library.
2. Most free 3D content is **mesh (STL), not STEP** — the app's importer is
   STEP-only. Mesh→STEP is lossy/hard; may need a mesh render path instead.
3. Cross-source **visual style mismatch** (a photoreal wheel + a blocky frame)
   looks worse than a consistent set — may want single-source-per-object bias.
4. Alignment quality ceiling (§7).

---

## 11. Milestones

- **M0 (spec):** confirm the sourcing allowlist against current ToS + whether any
  API key is obtainable. *Gates everything.*
- **M1:** `motorcycle.json` template + planner + `/api/sourcing/search` returning
  a slot plan (no fetching yet).
- **M2:** one connector (best legal source or user-upload/manual) + fetch/cache +
  normalize (unit/scale) + `/api/sourced-parts/:source/:file`.
- **M3:** classify + v1 skeleton assemble → `/api/sourcing/assemble` → existing
  `/api/preview`. End-to-end for one object class.
- **M4:** v2 bbox mating + boolean-contact refinement; add a second object template.

---

## 12. Honest bottom line

The assembly/preview infrastructure is done. The project's real cost and risk are
(a) **legal sourcing** — we can only automate platforms that permit it, and (b)
**auto-alignment** of parts we didn't author. The template-skeleton approach (§3,
§7-v1) is what makes it tractable and reuses the exact dimensions/positions the
Royal Enfield work already validated. Recommend starting at **M0** (sourcing
allowlist + API-access check) before committing to connector code, since that
determines whether the automatic path is viable or whether it's manual-assist +
local library.
