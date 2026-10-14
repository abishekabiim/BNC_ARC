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
3. Point the MCP server at THIS checkout: edit the repo-root `.mcp.json`. On the original machine it points
   at `d:/BNC_ARC/...`, an older second copy. Use your own absolute path:
   ```json
   { "mcpServers": { "bnc-arc-cad": { "command": "node", "args": [
       "C:/path/to/BNC_ARC/reverse-cad/mcp-server/node_modules/tsx/dist/cli.mjs",
       "C:/path/to/BNC_ARC/reverse-cad/mcp-server/src/server.ts" ] } } }
   ```
   The backend's ARC engine runs `claude -p` with the repo root as its working folder, so it uses this
   file too. With a wrong path the engine starts with no CAD tools and every request fails.
4. `cp reverse-cad/backend/.env.example reverse-cad/backend/.env`, then **comment out the line
   `ANTHROPIC_API_KEY=sk-ant-`** (or put a real key there). Left as it is, the non-ARC engine picks Anthropic
   with an invalid key instead of falling back to the keyless local engine. Nothing in `.env` is required for
   the ARC engine. On the original machine no `ARC_*` setting is overridden, so the defaults ARE the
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
