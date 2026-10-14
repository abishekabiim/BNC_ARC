# vee notch eye link

Folder `vee-notch-eye-link` · 2D → 3D build from an uploaded drawing / image · created 2026-09-21.

Split out of `fork-eye-bracket`, which held TWO different parts under one name. Request #56 uploaded a
different drawing (an 84 × 36 × 30 slotted bracket) into that folder and overwrote this part's DSL.
This folder is the Ø75-eye / 100°-V link from `fork-eye-bracket-1.jpg`; `fork-eye-bracket` keeps the
slotted bracket. Do not merge them again.

## Show it

Push `cad/vee-notch-eye-link.dsl` to `POST /api/preview`, then `POST /api/preview/target` with the
numbers in `target.json` so the app's Dimensions check can verify it.

## What the drawing says, and how each callout is used

| Callout | Meaning in the model |
|---|---|
| `70` + `10` + `10` | A CHAIN, not an overall size: 10 (left ear) + 60 (V mouth) + 10 (right ear) = **80 overall**. |
| `40` | Height of the straight vertical sides, from where the R20 waist leaves X = ±40 up to the top face. |
| `20` | Depth of the V below the top face. |
| `100°` (top) | Included angle of the V. Mouth 60 at the top, so the root is 60 − 2·20·tan50° = **12.33 wide**. |
| `100°` (at the eye) | Locates the R20 arc CENTRES on rays 50° either side of vertical through the eye centre, at 37.5 + 20 = 57.5 out. Fitting the drawn arc gives 50.4° and R20.33 — this is what that second angle is for. |
| `R20` | The two concave waists. Tangent to the Ø75 circle at 50°; they meet the vertical sides at z = 56.55. |
| `Ø75` / `Ø45` | Eye outer / bore, concentric. |
| `50` | Thickness. The V is cut THROUGH it (confirmed by the isometric). |
| dashed pair, both views | Ø12.5 relief hole down the V's root into the bore. Dashed in BOTH views ⇒ round hole, not a slot: a through-slot would draw solid in the front view. |

Overall **80 × 50 × 134.03**. Nothing on the sheet is unaccounted for.

## Before you trust this model

`target.json` records what the DSL built, not proof that it matches the drawing. Size and hole
counts cannot see SHAPE. Checks that were actually run:

1. **Both views overlaid** at the drawing's own scale (0.36765 mm/px, eye centre at px 298,386):
   every outline edge of both the front and side views is covered, with no drawing-only edge left.
2. **Face census** — cylinder r=37.5×1, r=20×2, r=22.5×1, r=6.25×1 and 10 planes. The eye is ONE
   face and each waist is ONE face, so there is no tangency sliver splitting them. The 10 planes
   include the V root split in two by the relief hole breaking through its edges — correct.
3. **Volume 319594 mm³**, positive and stable.

## A trap in this part

The V root (12.33) is NARROWER than the relief hole (12.5), so the root is fully consumed in x but
survives in y either side of the hole. Modelling the V tool as a sharp point "because the hole
removes it anyway" is wrong — the V tool is a prism through the whole 50 thickness, while the hole
is round, so a pointed tool gouges a wedge at y outside the hole. That error cost 1233 mm³ and showed
up only in the front-view overlay as a small notch below the V root. Keep the flat bottom.

## Reference

- Images: `image/vee-notch-eye-link-1.jpg`
- Dimensions from the drawing: 80 × 50 × 134.03 mm (W × D × H) · mass 2509 g · Steel (assumed)
- Source of the numbers: drawing dimensions; no title block — mass = volume × 7.85 g/cm³

## Revision history

- 2026-09-21 — built from `fork-eye-bracket-1.jpg` under a new name after request #56 overwrote the
  original. Measured from scratch off the drawing; both views overlay clean.
