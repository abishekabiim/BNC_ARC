# ceramic coffee mug rounded handle

Parts: 1 (one fused solid, colour label `coffeeMugEnamel`)
Model: `cad/ceramic-coffee-mug-rounded-handle.dsl`. Push it as-is.

Text-prompt build, request #161 (2026-11-20): "Create and show a simple ceramic coffee mug with a rounded handle".

## Dimensions (researched: standard 11 oz / 330 ml mug)
- Body: Ø83 × 95 high, wall 4.5, base 7, R4 outer heel, R6 inside floor corner, a 1 mm recessed foot (Ø60).
- Rim: R2 inside and outside.
- Handle: a torus loop, centreline R24 at 55 % of the height, obround section 11 radial × 15 wide
  (two R5.5 arcs + lines — `sk.ellipse` with rx < ry is silently dropped by the kernel: "Wire construction failed").
  It runs into the wall, and the cavity cut trims it flush inside.
- No sharp edges: `fillet(mug, RMIN, "break")` at R0.5. build-cli `--min-radius=0.5` passed (0 of 70 sharp edges).
- Overall size 122 × 83 × 95 (W × D × H). Volume 146 493 mm³, about 350 g in stoneware at 2.4 g/cm³.

## Why it does not use `src/cad/generators/mug-generator.ts`
That generator's ring handle (outer R28 at x = 52) reaches r = 24, inside the R41 cavity, and it is unioned after
the cavity cut, so a piece of the handle stands inside the cup. Its handle section is flat with sharp edges.
`coffee-mug.step` at the repo root is fixed geometry with no parameters.

## Revisions
- 2026-11-20, #161: first version, pushed and seen in 1 browser tab.
