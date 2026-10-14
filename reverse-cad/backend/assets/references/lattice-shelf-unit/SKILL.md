# lattice shelf unit

Folder `lattice-shelf-unit` · 2D → 3D build from an uploaded drawing / image · created 2026-09-11 09:49 by the ARC auto worker.

## Show it

Push `cad/lattice-shelf-unit.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
`target.json` so the app's Dimensions check can verify it.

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

- Prompt: create a 3D model of this image
- Images: `image/lattice-shelf-unit-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 60.0 × 50.0 × 100.0 mm (W × D × H)
- Source of the numbers: drawing dimensions (no title block; material and mass not stated)

## Revision history

- 2026-09-11 09:49 — request #27: built from the attached reference image (lattice-shelf-unit-1.jpg); pushed model saved as `cad/lattice-shelf-unit.dsl`; drawing dimensions 60 × 50 × 100 mm (W × D × H).
- 2026-09-16 (this session) — **corrected**: lattice pitch corrected 10.8 -> 12, measured from 14 diamond centres on the sheet (-24,-12,0,12,24 with the alternate row staggered by 6); merged carcass and lattice into ONE part so the 1mm lattice overlap no longer renders as flecks. Envelope unchanged. Dimensions were 60 × 50 × 100 mm, now 60.0 × 50.0 × 100.0 mm as the DSL actually builds.
