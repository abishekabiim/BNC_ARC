# Bicycle component library — v1 (started 2026-07-16)

Purpose: a small, trusted set of REAL, geometry-verified bicycle parts, kept
separate from raw reference source files. Everything in this folder has
already been checked — via actual boolean overlap (`BRepAlgoAPI_Common_3`),
not just bounding-box proximity — to genuinely touch its neighbor. Nothing
here is a generated primitive.

## Source

All 6 files extracted from `assets/references/mountain cycle/cad/ccy.stp`
(a 714-solid real bicycle assembly). Coordinate transform applied to map
ccy.stp's native axes to this project's standard frame (X=forward, Y=side,
Z=up), solved by calibrating against the front/rear wheel bbox centers:

```
gp_Trsf 3x4 matrix:
  row X: [0, 0.3039, 0.9527, 508.14]
  row Y: [1, 0, 0, -26.15]
  row Z: [0, -0.9527, 0.3039, -364.94]
```

Verified: wheelbase comes out to ~1136mm (real spec: 1120mm, ~1.4% error);
both wheels land at the same height (~324.5mm — i.e. wheel radius).

## Parts and verified connections

| File | Role | Verified touching | Real overlap volume |
|---|---|---|---|
| `frame-rear-triangle.step` | main frame member (ccy.stp idx1) | `fork.step` | 11,957 mm³ |
| `fork.step` | fork (ccy.stp idx8) | `frame-rear-triangle.step`, `front-tire.step` | 11,957 / 1,757 mm³ |
| `front-tire.step` | front tire (ccy.stp idx696) | `fork.step` | 1,757 mm³ |
| `front-rim.step` | front rim (ccy.stp idx697) | rides inside `front-tire.step` | bead-seat contact (~1mm gap, expected) |
| `rear-tire.step` | rear tire (ccy.stp idx553) | not directly connected to frame — needs a bridge | — |
| `rear-rim.step` | rear rim (ccy.stp idx554) | rides inside `rear-tire.step` | bead-seat contact (~1mm gap, expected) |

`frame-rear-triangle` + `fork` + `front-tire`/`front-rim` form one genuinely
connected chain — the best real-geometry result found across all 4 source
files this project has. `rear-tire`/`rear-rim` are real and correctly
positioned (same transform) but sit ~266mm from the frame — use a generated
bridge connector when assembling (see the mountain cycle folder's
`gen-rear-dropout.step` for a worked example of that bridge, built from the
real nearest-vertex pair and verified with overlap > 0 on both sides).

## Known gaps — do not assume these exist

No real handlebar, saddle, crank, pedal, or BB-shell solid was ever found.
Searched exhaustively: position-based AND aspect-ratio-based sweeps across
all 714 solids in `ccy.stp` and all 175 in `cycle_complt_asm.stp`. Neither
file models these as separate, identifiable solids. Two other candidate
source files (`10489_bicycle_L2.stp`, `11717_bicycle_v2_L1.stp`) are
single-shell exports that parse to **zero solids** even after a 100+ minute
read — structurally unusable, not just slow.

If a future prompt needs those parts, either (a) generate them via DSL
(`get_dsl_reference` → `validate_cad` → `preview_in_browser`), anchored to
this library's real frame/fork geometry with a verified bridge, exactly as
done for the mountain cycle model, or (b) source a better-modeled STEP file
where those components exist as real, separate solids.

## Adding to this library

Only add a part here after verifying real overlap (not bbox proximity) with
at least one existing library part, or after confirming it's a standalone
verified-clean solid. Record the source file, solid index, transform, and
verified connection(s) in this manifest before considering it "trusted."
