# Setting up BNC ARC on another machine

Read this when the project is being installed somewhere new, or when "it works on the original PC but not
here". The goal is the same app, the same engine behaviour and the same part library as the original
machine (Windows 10, Node 24.18, Claude Code in VS Code, BNC CAD installed, as of 2026-10-14).

## Contents
1. What has to travel with the project (not all of it is in git)
2. Software to install
3. Step by step
4. Check that it works the same
5. Differences from the original machine to know about
6. Which transport reaches Claude (subscription CLI vs API key)

## 1. What has to travel with the project

| What | Where | In git? | Without it |
|---|---|---|---|
| The code | `reverse-cad/frontend`, `backend`, `mcp-server` | Only up to the last commit. On 2026-10-14 the last commit was `f440627` and well over 100 files had changed or been added since (the Report, direct fix, draft question, parametric converter, Display menu, Recent Projects …). | The app is the version of weeks earlier. |
| The part library | `reverse-cad/backend/assets/references/` (about 100 part folders, 17 MB) | NO: the committed library (5,423 files) is deleted in the working copy and the current folders are untracked. | The engine builds every drawing from scratch; "same drawing → stored model" never matches; stored parts cannot be pushed. |
| Kept pieces of imported STEP files | `reverse-cad/backend/assets/imported-solids/` | No (gitignored) | Any script with `box(w, d, h, "imported:<key>")` fails to build. |
| Recent Projects records | `reverse-cad/backend/assets/recent-projects/` | No (gitignored) | The Recent Projects page starts empty. It is per user and optional. |
| Backend settings and secrets | `reverse-cad/backend/.env` | No (secrets) | The keyless engines work and the ARC engine works if Claude Code is logged in. API-key engines do not. |
| The worker's standing instructions | `reverse-cad/backend/worker/ARC_WORKER_PROMPT.md` | No (untracked on 2026-10-14) | The engine builds with none of the owner's rules. |
| MCP registration | repo-root `.mcp.json` | No | Neither the engine nor a session has the CAD tools. |
| Claude Code project folder | `.claude/` (this skill, the other skills, agents, `settings.local.json`) | No | No skill, no agents. |
| Modelling standard for parametric output | `reverse-cad/backend/assets/standards/` | No | Parametric files follow no standard. |
| Component library | `reverse-cad/backend/assets/component-library/` | No | Features that use it fail. |

Safest hand-over: copy the WHOLE `BNC_ARC` folder (minus `node_modules`), or commit everything first (the
library, `.mcp.json`, `.claude/` and the engine prompt included) and clone. Never copy `.env` into a public place: it holds API keys.

## 2. Software to install

- **Node.js 24** (the original runs v24.18.0) and npm.
- **Git**. On Windows, Claude Code's Bash tool is Git Bash.
- **Claude Code** (CLI or the VS Code extension), **logged in** (`claude` in a terminal → `/login`). The ARC
  engine is Claude Code run headlessly by the backend and bills that subscription, not an API key. Leave
  the model choice to Claude Code: the engine follows it (do not set `ARC_WORKER_MODEL`).
- **BNC CAD** (the owner's FreeCAD 1.0.2-based CAD program), for Export ▸ Parametric, FCStd and
  STEP → parametric. Default path `C:\Program Files\BNC CAD\bin\BNCCADcmd.exe`; anywhere else set
  `BNC_CAD_CMD` in `backend/.env`. On Linux/macOS a FreeCAD 1.0 `FreeCADCmd` takes its place.
- **Microsoft Edge** (optional): headless checks of the app (`scripts/app_check.mjs`, Node 22+; set
  `EDGE_PATH` if Edge is not at the usual `Program Files (x86)` path) and the project PDFs.
- **Python 3**: needed for any parametric/converter work (`scripts/run_low_priority.py`, `ast.parse` checks of
  `arc_parametric.py`). On Windows it may be called `py`. To look at PDF pages as pictures:
  `pip install --target <scratch>/pylib pypdfium2 pillow`.

## 3. Step by step

1. Put the folder anywhere (no spaces in the path is safest).
2. Install the packages:
   ```bash
   cd reverse-cad/frontend && npm install
   cd ../backend && npm install
   cd ../mcp-server && npm install
   ```
   Install the frontend FIRST: the backend's `package.json` takes `opencascade.js` from
   `../frontend/node_modules` (a `file:` dependency), and `build-cli.ts` and its siblings load it from
   there too. `sharp` arrives with the backend's packages.
3. Nothing to do for the MCP server. Since 2026-11-30 the repo-root `.mcp.json` names the server by a path
   **relative to the repo root**, so it resolves on any checkout and on any OS:
   ```json
   { "mcpServers": { "bnc-arc-cad": { "command": "node", "args": [
       "reverse-cad/mcp-server/node_modules/tsx/dist/cli.mjs",
       "reverse-cad/mcp-server/src/server.ts" ] } } }
   ```
   It used to carry an absolute path, which had to be re-pointed on every machine and silently gave the
   engine no CAD tools when it was wrong. The backend's ARC engine runs `claude -p` with the repo root as
   its working folder (`cwd: repoRoot` in `mcp-worker.ts`), and a session is started there too, so the
   relative path resolves in both. Start `claude` from the repo root, not from a subfolder.
4. `cp reverse-cad/backend/.env.example reverse-cad/backend/.env`, then **comment out the line
   `ANTHROPIC_API_KEY=sk-ant-`**. That is not just to avoid an invalid key: with no key present the backend
   reaches Claude through the installed Claude Code binary on the signed-in subscription, which is how a
   local checkout is meant to run (§6). So a working local setup needs **no API key at all** — leave the key
   for a hosted deployment, where adding it moves generation to the API by itself. Nothing in `.env` is
   required for the ARC engine either. On the original machine no `ARC_*` setting is overridden, so the defaults ARE the
   behaviour: newest prompt wins (`ARC_PREEMPT=1`), no refinement after done (`ARC_REFINE_AFTER_DONE=0`),
   150 turns, a 30-min safety kill per run (`ARC_WORKER_TIMEOUT_MS`, moved out while a question waits),
   draft question timeout 15 min (`ARC_ASK_TIMEOUT_MIN`). The settings are explained in `.env.example`; a
   few more are read in `backend/src/mcp-worker.ts` (`loadWorkerConfig`).
5. Start the two servers (two terminals):
   ```bash
   cd reverse-cad/backend && npm run dev     # http://localhost:4001 (predev frees the port first)
   cd reverse-cad/frontend && npm run dev    # http://localhost:5174, /api proxied to 4001
   ```
6. Open http://localhost:5174, switch the chat's engine toggle to **ARC**, and send a prompt.

## 4. Check that it works the same

Run these in order and compare with the expected result:

| Check | Command / action | Expected |
|---|---|---|
| Backend and engine | `curl -s http://localhost:4001/api/worker/status` | `"enabled":true,"auth":"ok"` |
| A tab is listening | `curl -s http://localhost:4001/api/preview/status` | `"clients":1` or more |
| Top bar | look at the app | ARC LIVE, ENGINE badge, Export / Import STEP / Parametric / Report / Display |
| Kernel in Node | `cd reverse-cad/mcp-server && npx tsx src/build-cli.ts ../backend/assets/references/<slug>/cad/<slug>.dsl --expect=<w>x<d>x<h>` with the numbers from that folder's `target.json` | the size line passes, no `NOT AS WRITTEN` line |
| Frontend tests | `cd reverse-cad/frontend && npx vitest run` | all pass (443 tests in 38 files on 2026-10-14, about 35 s) |
| Parametric export | `npx tsx src/parametric-cli.ts <a library .dsl> out.FCStd` (from `mcp-server`, ONE kernel job, see parametric.md) | `Parametric FCStd exported: … all fully constrained … geometry matches` |
| Engine end to end | upload a drawing of a part already in the library in the chat | the stored model comes back in about 3–5 min |
| Status helper | `node .claude/skills/bnc-arc-project/scripts/arc_status.mjs` | three numbered lines |

## 5. Differences from the original machine to know about

- **The engine's tools.** `.mcp.json` resolves `mcp-server` relative to the repo root, so it always means THIS
  checkout and needs no editing. (Until 2026-11-30 it held an absolute path; on 2026-10-21 that had to be moved
  off the older `d:\BNC_ARC` copy, whose script checker rejected the new sheet-metal commands.)
- **The second checkout.** The original machine has `d:\BNC_ARC`, an OLDER copy whose MCP server validates
  scripts with an older DSL. That is why newer DSL features were added as extra ARGUMENTS of existing
  functions (`fillet(s, r, "break")`, `box(w, d, h, "imported:<key>")`, `offset(p, d, "z", at)`) and not as
  new function names: the old validator ignores extra arguments but rejects unknown names. On a fresh
  machine with one checkout the convention costs nothing, so keep it.
- **Default backend port.** The c: copy's MCP server defaults to `http://localhost:4001`; the d: copy's to
  4000. Old servers may still sit on 4000/5173: `npx kill-port 4000 5173`.
- **Windows tools that fail on the original PC:** `tasklist`, `taskkill`, `wmic`. Use PowerShell
  (`Get-Process`, `Stop-Process`) and, from Python, `Popen.kill()`.
- **The two older skills** `.claude/skills/create-bnc-arc-logo` and `create-royal-enfield` push to
  `http://localhost:4000`, and the logo skill reads its script from `d:\BNC_ARC\…`. On a new machine change
  them to this checkout and port 4001, and add the "engine idle?" check before their push.
- **`.claude/settings.local.json`** holds the original machine's permission list, with `d:\` and
  `C:\Users\dsk01` paths in it. Review it on a new machine; it is personal, not part of the project.
- **Owner-specific folders.** The Recent Projects page watches folders chosen on the page (the owner's are
  on a `Y:` drive). Nothing about them is hard-coded; add your own there.

## 6. Which transport reaches Claude

The backend's own model calls — chat generation, reading an uploaded drawing, the quality critique — go
through one of two transports. The model is the same; what pays for it is not.

| | `LLM_TRANSPORT=cli` | `LLM_TRANSPORT=api` |
|---|---|---|
| Credential | `CLAUDE_CODE_OAUTH_TOKEN`, or an interactive `claude` login | `ANTHROPIC_API_KEY` |
| Billing | the subscription | per token |
| Model naming | aliases: `CLAUDE_CLI_MODEL=sonnet` | ids: `LLM_MODEL=claude-sonnet-4-6` |
| Per-call overhead | ~25 k tokens of CLI preamble | none |
| Speed | slower (~75 s for a simple plate) | faster |

**The key decides, automatically.** `useCliTransport()` in `llm/index.ts`:

| Configuration | Generation runs on |
|---|---|
| no `ANTHROPIC_API_KEY`, a CLI present | the **CLI** — this is the local default |
| `ANTHROPIC_API_KEY` set | **that key** — the usual hosted choice |
| no key, no CLI | neither; falls through to the keyless `LocalProvider` |
| `LLM_TRANSPORT=cli` | the CLI, overriding a key that is present |
| `LLM_TRANSPORT=api` | the key path, even with no key configured |

**Owner's rule (2026-12-02): localhost never uses the API.** On the dev machine, keep `ANTHROPIC_API_KEY`
and `ARC_WORKER_USE_API_KEY` commented out of `reverse-cad/backend/.env`, and set `LLM_TRANSPORT=cli` and
`ARC_ENGINE_TRANSPORT=cli`. AI mode then runs on the subscription too, because an AI request's
`transport: "api"` falls back to the CLI when there is no key. Only the live server holds the key. A key in
the local `.env` with `ARC_WORKER_USE_API_KEY=1` makes the ARC CLI bill that key. When the key's account
runs dry, a build dies mid-run with *"Claude Code: Credit balance is too low"* (request #191 did).

So the intended split needs no switching: locally the key is commented out of `.env` and everything runs on
the subscription with the MCP CAD tools; on a host, add `ANTHROPIC_API_KEY` and generation moves to the API
on its own. `llm/claude-cli.ts` is the transport; `llm/anthropic.ts` holds both and picks between them in
`post()` (the four auxiliary calls) and `callApi()` (generation). The matrix is covered by tests in
`llm/claude-cli.test.ts`.

**The ARC engine needs the CLI binary either way**, because it *is* the Claude Code CLI plus the MCP CAD
tools — no API key replaces that. But it authenticates two ways:

| | Engine authenticates with | Meters |
|---|---|---|
| default | an interactive `/login`, or `CLAUDE_CODE_OAUTH_TOKEN` | 2 with an API key set (key for chat, subscription for the engine) |
| `ARC_WORKER_USE_API_KEY=1` | `ANTHROPIC_API_KEY` | 1 — the whole app on the key, no subscription anywhere |

Verified 2026-12-01: an `ANTHROPIC_API_KEY` **takes precedence over a stored claude.ai login** — the CLI
says so itself ("claude.ai connectors are disabled because ANTHROPIC_API_KEY … takes precedence over your
claude.ai login"), and an invalid key fails the run with "Invalid API key" even on a logged-in machine. So
the flag really does move billing, it does not merely add a fallback.

The trap: without the flag, `buildChildEnv()` **removes** the key from the child, so a host given only an
API key gets an engine that refuses every job and reports "not logged in" — with nothing pointing at the
discarded key. The backend now logs a note at startup for that exact combination, and `inactiveReason()`
lists all three remedies.

Four things it does that are easy to get wrong if you touch it:

- **It deletes `ANTHROPIC_API_KEY` from the child.** That is the point — with the key present the CLI
  spends it and you are back on two meters. `buildCliEnv()`.
- **It runs the child in a scratch directory, never the repo root.** From the repo root the nested CLI
  loads this project's `CLAUDE.md`, its skills and `.mcp.json` — tens of thousands of tokens and a CAD MCP
  server — on a call that only has to describe a bracket. `--strict-mcp-config` keeps MCP out.
- **It strips `CLAUDECODE` and friends**, because the backend is often started from inside a Claude Code
  session and a CLI that sees them refuses to run at all.
- **Images are files, not content blocks.** The CLI has no image input: an uploaded drawing is written to
  the scratch dir and the prompt tells the model to `Read` that path. So vision needs `--allowedTools Read`
  and a turn budget above 1, which is why `maxTurns` is `images.length + 3`.

**Model ids are NOT shared between the transports.** The CLI resolves its own catalogue, and an API-style
id the subscription doesn't carry fails the whole call with *"It may not exist or you may not have access
to it"* — `claude-sonnet-4-5` does exactly that today. Use an alias on the CLI path.

### The toolbar's AI / ARC switch decides the path — not the server

Everything above is the server's *default*. In the app the user picks explicitly, and that choice wins:

| Toolbar | Endpoint | Runs on |
|---|---|---|
| **AI** + a key in API Settings | `POST /api/generate` with `provider`/`apiKey`/`model` | **that key's API** — "Premium" is Anthropic (`lib/settings.ts`), shown brand-free in the UI |
| **AI** with no key | `POST /api/generate`, no credentials | the server default (the CLI when no server key) |
| **ARC** | `POST /api/mcp-request` — `{prompt, effort, …}`, **never a key** | the ARC worker: **Claude Code CLI + the MCP CAD tools** |

So a key configured in the app must be honoured even on a server whose own default is the CLI, or the
switch would be a lie and the wrong meter would be billed. `resolveBaseProvider` does that, and
`resolveProvider`'s "prefer Anthropic for research" rule is narrowed so it cannot move an explicitly-chosen
key onto the subscription CLI. The one deliberate exception is **images with a provider that cannot see
them**: those still route to whatever can, because such a provider does not ignore the drawing, it invents
geometry from the text alone.

Verified 2026-12-01 on a server whose own default was the CLI: an AI request carrying a deliberately
invalid Premium key returned `401 invalid x-api-key` from the API rather than quietly succeeding via the
CLI — i.e. the key really is used.

**Both paths emit the DSL since 2026-12-02.** AI chat and ARC drawing→3D now compile through the
OpenCascade kernel, so a deployment needs no Python. Every provider sends `DSL_SPEC` and validates the
reply with `validateDsl` before returning it; `codeLanguage` comes back `"dsl"`.

The one exception is an **in-place edit of a model generated as CadQuery before that change**: the route
passes `language: "python"` (8th arg of `generate`), which switches the system prompt back to `CQ_SPEC`,
uses `extractPythonCode`, skips the DSL validator and compiles with the CadQuery executor. `python` +
`cadquery` are needed only for that; without them the request returns 200 with the code, no geometry and
a warning, which reads like a rendering bug.

Note: **Groq's free tier can no longer be used for generation.** `DSL_SPEC` is ~11,800 tokens and the free
tier checks prompt + `max_tokens` against a 12,000 TPM cap before generating, so every call 413s. The
CadQuery spec was ~6,100 tokens and fit. A paid tier or another provider is the fix — see the comment in
`llm/groq.ts`.
