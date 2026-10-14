# Slotted pyramid block

Folder `slotted-pyramid-block` · 2D → 3D build from an uploaded drawing / image · created 2026-09-11 11:38 by the ARC auto worker.

## Show it

Push `cad/slotted-pyramid-block.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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

- Prompt: create a 3d model of this image
- Images: `image/slotted-pyramid-block-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 100.0 × 100.0 × 60.0 mm (W × D × H) · mass 2411 g · Mild steel
- Source of the numbers: drawing dimensions; mass computed from volume, mild steel assumed (drawing has no title block)

## Revision history

- 2026-09-11 11:38 — request #28: built from the attached reference image (slotted-pyramid-block-1.jpg); pushed model saved as `cad/slotted-pyramid-block.dsl`; drawing dimensions 100 × 100 × 60 mm (W × D × H) · mass 2411 g · Mild steel.
- 2026-09-16 (this session) — **corrected**: the 10-wide bands are FINS, not slots - the isometric shows the plate top exposed over ~72% of its area. Rebuilt as a 40x40 column with four triangular fins. Envelope unchanged; MASS corrected 2411 g -> 1771 g (225.6 cm3 x 7.85). Dimensions were 100 × 100 × 60 mm, now 100.0 × 100.0 × 60.0 mm as the DSL actually builds.
