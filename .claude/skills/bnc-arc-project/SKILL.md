---
name: bnc-arc-project
description: >
  For Claude Code sessions working ON the ANVIL DRAW 3D project (formerly BNC ARC) (not for the unattended ARC worker run, which
  follows backend/worker/ARC_WORKER_PROMPT.md and should not load this). How to set up, run, operate and
  change the BNC ARC reverse-CAD app (reverse-cad/: React + Three.js
  frontend on :5174, Express backend on :4001, the ARC engine = headless Claude Code worker that turns 2D
  drawings into 3D models, the OpenCascade kernel, the BNC CAD / FreeCAD parametric converter, and the part
  library) the way it works today, with the project owner's standing rules. Use this skill whenever you work
  in this repository, even if the request does not name it: setting the project up on a new machine,
  starting or checking the app, answering "status", building or fixing a 3D model from a drawing by hand,
  changing the engine or its worker prompt, the DSL or kernel, Import STEP, Export ▸ Parametric / FCStd /
  STEP, the Report or direct fix, the Display/viewer, Recent Projects, or any UI.
---

# ANVIL DRAW 3D (formerly BNC ARC): working on the project the way it works now

The app was renamed from BNC ARC to **ANVIL DRAW 3D** on 2026-10-15: the name people see (top bar, browser tab,
chat, report PDF, drawing title block, file metadata, default download name `anvil-draw-3d-model-…`). Inside
the code the old name stays on purpose: the repo folder, the MCP server id `bnc-arc-cad` (tool names in the
worker's allow-list), localStorage keys (renaming them would lose saved settings), temp folders and the queue
file. The engine is still called ARC. Use the new name in anything users see.

ANVIL DRAW 3D takes a prompt, or a 2D engineering drawing (image, PDF or SVG), and produces an exact, editable 3D model
in the browser. That model can be exported as STEP/STL or as a parametric BNC CAD (FreeCAD) file, and
checked against the drawing in a dimension report. This skill holds what is not obvious from the code: how
the pieces fit, the rules the project owner has set (each learned from a model or a run that went wrong),
and the traps that have already cost hours. The code, `reverse-cad/README.md` and
`backend/worker/ARC_WORKER_PROMPT.md` hold the detail. Read them rather than guessing.

## The system

| Piece | Where | Notes |
|---|---|---|
| Web app | `reverse-cad/frontend`, Vite on **5174**, `/api` → 4001 | Builds models in the browser with OpenCascade (WASM, in a web worker) and draws them with Three.js. Top bar: Export, Import STEP, Parametric, Report, Display. |
| Backend | `reverse-cad/backend`, `npm run dev` (tsx watch) on **4001** | Request queue (`%TEMP%/bnc-arc-mcp-queue.json`), live stream to tabs (SSE), auto worker, part library, parametric export. |
| ARC engine | `backend/src/mcp-worker.ts` + `backend/worker/ARC_WORKER_PROMPT.md` | Runs `claude -p` in the repo root with the `.mcp.json` tools; one request at a time. |
| MCP server + CLIs | `reverse-cad/mcp-server/src` | Tools for the engine; `build-cli.ts` (gates), `render-cli.ts`, `ask-cli.ts`, `parametric-cli.ts`, `validate-cli.ts`, `sharp-cli.mts`, `occt-names.mts`. |
| CAD kernel for files | BNC CAD `BNCCADcmd.exe` (FreeCAD 1.0.2) | Runs `backend/tools/parametric/arc_parametric.py`. Heavy: see the kernel rule below. |
| Part library | `reverse-cad/backend/assets/references/<slug>/` | `cad/<slug>.dsl`, `target.json`, `report.json`, `image/`, `SKILL.md` (history), `previous/`. Not in git. |

A 2D → 3D request: drawing in chat (engine ARC) → queued → worker claims → library checked by drawing → the
draft angle asked if needed → script written → `build-cli` gates → report file → ONE push (refused while the
report lists a missing callout) → every listening tab builds it → done → filed in the library under the part
name. Details: [references/engine.md](references/engine.md).

## At the start of a session: look before touching

```bash
curl -s http://localhost:4001/api/worker/status    # busy? current request? auth ok?
curl -s http://localhost:4001/api/preview/status   # clients = owner's tabs listening; lastPushAt
git status --short | head                          # a large uncommitted state is normal here: never "clean" it
```

If nothing answers, start the servers ([references/setup.md](references/setup.md) §3). If the engine is
busy, do not load the app page, edit the frontend, push a model, or start a second backend until it is idle.
Each of those disturbs the running build (reasons below).

## The owner's standing rules

Each rule came from something that went wrong. The reason is given so you can apply the rule to cases it
does not name.

**Models: accuracy first**
1. **Accuracy over speed.** No time pressure on a build: the engine's instructions budget turns, never
   seconds (a 30-min safety kill, `ARC_WORKER_TIMEOUT_MS`, ends a runaway run). Effort stays High, and the
   `build-cli --expect=WxDxH` gate is never skipped or softened. Never report a match
   that a gate did not give. The owner chose this explicitly after seeing the time it costs; if builds are
   too slow, the lever is the model set in Claude Code, not the checks.
2. **The model is the drawing, callout for callout.** Every callout and dashed line is accounted for (an
   unexplained one is a missing feature). Holes are told apart from gaps. Sketches use the arcs as drawn,
   repeated features keep their count, and the outline matches the drawing's outline station by station.
   A model that passes size and hole checks but has a feature of the wrong kind is wrong.
3. **Validate against the drawing in about five passes:** overlay the built mesh on the drawing, diff the
   outline column by column, look from outside with edges drawn and from below, and ray-probe shells. One
   build-and-check pass has never been enough. First, stand the part as the drawing stands it: the
   pictorial's vertical is Z, and the front view's face looks −Y. A scan turned 90° on the page is read
   with its title block and text upright before any of that (cell base rubber, 2026-10-29). Build in any frame, then turn the part
   at the end of the script. `render-cli.ts x.dsl view.png` shows it as the app does; it must read like the
   pictorial.
4. **Plastic and cast parts have draft on every wall.** The angle comes from the prompt, then the drawing,
   otherwise ASK the user (the engine's only allowed question). The draft is geometry (`draft()`), and is
   verified on the solid (`build-cli --measure` prints the tilted faces).
5. **No sharp edges.** Every undimensioned edge gets the minimum radius, 0.5 mm by default:
   `fillet(part, RMIN, "break")`, gated by `build-cli --min-radius`. A drawn callout keeps its own form:
   inside corners and castings get fillets, machined outer edges and lead-ins get chamfers.
6. **Fix the cause for every object.** When a model shows something the drawing does not (stray lines,
   missing fillets), fix it one level up (kernel, engine prompt, DSL reference) so the next drawing does not
   fail the same way. A value that cannot be made at the drawing's size is made as close as fits, and SAID
   (in the reply and as a mismatch in the report), never hidden.

Full modelling rules, gates and kernel pitfalls: [references/modeling.md](references/modeling.md).

**Delivery and the owner's screen**

7. **One push per request, and it is final.** Check `clients` in the push answer: 0 means nobody saw it (the
   app does not replay on reload), so wait for a tab and push again.
8. **Never push while the engine is busy.** Pushes are credited to the active request; a wrong drawing once
   got filed under another part.
9. **Editing the frontend reloads every open tab and empties the viewport**, and a page load abandons a
   running ARC build. Check the engine is idle first, finish all frontend edits, then push the model back as
   the last step. CSS-only edits do not reload.
10. **Loading the app page cancels a running build.** Check things in a headless page with
    [scripts/app_check.mjs](scripts/app_check.mjs), which stubs that call and isolates the live stream.
11. **"status" means exactly three lines:** what is going on, which step is running now (with elapsed time),
    and the estimated time to push. No recap, no offers.
    [scripts/arc_status.mjs](scripts/arc_status.mjs) prints them.

**The library and the machine**

12. **Never change the library in bulk.** No converter or rebuild runs over every stored model, and stored
    models are not rewritten unless the owner asks about that part. When one is changed, keep the old script
    in `previous/` and add a dated line to its `SKILL.md`.
13. **Folders are keyed on the part NAME alone** and overwritten without backup. Compare the drawings in
    `image/` before reusing a folder, and qualify generic names ("72x35 eye-rib bracket").
14. **CAD-kernel runs: one at a time, lowest priority, in the foreground, no GUI windows.** Check that no
    kernel is already running, and ask before any wider regression run.
    [scripts/run_low_priority.py](scripts/run_low_priority.py) enforces this. Kernel batches made the
    owner's PC stick while they worked.
15. **Never start a second real backend.** The queue file is shared. Test engine changes against a stub
    backend (engine.md §6).

**Files the app produces**

16. **Parametric export is Part Design, minimal and neat.** One feature per real feature, fully constrained
    sketches with drawing-style round dimensions, and parametric or nothing.
    [references/parametric.md](references/parametric.md).
17. **An imported STEP is always editable.** What cannot be read as features is kept exactly
    (`box(w,d,h,"imported:<key>")`); a parametric download contains no fixed geometry.
18. **The report is honest.** Each row says how it is known (measured at a named place / on the solid /
    parameter / engine), mismatches are shown, even our own, and it downloads as a real PDF.
19. **New UI follows the Nemi LMM theme:** one green ramp, Space Grotesk + IBM Plex Mono, no rounded
    corners. [references/app.md](references/app.md) §3.
20. **Top bar ▸ Type decides what kind of object is made** (owner, 2026-10-21): Part design, Sheet metal or
    Assembly. It goes with every request and sets the Export menu:
    - Part design and Assembly offer STEP, STL, Parametric, STP and 2D Drawing.
    - Sheet metal offers the same plus DXF.

    Sheet metal is built with `sheet()`. It has **no fillets** (refused in the DSL), and a plain part **must
    unfold** (Unfold, DXF, a flat-pattern page). A FORMED part (emboss, louver, drawn) is sheet metal that
    cannot unfold. **Unfolding follows the class read from the solid on screen** (`cad/sheet-unfold.ts`):
    bent and flat unfold, formed does not, and a part of varying thickness is "not sheet metal". The flat
    pattern carries every cut made after bending and every joined part. An assembly is `assembly(body(…), …)` with every part separate and a parts list.
    The Type stays set between requests, so it cannot make a part something it is not: a drawing that is
    plainly a moulding or casting (rubber, plastic, cast metal; a thickness that is not one value; draft or
    fillet callouts) is built as part design and the reply says so (2026-10-29: an EPDM pad sent as sheet
    metal lost its draft and every round).
    [references/modeling.md](references/modeling.md) §10, README "Type".

## Working with the owner

- Answer what was asked. When they write "tell me the reason alone", give the reason and stop. When they
  name a file format or a place ("download it as PDF", "save it in …"), deliver exactly that, in one click
  from where they pointed.
- Lead with the result. Report failures plainly with the evidence, and say what was not verified.
- Their messages often come with a screenshot of the app. Read the screen state (greyed buttons, badges,
  toasts) before assuming the code is wrong; often the tab was reloaded or a stream had dropped.
- Commit only when asked. A large uncommitted working tree is the normal state of this project.

## Where to go next

| Task | Read |
|---|---|
| Install on a new machine, or "works there, not here" | [references/setup.md](references/setup.md) |
| Build or fix a model from a drawing yourself | [references/modeling.md](references/modeling.md) |
| Sheet metal, stamped / drawn parts, press tools: bend radius, K-factor, gauge, blank, die sizes | `reverse-cad/backend/worker/SHEET_METAL_FORMING.md` (the owner's forming books, 2026-11-14) and [references/modeling.md](references/modeling.md) §10 |
| Change the engine, explain an engine message, "status" | [references/engine.md](references/engine.md) |
| Export ▸ Parametric, FCStd, Import STEP, the converter, any BNC CAD run | [references/parametric.md](references/parametric.md) |
| Any UI or viewer work, Report, direct fix, Display, Recent Projects | [references/app.md](references/app.md) |
| See or click the running app without disturbing the owner | [scripts/app_check.mjs](scripts/app_check.mjs) (usage at the top of the file) |

Already in the repo, and more detailed than this skill:
- `reverse-cad/README.md`: run instructions and a section per feature (Report, parametric export, draft
  angle, minimum radius, imported STEP, direct fix, Recent Projects, Display).
- `reverse-cad/backend/worker/ARC_WORKER_PROMPT.md`: everything the engine is told.
- `reverse-cad/backend/src/dsl-spec.ts`: the DSL reference the engine reads.
- `reverse-cad/backend/.env.example`: the `ARC_*` settings (a few more are read in `mcp-worker.ts`
  `loadWorkerConfig`).

## Tooling traps on Windows (Claude Code's Bash is Git Bash)

- A single Bash command of about 10 KB or more fails to parse, and heredocs eat backslashes (`\\n` becomes a
  newline). Write scripts and patches with the Write tool, then run them with a short command.
- An argument starting with `/` is rewritten into a Windows path (`/api/x` becomes
  `C:/Program Files/Git/api/x`). Prefix the command with `MSYS_NO_PATHCONV=1`, or pass full `http://` URLs.
- `tasklist`, `taskkill` and `wmic` failed on the original machine: use PowerShell `Get-Process` /
  `Stop-Process`, or `Popen.kill()` from Python.
- On Windows, Node can print `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)` when a script calls
  `process.exit()` with a fetch socket open. The work was done; set `process.exitCode` instead.
- `sharp` (image crops, picture comparison) is installed in `reverse-cad/backend/node_modules` only.
- Python may be `py` rather than `python` on Windows. The bundled Node scripts need Node 22 or later.
- Quote script arguments that contain `[ ]` or `|` (`"click:[data-role=report-pdf]"`): Bash may glob
  them and PowerShell parses them.
- The session scratchpad is wiped when a session restarts. Anything worth keeping goes in the repo.
- Moving a file you created out of the repo with `mv` is fine, but do not work around a refused deletion by
  another route.

## Keeping this skill true

When the owner sets a new rule or a lesson is learned, update this skill in the same change. If the engine
must follow the rule too, also update `ARC_WORKER_PROMPT.md` (and the task text in `mcp-worker.ts` if it
is a step). Date the change and say why, as the rules above do. A rule nobody can trace back to its reason
gets dropped or misapplied.
