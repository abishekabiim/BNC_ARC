# Auger screw bit

Folder `auger-screw-bit` · 2D → 3D build from an uploaded drawing / image · created 2026-09-21 06:07 by the ARC auto worker.

## Show it

Push `cad/auger-screw-bit.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/auger-screw-bit-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 42.6 × 10.4 × 10.4 mm (W × D × H) · mass 3.4 g · Steel
- Source of the numbers: drawing dimensions; mass from volume x 7.85 g/cm3, material assumed

## Revision history

- 2026-09-21 06:07 — request #55: built from the attached reference image (auger-screw-bit-1.jpg); pushed model saved as `cad/auger-screw-bit.dsl`; drawing dimensions 42.6 × 10.4 × 10.4 mm (W × D × H) · mass 3.4 g · Steel.
- 2026-09-21 — **fixed two defects found on review.**
  1. **Two coloured parts.** `color()` was called on the shaft and on the flight, so a one-piece bit
     was declared as an assembly. Removed both and coloured the finished union once.
  2. **The flight enclosed no volume.** It was one `loft()` through 73 sections spanning 1080 deg of
     rotation; OCCT's ThruSections cannot carry that twist and the result self-intersects. It still
     MESHED and still rendered as a convincing auger, and it passed `--expect` — the only symptom was
     the volume: 227.4 mm3, which is exactly the bare shaft (pi x 1.4^2 x 37 = 227.8). Rebuilt as
     twelve 7-section lofts (90 deg each, sharing end sections) unioned together.
     - Volume 227.4 -> **427.2 mm3**, confirmed independently at 427.0 by summing the mesh's
       divergence integral. Height snapped from 10.48 to exactly **10.40**. Triangles 128,855 ->
       46,667. Mass 3.4 g, which now matches what the worker had computed for the intended shape.
  - **Check for this:** a swept or lofted helical feature that renders correctly but whose volume is
    close to the volume of the core alone. `--expect` cannot see it; `--volume` can.

