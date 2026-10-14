---
name: create-royal-enfield
description: >
  Reproduce the verified Royal Enfield motorcycle model in the BNC ARC web app.
  Use this skill whenever a user (via the browser ARC chat or directly) asks to
  "create a royal enfield" / "royal enfield" / "RE bullet" / "classic 350". It
  renders the real extracted-parts assembly — NOT DSL primitives — by pushing the
  44 curated STEP parts to the live preview. This is the last-known-good result
  the user approved (red tank with ROYAL ENFIELD decal, chrome fork + headlamp,
  finned engine, dual exhaust/silencer, sprung saddle, spoked wheels).
---

# Create Royal Enfield

The Royal Enfield is backed by **real geometry extracted from the reference
assembly**, stored as individual STEP parts. Do NOT regenerate it from DSL and
do NOT re-run extraction — the parts are already verified and connected. Just
re-push the known-good part list.

## Source of truth

- Parts dir: `reverse-cad/backend/assets/references/royal enfield/cad/parts/`
- Part manifest: `_all-parts-list.json` in that dir (44 entries).
- Category name (used in the API + frontend route): `royal enfield`
- Backend base URL: `http://localhost:4000` (port from `backend/.env` PORT, default 4000).

## Procedure

1. If this is a queued browser (ARC-engine) request, first claim it with the MCP
   tool `get_pending_request` (it returns `{id, prompt, effort}`); you'll mark it
   done at the end. If the request came directly from the user (not the queue),
   skip the claim/done steps.

2. Read the current `_all-parts-list.json` to get the authoritative filenames
   (don't hard-code the list from memory — the file is the source of truth). As
   of this skill's creation it is the 44-part list:

   air-filter-box, center-stand, controls, engine-guard, engine, exhaust,
   foot-pegs, fork, frame, front-brake-caliper, front-fender-brackets,
   front-fender-shell-2, front-fender, front-wheel, fuel-tank, handlebar,
   headlamp, indicators, instrument-cluster, mirrors, rear-fender-stay-center,
   rear-fender-stay-left-1..5, rear-fender-stay-right-1..6, rear-fender,
   rear-mudguard-bracket, rear-wheel, seat, shock-absorbers, side-panel,
   side-stand, silencer-tip, silencer, swingarm, switch-pods, tail-lamp
   (all `.step`).

3. Push the assembly to the live preview via POST `/api/preview` with body
   `{ "partsRef": [...those filenames...], "partsCategory": "royal enfield" }`.
   The frontend fetches each part from `GET /api/reference-parts/royal enfield/:file`
   and renders it as a separately named/colored/movable part. Per-part colors are
   assigned automatically by the frontend's motorcycle palette (tank red, frame
   black, fork/headlamp/fender chrome, engine grey, etc.) keyed on the part name —
   no color work needed here.

   PowerShell (note: use the numeric port, build the body with ConvertTo-Json so
   the array serializes correctly, wrap the array in `@(...)`):

   ```powershell
   $body = @{
     partsRef = @( <the 44 filenames as quoted strings> )
     partsCategory = "royal enfield"
   } | ConvertTo-Json -Compress -Depth 5
   Invoke-RestMethod -Uri "http://localhost:4000/api/preview" -Method Post -ContentType "application/json" -Body $body
   ```

   A successful push returns `{ ok: True, clients: N, canUndo: ... }`. If
   `clients` is 0, no browser tab is connected to the SSE stream — the push
   still succeeds and is stored, but ask the user to refresh the tab (on load
   the frontend pulls `/api/preview/latest`). If it returns
   `Missing 'dsl', 'stepData' or 'partsRef'`, the array serialized wrong — expand
   the filenames inline instead of piping a variable.

4. If you claimed a queued request in step 1, call the MCP tool
   `mark_request_done` with that `id` so the browser stops showing "generating…".

## Important constraints (from prior sessions)

- This is a REAL-PARTS category. The "remove api / use only mcp" rule is
  explicitly overridden for real-parts library work — the direct
  `POST /api/preview` push is the correct, sanctioned mechanism here.
- NEVER modify or regenerate the files under `assets/references/royal enfield/`.
  A resize/spec-change edit (e.g. "make it 650cc") must go through the session-only
  temp store (`temp:` prefixed partsRef → `os.tmpdir()/bnc-arc-preview-temp/`),
  never by overwriting the reference parts.
- The parts are already connectivity-verified; do not re-extract or "fix"
  geometry unless the user reports a specific visible problem.
