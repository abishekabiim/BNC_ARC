---
name: office-chair
description: Reproduce a standard 5-star swivel office chair (seat, backrest, armrests, gas post, 5-spoke caster base) in the BNC ARC web app.
---

# Office Chair

Parts: 6 (seat, back, post, arms, hub, legArm x5 via circularPattern) — 10 solids total.

Dimensions (BIFMA-informed standard ergonomic office chair, mm):
- Seat: 480 x 460 x 90, filleted 40mm, top at z=460 (seat height)
- Backrest: 60 x 440 x 520, filleted 28mm
- Armrests: pad 220x60x30 at armrest height 220mm above seat, 30x30 support posts
- Gas post: cylinder r=30, height = seatHeight-60
- Base: 5-star pattern (circularPattern count=5) of a filleted spoke (radius 320mm) + sphere caster (r=34)

File: `cad/office-chair.dsl`

## Revision history
- 2026-09-04: Initial build. Request #11 ("chair"), no library hit. Dimensions grounded via
  web research confirming BIFMA G1 standard office chair ranges (seat width >=489mm was the
  ergonomic-standard ceiling reference; used 480mm as a typical mid-range value, seat height
  460mm, backrest 520mm, armrest height 220mm above seat). Pushed as-is, single push per
  standing instructions — do not re-measure or rebuild without a new user request.
