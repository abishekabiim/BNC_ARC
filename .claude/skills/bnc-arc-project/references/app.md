# The web app: features, look, and changing it safely

Read this before changing `reverse-cad/frontend` (any UI, the viewer, the Report, the direct fix, Display,
Recent Projects), or when the owner says something in the app "is not working".

## Contents
1. Editing the frontend reloads the owner's tab
2. Checking the app without disturbing anyone (`scripts/app_check.mjs`)
3. The look: Nemi LMM theme
4. Report: the 2D drawing against the 3D model
5. Direct fix: editing the STEP where the drawing differs
6. Display: shaded with edges, shaded, wireframe
7. Recent Projects
8. Project documents (PDFs)
9. Where things are in the frontend

## 1. Editing the frontend reloads the owner's tab

`frontend/src/App.tsx` exports a helper beside its component, so it is not a React Fast Refresh boundary.
Saving App.tsx, or any non-component module it imports (`cad/*.ts`, `lib/*.ts`, `api.ts`, `Viewer.tsx`),
makes Vite **reload the whole page in every open tab**. The app deliberately does not replay the last model,
so the owner's viewport comes back EMPTY (Export and Report greyed out). And a page load calls
`POST /api/mcp-requests/cancel`, which **abandons a running ARC build**.

So:
- Before the first frontend edit, check `GET /api/worker/status`. If `busy` is true, wait (or tell the owner).
- Finish ALL frontend edits, then, as the LAST action, push back the model the owner should see
  (`POST /api/preview` with `{dsl, report}`, after checking the engine is idle) and read `clients` in the
  answer. If it is 0, say so.
- CSS-only edits hot-swap without a reload. Backend edits restart the backend but do not reload the page.
- Hot reload also delivers: a new page or button is in the owner's tab the moment its file is saved, and
  they try it at once. Anything that can delete or change data must be safe from its first save.
- When the owner reports "X is not working" next to a greyed-out control, first find out what state their tab
  is in (`GET /api/preview/status`: `clients`, `lastPushAt`) before assuming the code is wrong.

## 2. Checking the app without disturbing anyone

There is no browser tool in these sessions, but headless Edge driven over the DevTools protocol works:

```bash
node .claude/skills/bnc-arc-project/scripts/app_check.mjs <out dir> <model.dsl> style:edges zoom:4 shot:edges "click:[data-role=report-button]" "click:[data-role=report-pdf]" save:report.pdf
```
(One line, arguments with `[ ]` quoted; Node 22+; `EDGE_PATH` if Edge is installed elsewhere.)

It opens its own profile with a stand-in live stream (nothing reaches other tabs or the library), stubs the
cancel call, slows `requestAnimationFrame` so the software-rendered 3D view does not starve the page's
kernel, catches downloads, and takes pictures of the viewport. Then Read the PNGs. Notes:
- The geometry kernel needs 20–50 s to load headless; a 130k-triangle part takes about 50–100 s to build.
- A scripted `.click()` does not update React synchronously: wait about 500 ms before looking for what it
  opened.
- Useful selectors:

  | What | Selector |
  |---|---|
  | Status line (toast) | `.toast-error` |
  | Display menu | `[data-role=display-button]`, then `[data-role=display-edges\|solid\|wireframe]` |
  | Report menu | `[data-role=report-button]`, `[data-role=report-pdf]`, `[data-role=report-view]` |
  | Export menu | `.topbar-right .export-wrap > button.tb-btn` (text "Export"), items `.export-menu .export-item` |
  | Import STEP file input | `.topbar-right > input[type=file][accept=".step,.stp"]` (set with `DOM.setFileInputFiles`) |
  | A part (Edit tab open) | `.parts-panel-row .parts-panel-main` |
  | Params | `.param-list > *` with `.param-name` / `.param-num` |
- To compare two pictures pixel by pixel, `sharp` is installed in `reverse-cad/backend`. Run the comparison
  script from there.
- To look at a PDF, render its pages with pypdfium2 and Read the PNGs (the Read tool cannot open PDFs here).

## 3. The look: Nemi LMM theme

The owner asked for the brand theme "very accurate like in the folder" (Nemi LMM design sheet). Every new UI
follows it:
- **One hue.**

  | Token | Value |
  |---|---|
  | Ink black | `#000000` |
  | Ink teal | `#0A2426` |
  | Green 900 | `#05231A` |
  | Green 800 (signature surface) | `#0B4A38` |
  | Green 700 | `#0E7355` |
  | Green 500 (the ONLY accent) | `#10A37E` |
  | Sage 300 | `#7FC0AC` |
  | Green 050 | `#DCEBE4` |
  | Paper (type on dark, callout blocks) | `#ECE7D0` |
  | Ink 900 | `#2A2B2B` |
  | Label grey | `#8A8A85` |

  No red, amber, blue or purple in the chrome: an error is a paper callout with an emerald left rule; a
  warning is sage.
- **Two typefaces:** Space Grotesk for headings and body (sentence case); IBM Plex Mono for labels, buttons,
  tabs, chips and data (UPPERCASE, tracked about 0.08em).
- **No rounded corners** (chips 2px). Cards may have a snipped top-right corner and an index tag `[001]`. The
  only gradient is 135° black → ink teal.
- The tokens are in `:root` of `frontend/src/styles.css`; hand-written overrides go in the last section
  ("NEMI LMM THEME LAYER" and the sections after it). Use the tokens, not hex values. Model content keeps its
  own colours (part colours, the XYZ axes, the wall-thickness heat map).

## 4. Report: the 2D drawing against the 3D model

Top bar **Report ▾ → Download PDF** (one click, a real PDF) or **View report** (a window with "Compare with a
drawing", CSV and the direct fix). It is enabled whenever anything is on screen. It shows the drawing, the
model's pictures and measurements, and every callout with its status (ok, mismatch, missing, corrected,
added, removed, unclear).

Honesty rules (both were mistakes once):
- Each row says HOW it is known:
  - **measured**: only at a place the row names (`at: {axis, from, to}` flat faces, or `{axis, overall:
    true}`), or a hole in the callout's count;
  - **on the solid**: a radius that merely exists somewhere;
  - **parameter**: the script's value;
  - **engine**: what the engine read.

  A value that exists somewhere on the part is not a measurement of a callout: "32 handle width" once read
  as measured because the part's height was also 32.
- Deviations are shown as mismatches, even our own (the knob's R0.9 boss root): the owner asked to see them.

The engine writes the report during a build (`report.json` in the part folder; it travels with a push as
`report`). Files: `frontend/src/cad/dimension-report.ts`, `cad/model-facts.ts`, `cad/export/reportPdf.ts`,
`components/ReportPanel.tsx`, `components/ReportMenu.tsx`, `backend/src/drawing-check.ts`.

## 5. Direct fix: editing the STEP where the drawing differs

The Report window's section "Correct in the model" plans an edit of the solid for every mismatching row, or
says why not. "Fix N in the model" applies them and re-measures; Export ▾ → STEP gives the corrected file;
"Undo the direct fix" restores it.
- Edits are three forms of `offset()`: `offset(p, d, "z", at)` (flat faces at a position move, with their
  rounds), `offset(p, d, "x", at, "above"|"below")` (cut and stretch / shorten), `offset(p, d, "r", radius)`
  (round faces resized). Kernel: `OcctOps.moveFaces / stretch / resizeRound`. Planner:
  `frontend/src/cad/direct-fix.ts`.
- Refused, with the reason per row: fillet radius, angle, a length with no place (`at`), a missing feature,
  weight, shortening where the cross-section is not constant. Every edit is proven by a trial build before it
  is kept. Nothing is edited by guess.

## 6. Display: shaded with edges, shaded, wireframe

Top bar **Display ▾** (also the Edit tab's display buttons; the choice is kept in localStorage):
- **Shaded with edges:** every edge of the part in dark lines (light on very dark parts), including tangent
  edges where fillets end. No seams and no triangles.
- **Shaded:** faces only; the default.
- **Wireframe:** still the mesh triangles, not a CAD wireframe (that would need silhouette lines; not built).

How (`frontend/src/cad/feature-edges.ts`, `components/featureEdgeLines.ts`):
- Edges are read from the mesh: the kernel meshes face by face with no shared vertices, so a triangle side
  used once is on a face outline. Where two different faces meet there it is an edge; where a face meets
  itself it is a seam. A mesh without faces (STL) gets creases above 30°.
- Lines are children of their mesh, so they follow moves, explode, hide and resize.
- `polygonOffset` does NOTHING in this viewport: it uses a logarithmic depth buffer and the shader writes
  the depth. Faces are pushed back in their own shader instead (`pushFacesBack`).
- The post-processing chain has no anti-aliasing, so lines are 1 px like the silhouettes.

## 7. Recent Projects

A left-nav page listing the objects downloaded from the app, and files in folders the user chooses to watch.
- A download is named after the object (the engine's part name, else the imported file's or project's name,
  else the prompt), never "create-a-3d-model-…".
- Nothing in a watched folder is ever written, renamed or removed; "remove" hides an entry.
- Store: `backend/assets/recent-projects/` (gitignored); code `backend/src/recent-projects.ts`,
  `frontend/src/components/RecentProjectsPage.tsx`; previews rendered offscreen
  (`frontend/src/lib/thumbCapture.ts`).

## 8. Project documents (PDFs)

"How it works" (A4 portrait) and "Flow charts" (A4 landscape) are built from
`reverse-cad/docs/pdf-source/` with `node build.mjs [flow|how|all] [out dir]` (HTML → PDF through headless
Edge). The owner wants documents saved where they say (theirs go to their Desktop `abi` folder), in the file
format they name, and proofread by rendering every page to a picture.

## 9. Where things are in the frontend

| Area | Files |
|---|---|
| App shell, top bar, flows | `src/App.tsx` (large) |
| 3D viewer | `src/components/Viewer.tsx`, `InspectorToolbar.tsx` (Edit tab), `viewer-constants.ts` |
| Kernel (OpenCascade WASM) | `src/cad/kernel/occt/ops.ts` (all operations, tessellation `toMesh`), `evaluate.worker.ts` |
| DSL → tree | `src/cad/dsl.ts`, `executor.ts`, `evaluate.ts` |
| Menus | `ExportMenu.tsx`, `ParametricMenu.tsx`, `ReportMenu.tsx`, `DisplayMenu.tsx` |
| Chat | `components/ChatPanel.tsx`, `LeftPanel.tsx` |
| Tests | `npx vitest run` from `reverse-cad/frontend` (about 35 s); kernel tests under `src/cad/kernel/occt/*.test.ts` start the real kernel in Node |

Type-check with `npx tsc --noEmit -p .` in `frontend`, and the same in `backend`.
