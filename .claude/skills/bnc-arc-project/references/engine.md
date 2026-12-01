# The ARC engine: how a request becomes a model, and how to work on it

Read this before changing anything in the engine (`reverse-cad/backend/src/mcp-worker.ts`,
`backend/worker/ARC_WORKER_PROMPT.md`, `backend/src/mcp-queue.ts`, `drawing-check.ts`, `ask.ts`,
`reference-save.ts`, `reference-image-match.ts`), when a request misbehaves, or when the owner asks for
"status".

## Contents
1. The life of a request
2. The rules the engine enforces (and why)
3. Pushing a model yourself without breaking the engine
4. "status"
5. Common messages explained
6. Testing a change to the engine
7. Endpoints

## 1. The life of a request

1. The user types a prompt (and may attach a drawing image / PDF / SVG; since 2026-10-30 an SVG is drawn as one page and its <text> is sent as the text layer, like a vector PDF's: lib/svgText.ts) with the chat's engine toggle on **ARC**.
   The page sends `POST /api/mcp-request`. The queue persists in ONE fixed file,
   `%TEMP%/bnc-arc-mcp-queue.json`.
2. The backend's auto worker claims it and spawns Claude Code headlessly: `claude -p`, working folder =
   repo root (so `.mcp.json` supplies the `bnc-arc-cad` tools). It gets the standing instructions
   `backend/worker/ARC_WORKER_PROMPT.md` and a task text composed in `composeRequestPrompt`. It uses the model
   set in Claude Code (no pin) and an allow-list of tools (`DEFAULT_ALLOWED_TOOLS`): MCP tools, Read / Write /
   Edit, `node`, `npx tsx`, `curl`, `Invoke-RestMethod`. No Python, and no `$VAR` shell forms (they need
   approval, which means refused).
3. Before any work the backend checks the library by drawing: every stored drawing is hashed. The same file
   hands the worker that folder's script to start from; same pixel size with different bytes is offered as a
   POSSIBLE match; the same drawing in two folders is reported as AMBIGUOUS.
4. For a moulded/cast part with no stated draft, the engine asks the user in the chat (`ask-cli.ts`, see
   modeling.md §4). The waiting time does not count against the run.
5. It builds and verifies with the CLIs (`build-cli --expect … --expect-holes … --min-radius …`), writes
   its dimension report to `<upload stem>-report.json`, and pushes ONCE (`preview_in_browser` /
   `POST /api/preview`). The backend refuses (409) the push of a 2D→3D run whose report is missing or lists a
   `missing` callout (`pushRefusal` in `drawing-check.ts`).
6. It calls `mark_request_done`, which closes the chat bubble. The backend files an image build into
   `assets/references/<slug>/` under the part name the run reported.
7. The page receives the model over SSE (`/api/preview/stream`, a `ping` every 15 s; the page reconnects after
   45 s of silence) and builds it with its own kernel.

Run lengths seen on the original machine: new drawing 9–15 min, reuse of a stored part 3–5 min, drawing check
3–8 min. One rework of a stored part into a moulding with draft took 52 min (106 steps).

## 2. The rules the engine enforces, and why

| Rule | Why (what went wrong before) |
|---|---|
| **One push per request; it is final.** After done, pushes get 409 (`ARC_REFINE_AFTER_DONE=0`). | The owner: "don't refine once created, leave it". Every push costs the browser a full rebuild. |
| **A model nobody saw is not delivered:** check `clients` in the push answer; 0 → wait for a tab, then push. | The app does not replay a push on reload. |
| **Newest prompt wins** (`ARC_PREEMPT=1`): a new prompt ends the running build. | So users do not wait behind an abandoned request. Re-sending a queued prompt killed three builds in a row; the chat now says "queued behind" when it is. |
| **Never ask the user anything, except the draft angle** of a plastic or cast part. | Nobody watches the unattended run; the draft rule is the owner's. |
| **No time pressure in the instructions: the budget is in turns; effort High.** A safety kill ends a run at 30 min (`ARC_WORKER_TIMEOUT_MS`), moved out while a question waits (`extendRun`). | The owner chose accuracy over speed. If builds are too slow, change the model in Claude Code; never cut verification. |
| **Data to the backend goes in a FILE the run writes** (the report and its `part` block: name, w, d, h), not a shell call. | In a sandboxed run six shell forms of one POST were all refused and the part arrived unnamed and unsized. |
| **The worker never edits backend, frontend or mcp-server code.** | It runs unattended from a browser prompt. |
| **The page gives up after 45 min** (`CLAIMED_BUDGET_MS` in `frontend/src/App.tsx`), restarting the clock while a question is open. | A request can still finish after the chat said "never finished it". |

## 3. Pushing a model yourself without breaking the engine

- `POST /api/preview` and `POST /api/preview/target` are credited to the **currently active request**.
  Pushing while a request runs mixes the two: once a grab handle's model was filed together with a valve
  body's drawing. So push only when `GET /api/worker/status` says `busy: false` and `pending: 0`.
- **Part folders are keyed on the NAME alone** and overwritten without backup; once a different part
  overwrote "fork eye bracket". Before reusing a folder, open its `image/` and compare with the drawing in
  hand. Qualify generic names with the defining feature ("72x35 eye-rib bracket").
- A push reaches EVERY open tab. To show something only to yourself, use a headless page with a stand-in
  stream (`scripts/app_check.mjs`).
- Loading the app page calls `POST /api/mcp-requests/cancel` and abandons a running build, in the owner's tab
  too. `app_check.mjs` stubs it. Any other page load (including a Vite reload after a frontend edit, see
  app.md) during a build cancels it.
- **Manual sessions claiming requests:** pause the worker first with
  `POST /api/worker/enabled {"enabled":false}` so the two do not race.

## 4. "status"

When the owner types "status", answer with exactly three things and nothing else (their format, 2026-10-01):
1. **What is going on:** request id, prompt / part.
2. **Which step is running now**, with the elapsed time (reading the drawing, building with build-cli,
   overlay pass 3 of 5, waiting for an answer, pushing).
3. **Estimated time to push.**

No recap, no tables of finished work, no offers. `node .claude/skills/bnc-arc-project/scripts/arc_status.mjs`
prints these from `/api/worker/status` and the queue history (it estimates from the median of recent runs of
the same kind). If you are doing the work yourself, report your own step and ETA in the same three lines.

## 5. Common messages explained

- **"The ARC engine claimed this request but never finished it."** The page's 45-minute wait ran out. Read
  the request in the queue file: `status`, `doneAt`, `run.durationMs`, `run.summary`. Often the run finished
  later and saved the part.
- **"The ARC worker never picked this up"**: the worker is off, not logged in, or busy. See
  `/api/worker/status` (`enabled`, `auth`, `busy`).
- **"Superseded by a newer request."**: newest prompt wins.
- **Push answered 409**: the request is already done (one push), or the run's report is missing / lists a
  missing callout.
- **`NOT AS WRITTEN ::`** in a build: the kernel could not do something as written (see modeling.md §6).

## 6. Testing a change to the engine

- Prompt text alone proves nothing. Run ONE real engine session against a **stub backend**: a plain
  `node:http` server on a free port answering
  - `POST /api/mcp-request/:id/ack`
  - `POST /api/mcp-request/:id/done`
  - `POST /api/preview`
  - `POST /api/preview/target`
  - `GET /api/preview/status`

  It logs every body. A runner (`.mts`, `npx tsx` from `reverse-cad/backend`) imports `loadWorkerConfig`,
  `composeRequestPrompt`, `buildClaudeArgs`, `buildChildEnv` from `src/mcp-worker.ts`, points
  `ARC_WORKER_BACKEND_URL` at the stub, spawns `cfg.claudeBin` with those args, writes the prompt to stdin,
  and reads the stream-json lines. One run spends the owner's subscription: one run, not a batch.
- **Never start a second real backend:** the queue file is shared and two backends corrupt each other's
  queue.
- For the page side of an engine flow, stub inside a headless page instead:
  - `POST /api/mcp-request` → `{id, status:"claimed", worker:{enabled:true}}`
  - `GET /api/mcp-request/<id>` → `{status:"done", check:…}`

  Then call the stand-in stream's `onmessage({data: JSON.stringify({type:"preview", dsl})})`.
- Backend source edits restart the backend (`tsx watch`). That ends any CAD-kernel job it started, and the
  tabs reconnect by themselves.

## 7. Endpoints (backend, port 4001)

| Endpoint | Use |
|---|---|
| `GET /api/worker/status` | `busy`, `current {id, prompt, startedAt, activity {step, tool, toolCalls, at}, delivered}`, `pending`, `lastRun` |
| `POST /api/worker/enabled {"enabled":bool}` | pause / resume the auto worker |
| `GET /api/preview/status` | `clients` (tabs listening), `lastPushAt`, `target` |
| `POST /api/preview {dsl, report?}` / `{stepData}` | show a model in every listening tab (answer has `clients`) |
| `POST /api/preview/target {w,d,h,name,…}` | the reference size for the Dimensions check and the folder name |
| `GET /api/preview/stream` | SSE stream the page listens on |
| `POST /api/mcp-request`, `GET /api/mcp-request/:id` | queue a request / read its state (incl. `question`, `check`, `report`) |
| `POST /api/mcp-request/:id/question`, `/answer` | the draft-angle question |
| `POST /api/mcp-requests/cancel` | what a page load calls: abandons the running build |
| `GET /api/reference-sheet/:slug/:file` | a stored drawing |
| `GET /api/imported-solid/:key` | a kept piece of an imported STEP |
| `/api/recent-projects…` | the Recent Projects store |

The full list is in `reverse-cad/backend/src/index.ts`.
