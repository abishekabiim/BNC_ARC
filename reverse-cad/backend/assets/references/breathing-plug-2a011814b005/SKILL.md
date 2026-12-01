# Breathing plug 2A011814B005

Folder `breathing-plug-2a011814b005` · 2D → 3D build from an uploaded drawing / image · created 2026-10-29 05:46 by the ARC auto worker.

## Show it

Push `cad/breathing-plug-2a011814b005.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
`target.json` so the app's Dimensions check can verify it.
When `report.json` is here (every callout of the drawing against this model), send its content as `report`
in the body of the push, so the app's Report button shows the table for this model.

## Before you trust this model

`target.json` records what the DSL built, not proof that it matches the drawing. Size and hole
counts cannot see SHAPE — a groove modelled as a rail, fins modelled as a solid, or a fillet cut
the wrong way all pass those checks. If the model is being revised, re-validate it:

1. Account for EVERY callout on the drawing and every dashed line — an unexplained one is a
   missing feature, not a redundant number. Check what each dimension's extension lines span;
   a number may be a chain dimension, not an overall size.
2. Measure the drawing's OUTLINE into a table of (height, half-width), build, re-measure the
   model against that table, fix the largest disagreement, and repeat — about five passes.
3. The isometric is the authority on FORM; the orthographic views on NUMBERS.

## Reference

- Prompt: (reference image only — model the attached image)
- Images: `image/breathing-plug-2a011814b005-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 18 × 20.33 × 14.75 mm (W × D × H) · mass 3 g · Injection moulded plastic (bought out, Ortac / Porvent)
- Source of the numbers: only Ø12 is dimensioned; every other size is scaled off the front view against it (line centres, 14.886 px/mm)

## Revision history

- 2026-10-29 05:46 — request #61: built from the attached reference image (breathing-plug-2a011814b005-1.jpg); pushed model saved as `cad/breathing-plug-2a011814b005.dsl`; drawing dimensions 18 × 20.35 × 14.6 mm (W × D × H) · mass 3 g · Injection moulded plastic (bought out, Ortac / Porvent).
- 2026-10-29 — user (the Report PDF, rows 4, 5, 14, 15 MISMATCH): "if you find any mismatch, solve the mismatch and
  make the model accurate". Re-measured and rebuilt (old script, report and target in `previous/`, suffix
  `2026-10-29-whole-pixel-no-thread`):
  - Scale: the first build read whole pixels (Ø12 = 179 px, 14.92 px/mm). Line centres to 0.1 px, averaged over
    10-40 rows: Ø12 = 178.63 px (spigot sides and extension lines agree), 14.886 px/mm. Hex AF 267.70 px = 17.98
    (the 17.93 was the reading error, 18 stays); hex 5.62, collar Ø17.15 x 3.03, ring under the collar 13.48 x
    1.01, spigot 5.09 (was 5.0), overall 14.75 (was 14.6). Hex corners R1.46 (tangent lines 0.729 from each
    vertex = 0.5 r). The drawing draws no draft (sides vertical to 0.02 px).
  - NOTE 1 M12 x 1.5: cut with thread() (ISO profile, minor Ø10.16) — the first build left Ø12 plain and called
    it cosmetic. thread() itself had never worked (it returned a plain cylinder); fixed in the kernel the same day.
    The thread is not drafted. 0.3 x 45° end chamfer (front view 0.31; pictorial 0.30 x 0.31), blended R0.15 into
    the end face.
  - The ring under the collar is the O-ring of note 3: its ends are full semicircles tangent to the collar face.
    Own body, OD 13.48 x cord 1.01, seated unstretched on a Ø11.46 seat (hidden; added).
  - Vent bore from the pictorial's ellipses (fit4 method: view 54° off the axis, 14.74 px/mm from the Ø12
    ellipse): mouth Ø8.19 -> Ø7.60 at 0.32 deep = 0.3 x 45° into a Ø7.6 bore. No floor is drawn, and one within
    5.8 mm of the mouth would show, so not the 4 deep of the first build; built THROUGH (a breather passes air) —
    still "unclear" in the report, slider 6..14.75.
  - Gates: 17.99 x 20.33 x 14.75, hole R3.8 x1, sharp edges PASSED (2 steps of 0.31; 22 edges on the thread's
    form left as they are), volume 2248.5 mm3 = 2.56 g in PA66. Build 35 s.
- 2026-10-29 06:48 — request #62: built from the attached reference image (breathing-plug-2a011814b005-2.jpg); pushed model saved as `cad/breathing-plug-2a011814b005.dsl`; drawing dimensions 18 × 20.33 × 14.75 mm (W × D × H) · mass 3 g · Injection moulded plastic (bought out, Ortac / Porvent).
- 2026-10-29 — user (the app beside the drawing's front view and pictorial): "see the difference create a model
  exactly in the reference image". The cut thread was the difference: the sheet draws the spigot PLAIN (no thread
  form or lines). Now the spigot is plain Ø12 as drawn; NOTE 1 is a cosmetic thread (report row ok, parameter) and
  the Param "Cut the M12 x 1.5 thread" = 1 cuts it (both builds pass every gate: plain 2333.7 mm3, cut 2248.5 mm3).
  The threaded script and report are in `previous/` (suffix `2026-10-29-thread-cut`). The O-ring seat reaches
  0.5 into a plain spigot (rounding it alone left a hidden 0.3 groove at the joint), but starts at the spigot top
  when the thread is cut: reaching into the groove made the kernel drop the vent bore with no error.
