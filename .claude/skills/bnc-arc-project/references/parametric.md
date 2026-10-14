# Parametric export, FCStd and imported STEP files

Read this before touching Export ▸ Parametric, Import STEP, the Parametric menu, FCStd export, or the
converter `reverse-cad/backend/tools/parametric/arc_parametric.py`, and before running the BNC CAD kernel
at all.

## Contents
1. What the owner wants from a parametric file
2. How the pieces fit
3. Running the CAD kernel: the discipline
4. Iterating on the converter fast
5. Imported STEP files
6. BNC CAD / FreeCAD 1.0.2 limits (measured)
7. Tests and fixtures

## 1. What the owner wants from a parametric file

- **Part Design, not Part.** A `PartDesign::Body` of Pad / Pocket / Revolution / Groove / Fillet /
  PolarPattern, as an engineer would build it in BNC CAD. ("you doing in parts, do in part design format")
- **Only the features the part needs.** One feature per real feature: one pad for a floor, not eight slices
  with the same sketch. ("do only what necessary, keep only necessary")
- **Neat, drawing-style sketch dimensions.** Every sketch fully constrained (0 degrees of freedom), the
  dimensions the drawing uses, round values before odd ones, unnamed unless the model names them, laid out
  outside the outline. ("give in neat and proper way like this", pointing at the 2D drawing)
- **Parametric or nothing.** A file with pieces kept as fixed geometry is not handed over as "parametric"
  (`notParametric()` in the frontend refuses it); the toast says what it is.
- **Honest report.** Deviations are measured and reported, never called "exact". What is true of the file
  without being a difference in the part goes in the report's `notes` (for example "joined by a Part Cut"),
  because the app's status line shows every note but only the first warning.
- **Leave the library alone.** The clean-up happens only when a model is exported or imported. Never run the
  converter over the whole library, and never rewrite stored models in bulk. If a wider regression run seems
  needed, ask first and name the models.

## 2. How the pieces fit

- **App, Export ▸ Parametric:** `frontend/src/cad/export/parametricPayload.ts` (`buildParametricBodies`)
  turns the model's feature tree into a payload. Features the converter cannot express travel as exact STEP
  (`rawId`). The backend (`backend/src/parametric-export.ts`) runs the converter in BNC CAD's command-line
  kernel and returns the FCStd and a report. `summariseParametricReport` writes the toast.
- **Converter** `arc_parametric.py` (edited in place, LF line endings; check with `ast.parse` before a run):
  `TreeConverter.norm` turns the tree into an IR (extrude, frustum, revolve, loft, helix, blend, raw, union,
  common, cut, polar), then `optimise`, then `emit` (a Part reference build), then `BodyBuilder.build`
  (PartDesign bodies, checked against the reference build). `SketchBuilder` constrains sketches.
- **Command line:** `cd reverse-cad/mcp-server && npx tsx src/parametric-cli.ts <model.dsl | model.step>
  <out.FCStd> [--report=r.json] [--keep-payload=p.json]`.
- **Script style matters as much as the converter.** A part written the way it is modelled by hand
  (modeling.md §5: partial revolves with `angle`, one `subtract` of a box to trim, `circularPattern` of one
  feature, `subtract(outside, cavity)` last) exports as a short, clean tree. The same solid written as
  full-turn tori cut by wedges does not.

### What the owner sees when an export is not parametric, and where to look

| Message (status line) | Meaning | Look at |
|---|---|---|
| "Not downloaded: nothing in this part could be written as a sketch-driven feature …" | `stats.sketches === 0`: no feature was read at all | Is the model free-form? Or does it use a construct the converter does not know? Those travel as exact STEP (`rawId`, set in `buildParametricBodies`). |
| "Not downloaded: N pieces of this part could only be kept as fixed geometry (x % sketch-driven)" | `stats.raw_leaves > 0` | Which payload nodes carry `rawId` (`--keep-payload`), and the report's `warnings` / `notes`. Teach the converter the construct, or write the script by hand-modelling style. |
| "… feature tree does not compute in the CAD kernel, so its solid was read instead" | The tree failed in BNC CAD (`broken()`) and the solid was read like a STEP | The trace (`ARC_PARAM_DEBUG`) for the failing feature. |
| "FCStd written, but NOT parametric …" | The older wording of the first case, from before such files were refused | — |

A modelling standard loaded through the Parametric menu applies to every conversion until it is reset
(README, "Parametric: editable STEP, modelling standard, drawing check").

## 3. Running the CAD kernel: the discipline

The owner stopped background batches because the PC got stuck ("you dont test in background for now system
getting stuck") and chose: **one at a time, low priority**.
- ONE kernel job at a time, at the lowest CPU priority, in the foreground. Never parallel, never a batch over
  many models.
- No BNC CAD GUI windows and no GUI screenshots (they raise a window over the owner's work) unless asked.
- Before every run, check that no kernel is running: `Get-Process -Name BNCCADcmd,BNCCAD` must be empty. An
  interrupted session once left one running for 20 minutes, and it overwrote the next run's files. A FreeCAD
  GUI window the owner has open is not a kernel job.
- Start the kernel with `ARC_PARAM_PARENT=<runner pid>`: the converter then ends itself when its runner dies.
- `python .claude/skills/bnc-arc-project/scripts/run_low_priority.py --timeout 900 "<BNCCADcmd.exe>" <script>
  [args]` does all of this. It refuses if a kernel runs, uses the idle priority class, ties the kernel to
  itself, and kills it on timeout with `p.kill()` (`taskkill` fails on the original PC).
- A job longer than about 10 minutes cannot be watched in one foreground call. Run it as ONE background job
  and wait for its notification; never start a second.
- The export test file takes longer than 10 minutes: run it in batches with `npx vitest run
  src/parametric-export.test.ts -t "<name>"`.

## 4. Iterating on the converter fast

1. Run `parametric-cli.ts <dsl> out.FCStd --keep-payload=p.json` ONCE. It takes minutes, because it builds
   the model in the app's kernel.
2. Then rerun only the converter against the kept payload through `run_low_priority.py` (about 35 s for the
   Model Mania knob).
3. Debug aids: `ARC_PARAM_DEBUG=<trace file path>` appends a timed trace to that file;
   `ARC_PARAM_KEEP=<x.FCStd>` (only together with `ARC_PARAM_DEBUG`) keeps the document of a body that
   failed.
4. Check a result by opening it in the kernel (a script that lists the tree, each feature's values, and each
   sketch's plane, degrees of freedom and dimensions), not only by the report numbers.

## 5. Imported STEP files

The owner's rules (2026-10-12):
1. Importing a STEP never ends in "could not be made editable".
2. Converting to parametric hands over a parametric file or nothing.

How it is done:
- **Script (app):** what is read becomes features; round holes are read on their own first (`by_holes`, so
  the part gets `Hole diameter …` parameters); what cannot be read is kept as `box(w, d, h,
  "imported:<key>")`. The piece's own STEP is stored in `backend/assets/imported-solids/<key>.step` and
  served at `/api/imported-solid/<key>`. That is exact geometry in the app, never an approximation. As a last
  resort the part is kept whole (`script_kept`).
- **File (FCStd):** `by_layers`: slice along the direction most of the surface runs along, draw each slice as
  the cut shows it, one pad per run of equal slices. The deviation is reported. 32 slices (`LAYERS`) measured
  0.22–0.57 % by volume on three production mouldings; 40 was not better; 66 made a Pad fail.
- **Direct fix:** for an imported part, mismatches with the drawing are corrected on the B-rep itself (see
  app.md, "Report and direct fix").
- **"The CAD kernel keeps stalling"** was a silent build phase, not a hang. A daemon thread now touches the
  progress file every 5 s and `phase()` names reading / building / checking / writing. Read the trace before
  blaming the file. The README has the full story.
- **Test converter changes on real mouldings** (the owner's are 0.2–5 MB production STEP files), read-only
  and copied to scratch, as well as the fixtures.

## 6. BNC CAD / FreeCAD 1.0.2 limits (measured)

- `PartDesign::Boolean` of two bodies that both have free-form faces does not finish (250 s then a Null
  shape, next time a hang). `Part::Cut` of the same bodies takes under a second, so the converter joins such
  bodies with a Part Cut (`BodyBuilder.part_cut`) and says so in the notes.
- A fillet of two sizes whose edges meet at a corner exists only as ONE `Part::Fillet` with a size per edge.
  Sequential PartDesign Fillets fail in either order, and so does the fillet after `Refine`: try the body as
  built first.
- Region fillets on the Part reference build need a `Part::Refine` of the parent first.
- `PartDesign::Pad` on a slice lying flat on the body, with its outline within about 1 µm of the slice
  below, returns the body UNCHANGED with no error. Detect it by volume and redo it as
  `Type="TwoLengths", Length2=0.002`. Fuzzy 1e-3 is worse than none.
- Joining 30+ stacked pads in one fuse hangs: fuse two at a time.
- Spline sketches held by their poles cost 35–117 s per sketch. One `Block` constraint per spline takes
  0.2 s.
- A cut through free-form faces closes only to its corners' tolerance (about 0.09 mm): draw each edge between
  the wire's vertices or the sketch is "not closed".
- The app's kernel and FreeCAD disagree on some booleans (modeling.md §9). A script the converter wrote is
  checked by rebuilding it in the app (`backend/src/script-check.ts`, `build-cli --volume`) before it is
  returned.

## 7. Tests and fixtures

- `reverse-cad/backend/src/parametric-export.test.ts`: real kernel runs, slow. Run in batches with `-t`. The
  knob test uses `backend/tools/parametric/fixtures/knob-shell.payload.json.gz` (expects 2 bodies, 13 fully
  constrained sketches, a Part Cut, a mixed fillet R1/R0.9).
- `reverse-cad/frontend/src/cad/drawing-check.test.ts`: covers the toast text summaries.
- The session scratch folder is wiped when a session restarts. Keep anything worth keeping in the repo
  (fixtures under `tools/parametric/fixtures/`, tests beside the code).
