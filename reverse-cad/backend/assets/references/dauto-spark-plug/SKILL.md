# DAuto spark plug

Folder `dauto-spark-plug` · 2D → 3D build from an uploaded drawing / image · created 2026-09-24 03:55 by the ARC auto worker.

## Show it

Push `cad/dauto-spark-plug.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the numbers in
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
- Images: `image/dauto-spark-plug-1.jpg` (a `.txt` beside a page is its PDF text layer)
- Dimensions from the drawing: 59 × 14.43 × 12.5 mm (W × D × H) · mass 25.4 g · Iron
- Source of the numbers: drawing title block — Mass = built volume 3227 mm3 x 7.87 g/cm3 (title block weight field is blank). Length = 35.2 + 17.4 + 6.4 firing-end reach; hex 12.5 AF / 14.4 AC.

## Revision history

- 2026-09-24 03:55 — request #86: built from the attached reference image (dauto-spark-plug-1.jpg); pushed model saved as `cad/dauto-spark-plug.dsl`; drawing dimensions 59 × 14.43 × 12.5 mm (W × D × H) · mass 25.4 g · Iron.

## 2026-09-24 — the hex nut had no flat faces

The nut was built as `intersect(hexPrism, doubleCone)` where each chamfer cone spanned the
FULL half-height (2.5 of the 5 mm). That leaves no parallel hexagon flats at all — the flats
exist only as a tangent line at mid-height — so the nut renders as a barrel with a faint
hexagonal waist. The drawing's isometric shows flat hexagon faces with sharp corner edges and
only a short chamfer at each end.

Fixed by giving the clip solid a straight middle:
  chA   = cone  AF/2 -> AC/2 over `chamf`
  chMid = cylinder AC/2 + 0.5, (hexL - 2*chamf) tall
  chB   = cone  AC/2 -> AF/2 over `chamf`
With chamf = 1.0 the corners now sit at the full AC/2 = 7.217 from x=24.0 to 27.0 (3 mm of
true flats) and taper to the inscribed 6.25 at each end face. AF stays 12.5, AC 14.43.
Volume 3227.1 -> 3232.1 mm3.

Also checked, and already correct (no change made): thread crest measures 4.500 exactly
(dia9) at every ridge, pitch 2, stations 35.2 / 52.6 / 59, insulator dia7.5, terminal cone
1.83/2.15/2.58/2.90 at z=1/2/3/4 against the drawing's 1.6/2.1/2.6/2.9 — all inside the
drawing's own 0.25 mm/pixel resolution.

A true HELICAL thread was attempted and abandoned: `helix(6.5, 2, 8.7, 2.5)` builds correctly
on its own (exactly dia9 major, trims to 17.4), but OCCT silently drops it from every fuse —
fusing it into the body dropped the thread, and fusing it last dropped the entire body. The
ring-stack thread stays.
