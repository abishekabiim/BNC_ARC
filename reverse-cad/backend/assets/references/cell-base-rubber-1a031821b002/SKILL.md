# Cell Base Rubber 1A031821B002

Folder `cell-base-rubber-1a031821b002` · 2D → 3D build from an uploaded drawing / image · created 2026-10-29 03:56 by the ARC auto worker.

## Show it

Push `cad/cell-base-rubber-1a031821b002.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/cell-base-rubber-1a031821b002-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 156 × 44.4 × 14 mm (W × D × H, lying as drawn) · mass 99 g · EPDM rubber, 75 ± 5 Shore A
- Source of the numbers: drawing title block

## Revision history

- 2026-10-29 03:56 — request #58: built from the attached reference image (cell-base-rubber-1a031821b002-1.jpg); pushed model saved as `cad/cell-base-rubber-1a031821b002.dsl`; drawing dimensions 156 × 14 × 44.4 mm (W × D × H) · mass 99 g · EPDM rubber 75�5 Shore A.
- 2026-10-29 — user: "see the difference between these, fix and create correctly" (the app beside the drawing's
  pictorial). Two faults. (1) Request #58 came with Type ▸ Sheet metal still set, so the 14 mm EPDM pad was built
  with sheet(): no draft, no R3/R6, no R1 — a sharp block. (2) It stood on its 156 × 14 edge, 44.4 high. The scan
  is turned 90° on the page; read upright, the front view is the narrow 156 × 14 view with the holes end-on, the top
  view below it (first angle) is the 156 × 44.4 face, and the pictorial shows that face on top: the pad lies flat,
  14 high, the holes running front to back. Rebuilt as part design (old script and report in `previous/`, suffix
  `2026-10-29-sheet-on-edge`):
  - Parting plane at mid-depth (Y = 0): the plan view's double line along the middle of the top face, the
    pictorial's line across the end face, the core pins meeting there (Ø7.5). Section A-A traced column by column:
    the back half square at 14, the front half thinning to the front; built as the front half drafted 1.5° (top,
    end faces, step walls). R50 is the round over that 1.5° crease — 1.31 wide (the plan's lines are 1.3 apart),
    within 0.004 of the crease, which the kernel counts as smooth, so the crease is left as the surface.
  - Top end corners R3: both views draw R3 (front-view arcs; plan tangent lines 3.0 from the ends, on a scan that
    reads Ø8 and the 1.0 R1 bands exactly). The sheet prints R6 TYP — reported as a mismatch, slider to 6.
  - Every other edge R1 (notes 1-2, R1 TYP); the hole mouths R0.5 — 1.4 of wall under each hole leaves 0.4 above
    the floor's round.
  - How it builds: each half is its end section (R3 top, R1 bottom corners) lofted along Y — the front half to a
    section shrunk by the draft — so the rounds crossing the parting line meet exactly there; a draft() of the
    joined part, or rounds run across the 1.5° kink, left 26-28 edges the kernel could not round.
  - Gates: 156.00 × 44.40 × 14.00, holes R4 × 4 (drafted bores, counted at the mouth — build-cli now counts a cone
    of up to 3° as a hole), no sharp edge in 221, volume 89377 mm³ (98-103 g at 1.10-1.15 g/cm³; drawing 99 g).
