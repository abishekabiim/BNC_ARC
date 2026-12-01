# Sheet metal forming: what to use when building a model

Read this before any request that is **sheet metal** (Type ▸ Sheet metal, or a bracket, clip, channel, tray,
panel, enclosure), **stamped / drawn / spun / flanged** (cup, shell, box, dimple, extruded hole, curl, hem), or
a **press tool** (a blanking, punching, bending or drawing die, a die set, a stripper or a spring).

Sources: V. Boljanovic, *Sheet Metal Forming Processes and Die Design*, 2nd ed., Industrial Press 2014
(cited as **B** with the table or equation number); T. Altan & A. E. Tekkaya, *Sheet Metal Forming:
Fundamentals*, ASM International 2012 (cited as **A&T p.<book page>**); and D. Cooper, MIT 2.810 lecture
*Sheet Metal Forming*, 2015 (cited as **MIT**). The owner gave all three on 2026-11-14 and asked that models
use them.
- Where the books disagree, both values are given.
- Where a scan's text layer scrambles a table, the values were read from the page image.
- Each book's misprints are listed in §9, including those in its own worked examples. Recompute any example
  before relying on it.

## 0. How the values here are allowed into a model

1. **The drawing wins, every time.** A value from this file only fills a gap that the drawing, a general note,
   a bend table or a flat-pattern view leaves open. Never change a drawn value to suit these tables.
2. **Every value taken from here is stated as assumed**, in the report row and the final message, with its
   source: `K 0.41 (R/T = 1.0, assumed, B Table 5.3)`, `T 1.519 mm (16 GA ferrous, B Table A3.2)`.
3. **This is not a DFM review.** The owner removed DFM from the app (2026-10-15). Use the limits here to pick
   defaults and to compute what the drawing implies (a K-factor, a blank, a pre-hole). Do not add
   manufacturability advice to a reply unless the user asks how the part is made, what force it needs, or
   for a die.
4. **Model the finished part.** Springback, burr, rollover and the thinning of a drawn wall are process
   effects, not geometry. Cut edges are square; the thickness is one value everywhere (the app's sheet class
   needs that), unless the drawing dimensions a different thickness somewhere.

## 1. Thickness from a gauge callout (B Table A3.2)

The ferrous column is the Manufacturers' Standard Gauge for steel. The non-ferrous column is Brown & Sharpe /
AWG, used for aluminium, copper and brass. A callout such as "16 GA" takes the column of the part's material.
**SWG (British Standard Wire Gauge) is a different table**: do not convert it with this one. Ask, or use the
drawing's mm value.

| GA | ferrous mm (in) | non-ferrous mm (in) | GA | ferrous mm (in) | non-ferrous mm (in) |
|---|---|---|---|---|---|
| 3 | 6.073 (.2391) | 5.827 (.2294) | 21 | 0.836 (.0329) | 0.724 (.0285) |
| 4 | 5.695 (.2242) | 5.189 (.2043) | 22 | 0.759 (.0299) | 0.643 (.0253) |
| 5 | 5.314 (.2092) | 4.620 (.1819) | 23 | 0.683 (.0269) | 0.574 (.0226) |
| 6 | 4.935 (.1943) | 4.115 (.1620) | 24 | 0.607 (.0239) | 0.511 (.0201) |
| 7 | 4.554 (.1793) | 3.665 (.1443) | 25 | 0.531 (.0209) | 0.455 (.0179) |
| 8 | 4.176 (.1644) | 3.264 (.1285) | 26 | 0.455 (.0179) | 0.404 (.0159) |
| 9 | 3.797 (.1495) | 2.906 (.1144)* | 27 | 0.417 (.0164) | 0.361 (.0142) |
| 10 | 3.416 (.1345) | 2.588 (.1019) | 28 | 0.378 (.0149) | 0.320 (.0126) |
| 11 | 3.030 (.1196) | 2.304 (.0907) | 29 | 0.343 (.0135) | 0.287 (.0113) |
| 12 | 2.657 (.1046) | 2.052 (.0808) | 30 | 0.305 (.0120) | 0.254 (.0100) |
| 13 | 2.278 (.0897) | 1.829 (.0720) | 31 | 0.267 (.0105) | 0.226 (.0089) |
| 14 | 1.897 (.0747) | 1.628 (.0641) | 32 | 0.246 (.0097) | 0.203 (.0080) |
| 15 | 1.709 (.0673) | 1.450 (.0571) | 33 | 0.229 (.0090) | 0.180 (.0071) |
| 16 | 1.519 (.0598) | 1.290 (.0508) | 34 | 0.208 (.0082) | 0.160 (.0063) |
| 17 | 1.367 (.0538) | 1.151 (.0453) | 35 | 0.191 (.0075) | 0.142 (.0056) |
| 18 | 1.214 (.0478) | 1.024 (.0403) | 36 | 0.170 (.0067) | 0.127 (.0050) |
| 19 | 1.062 (.0418) | 0.912 (.0359) | 37 | 0.162 (.0064) | 0.114 (.0045) |
| 20 | 0.912 (.0359) | 0.813 (.0320) | 38 | 0.152 (.0060) | 0.101 (.0040) |

\* The book prints .1019 in for 9 GA non-ferrous. That is a misprint: its own mm value, 2.906, is .1144 in.

## 2. Bends: radius, K-factor, flat length (B §5.5, §5.6; A&T Ch. 2, 4)

**`sheet(T, R, K)`: always pass R and K.** Do not rely on the DSL defaults (1.5 × T and 0.38), which ignore
the R/T ratio.

**Inside bend radius R**, in this order:
1. The drawing gives it.
2. Otherwise use R = T, stated as assumed.
3. If the title block names a material whose minimum radius is larger than T, use that minimum instead
   (below), stated as assumed.

**Minimum inside radius before the outer fibre cracks:** R_min = c × T (B Table 5.2).

| Material | c, soft | c, hard |
|---|---|---|
| Low carbon steel | 0.5 | 3.0 |
| Low alloy steel | 0.5 | 4.0 |
| Austenitic stainless | 0.5 | 4.0 |
| Aluminium (pure) | 0.0 | 1.2 |
| Al alloy 2000 series | 1.5 | 6.0 |
| Al alloy 3000 / 4000 series | 0.8 | 3.0 |
| Al alloy 5000 series | 1.0 | 5.0 |
| Copper | 0.25 | 4.0 |
| Bronze | 0.4 | 2.0 |
| Titanium | 0.7 | 3.0 |
| Titanium alloy | 2.5 | 4.0 |

"Hard" means a work-hardened or heat-treated temper (H18/H38, -T4/-T6, full hard). Annealed (-O) and mild are
"soft"; half-hard tempers fall between the two.

**Advanced high-strength steels** (grade = YS/UTS in MPa): the smallest r/t for a 90° bend (A&T p.46, Fig. 4.26).

| Steel | DP 300/500 | DP 350/600 | DP 500/800 | DP 700/1000 | MS 950/1200 | MS 1150/1400 |
|---|---|---|---|---|---|---|
| R_min / T | ≈0 | ≈0 | 2 | 3 | 4 | 4 |

Hot-stamped boron steel 22MnB5 is about 1500 MPa UTS after forming (A&T p.18).

**How the bend is made** does not change the model, but it tells you what a drawing note means (A&T p.11):
- **air bending**: on two die edges, with the angle set by the stroke;
- **die bending**: into a die of the part's angle;
- **wipe (edge) bending**: over a die edge, with a pad;
- **bottoming / coining**: the bend is pressed hard to cut springback. It thins the bend slightly, but the model
  keeps T.

**Largest radius that still takes a permanent bend:** R ≤ T·E / (2·YS) (B 5.15). A larger radius springs
straight; the shop rolls it instead (§5). Rolling a cylinder of outside diameter D sets permanently only if
D/T < E/YS + 1 (B 5.11).

**K-factor** (the neutral-axis position ξ: the neutral line sits at R + K·T; B Table 5.3), when the drawing
gives no K, no bend table and no flat length. Interpolate linearly between the columns:

| R/T | 0.1 | 0.2 | 0.3 | 0.4 | 0.5 | 0.8 | 1.0 | 1.5 | 2.0 | 3.0 | 4.0 | 5.0 | ≥10 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| K | 0.23 | 0.29 | 0.32 | 0.35 | 0.37 | 0.40 | 0.41 | 0.44 | 0.45 | 0.46 | 0.47 | 0.48 | 0.50 |

So R = T gives K 0.41, R = 2T gives 0.45 and R = 0.5T gives 0.37. Above R/T ≈ 5 the neutral line is at
mid-thickness (B: "a large inner bend radius, larger than 5T").

**Bend allowance and flat length** (B 5.16 to 5.20). φ is the angle the sheet is bent through: 90 for a
right angle, 0 for flat.
- BA = (π·φ/180)·(K·T + R) = 0.017453·φ·(K·T + R).
  - For 90°: BA = 1.5708·(K·T + R).
- Flat length = Σ straight runs + Σ BA. A straight run is measured between the bend tangent lines:
  - from an inside dimension, take R off for each bend at its ends;
  - from an outside dimension (90° bends), take R + T off for each bend at its ends.
- `build-cli` prints the flat length. When the drawing shows a flat view or a flat length, work K backwards
  so the two agree. A K that comes out outside 0.2 to 0.5 means the dimensions were misread: check whether
  they are inside, outside or virtual-sharp before changing K.
- The `sm.profile` points are the virtual-sharp corners of ONE face. Dimensions to the outside go on the
  outside face; dimensions to the inside go on the inside face.

**Springback is not modelled.** The part is built at the drawn angle and radius. Only a die is corrected for
springback (§8.4).

## 3. Holes, cut edges and blanks (B Ch. 3, 4)

- **A sheared edge has four zones**, top to bottom: rollover, burnish (about 1/3 T), fracture, then a burr on
  the far side. The model keeps the edge square and adds no burr.
- **Smallest hole a punch makes:** the punch diameter must be at least T when the material's shear strength τ
  is 295 MPa or more (most steels; B §9.3.3). A smaller hole is drilled or laser-cut. It is still modelled as
  drawn.
- **Shear strength:** τ ≈ 0.7 × UTS (the book uses 0.7, with a range of 0.7 to 0.8).
- **Strip layout** (only when asked about a blank or nesting; B Tables 4.3, 4.4):
  - Edge margin: m = T + 0.015·D for T > 0.6 mm, where D is the blank width.
  - Bridge between blanks, n:

    | T (mm) | 0.61–0.8 | 0.81–1.25 | 1.26–2.5 | 2.51–4.0 | 4.1–6.0 |
    |---|---|---|---|---|---|
    | n (mm) | 3.5 | 4.3 | 5.5 | 6.0 | 7.0 |

  - For T ≤ 0.6 mm, m and n are equal and depend on the strip width: up to 75 mm → 2.0, 76–100 → 3.0,
    101–150 → 3.5, 151–300 → 4.0.
  - Blanks per strip: N = (L − n)/t. Scrap at the strip end: E = L − (N·t + n). Aim to use 70 to 80% of the
    strip.
  - Staggered round blanks in i rows (B Table 4.4: D < 10 → 10 rows; 10–30 → 9–5; 30–75 → 4–3; 75–100 →
    3–2; > 100 → 2–1). The row pitch is 0.866·(D + n), so the strip width is
    B = D + 0.866·(D + n)·(i − 1) + 2m. The book prints (i + 1) in eq. 4.10; draw it to check.

## 4. Drawn and stamped parts (formed sheet metal; B Ch. 6, 11; A&T Ch. 8)

**In the app** a drawn cup, box, dome or panel is FORMED sheet metal (`formedSheet(shape, T)`, or
`sm.emboss` / `sm.louver`). It has no flat pattern, so the app shows none. What it can be given is a
**blank size**, which goes in the report summary as information.

**Blank of a round drawn shell, by equal area** (thickness constant; B 6.9 to 6.13). Use the **mid-thickness
line** of the drawn part:
- D = 1.13·√A, where A is the area of the shell at mid-thickness.
- Pappus / Guldin: D = √(8·Σ lᵢ·rᵢ). Each lᵢ is a segment of the mid-thickness profile and rᵢ is the radius
  of its centroid from the axis.
  - Centroid of a straight segment: its midpoint.
  - Centroid of a 90° arc of radius r: 0.637·r from the arc's centre, measured along each axis (B Table 6.5).
- Common shapes (B Appendix 1; d = mid-line diameter, h = height):
  - plain cup: D = √(d² + 4dh);
  - cup with bottom radius R: D = √(d² + 4d(h + 0.75R)), approximately;
  - flanged cup with bottom radius R and flange diameter d₁: D = √(d₁² + 4d(h + 0.57R) − 0.57R²) (#24);
  - hemisphere on a cylinder: D = √(8R² + 4dh) with R = d/2 (#9);
  - full sphere: D = 2d (#28).
- Worked check (B example): flange Ø40 (37.5 finished + 2.5 trim), cup Ø30, h 15, bottom R10, T 1 →
  D = 63.5 mm.
- **Ironed shell** (wall thinner than the bottom): equal volume, D = 1.13·√(V/T), with V including the trim
  allowance e (h/d < 3 → 8–10%; 3–10 → 10–12%; > 10 → 12–15%; B Table 6.9).

**Trim allowance** (the uneven, "eared" rim; B Tables 6.4, 6.7, 6.8):
- Cup without flange: add Δh to the height. The book's column heading says d/h_c; the values fit h/d.

  | h_c (mm) | h/d 0.5–0.8 | 0.81–1.6 | 1.61–2.5 | 2.51–4.0 |
  |---|---|---|---|---|
  | 10 | 1.5 | 1.7 | 2.0 | 2.6 |
  | 20 | 1.7 | 2.0 | 2.5 | 3.2 |
  | 50 | 2.5 | 3.0 | 3.6 | 4.5 |
  | 100 | 3.5 | 4.2 | 5.8 | 6.8 |
  | 150 | 4.5 | 5.5 | 6.5 | 8.3 |
  | 200 | 5.8 | 6.5 | 8.5 | 10.8 |
  | 300 | 8.0 | 9.5 | 11.0 | 13.0 |

- Flanged cup: add Δd to the flange diameter.

  | d (mm) | d_f/d to 1.5 | 1.51–2.0 | 2.1–2.5 | 2.51–3.0 |
  |---|---|---|---|---|
  | 25 | 1.8 | 1.5 | 1.7 | 1.2 |
  | 50 | 2.5 | 2.3 | 2.0 | 1.8 |
  | 100 | 3.5 | 3.2 | 2.6 | 2.3 |
  | 200 | 5.3 | 4.5 | 3.9 | 3.7 |
  | 300 | 6.8 | 5.7 | 4.6 | 4.0 |

**Rectangular / square drawn box: corner of the blank** (B 6.19 to 6.23). Re is the plan corner radius, Rb
the bottom radius and c the box height including trim. The trim on c is Δc = (0.03–0.05)·c₀ for one draw,
rising to (0.06–0.10)·c₀ for four draws (B Table 6.10).
- Corner blank radius R:
  - Rb < Re: R = √(Re² + 2Re(c − 0.47Rb));
  - Rb = Re: R = √(2c·Re);
  - Rb = 0: R = √(Re² + 2c·Re).
- Straight sides: blank flange H = h + 0.57Rb (h = straight wall height).
- Smooth the corner into the sides:
  - R₁ = x·R, with x = 0.0185(R/Re)² + 0.982;
  - shorten each side by H_sa = 0.785(x² − 1)R²/a (and the same with b);
  - blend by eye with equal areas added and removed.
- Plan the blank corners slightly higher than the sides: the corners wear the die.

**How deep one draw goes** (process questions; B Tables 6.1, 6.2; MIT):
- Drawing ratio m = d/D (the limiting draw ratio is LDR = 1/m).
- Number of draws by h/d: < 0.6 → 1; 0.6–1.4 → 2; 1.4–2.5 → 3; 2.5–4 → 4; 4–7 → 5; 7–12 → 6.
- Best m by relative thickness T/D × 100:

  | T/D×100 | 2.0–1.5 | 1.5–1.0 | 1.0–0.6 | 0.6–0.3 | 0.3–0.15 | 0.15–0.08 |
  |---|---|---|---|---|---|---|
  | m₁ | 0.48–0.50 | 0.50–0.53 | 0.53–0.55 | 0.55–0.58 | 0.58–0.60 | 0.60–0.63 |
  | m₂ | 0.73–0.75 | 0.75–0.76 | 0.76–0.78 | 0.78–0.79 | 0.79–0.80 | 0.80–0.82 |
  | m₃ | 0.76–0.78 | 0.78–0.79 | 0.79–0.80 | 0.81–0.82 | 0.81–0.82 | 0.80–0.84 |
  | m₄ | 0.78–0.80 | 0.80–0.81 | 0.81–0.82 | 0.80–0.83 | 0.83–0.85 | 0.85–0.86 |
  | m₅ | 0.80–0.82 | 0.82–0.84 | 0.84–0.85 | 0.85–0.86 | 0.86–0.87 | 0.87–0.88 |

**Limiting draw ratio** LDR = largest blank Ø / punch Ø in one draw (A&T p.108; the inverse of m₁):
- by material (A&T Table 8.1):
  - steel 1.8–2.2, depending on quality;
  - aluminium, copper and Al-Cu-Mg 2.1;
  - brass 1.7–2.2;
  - stainless 304: 2.1 at room temperature (A&T Fig. 6.5).
- From the anisotropy (A&T Eq 8.6): ln(LDR) = η·√((r̄ + 1)/2), with η = 0.74–0.79.

  | r̄ | 0.6 | 0.8 | 1.0 | 1.5 | 2.0 |
  |---|---|---|---|---|---|
  | LDR | 1.94–2.03 | 2.02–2.12 | 2.10–2.20 | 2.29–2.42 | 2.47–2.63 |

- High-strength steels in a lab draw test (A&T Fig. 4.30): mild steel 2.3; DP 350/600 to DP 700/1000 2.0;
  MS 1150/1400 1.7.
- A&T's limits are lab limits. B Table 6.2's m₁ (LDR 1.6–2.1) is a design value, so keep using it to count
  draws.

**Real wall thickness of a drawn cup** (information only; the model keeps T unless the drawing says
otherwise):
- The rim thickens 15–18%: T′ = T·√(D/d), or T·√(D/d_f) at the flange edge (B §6.4.3, Fig. 6.6). A&T's
  measured cup has +17.5% at the rim and +5–10% up the wall (A&T p.107, Fig. 8.4).
- The wall near the bottom radius thins:
  - 13–25%, up to 35% in extreme draws (B);
  - A&T's measured cup: −5%;
  - A&T's simulated cups: 2–23% (A&T Tables 8.8–8.24);
  - more than 20% may tear (A&T p.109).
- A flat bottom stays at T.
- Rectangular box: thinnest at the corner on the diagonal, about −12.5%. The flange thickens about 4.5%
  (A&T p.125, Fig. 8.30).

**Earing:** a drawn cup's rim has ears where the anisotropy is high: Δr = (r₀ − 2r₄₅ + r₉₀)/2 (A&T Eq 8.5).
The ears are trimmed off, which is what the trim allowance above is for. Model the trimmed rim as drawn.

**Rectangular box (A&T §8.2):**
- The corners draw like a round cup and the sides only bend. Fracture is usually in the corner wall.
- For a first force estimate, treat the box as a round cup with the same perimeter.
- A&T's test box: 304 × 380 plan, plan corner R76, 50 deep, blank 584 × 508 (a 102 mm flange all round). Cut
  blank corners ease the corners (A&T pp.124–125).
- A&T gives no blank formula for boxes. Use B's corner-blank formulas above.

**Radii of a drawn part the drawing leaves open:**
- Flange-to-wall radius (the die's draw radius):
  - first draw: R_p = 0.8·√((D − d₁)·T) (B 11.1);
  - later draws: R_p = 0.8·√((d_{n−1} − d_n)·T). The book prints d₁ − d_n.
  - Rectangular boxes: R_p(a) = 0.035·[50 + 2(L_a − a₁)]·√T, the same for side b (the book prints 0.35 for b),
    and the corner R_p(e) = 2.5·R_p(a) (B 11.3).
  - A&T's flange radius by material (r_D, the die radius; A&T p.110): aluminium 4–8·T, stainless 5–10·T.
    Above 10·T the flange wrinkles. B 11.1 and A&T are different rules: on A&T's Ø152 cup B gives R 9.3 and
    A&T's tool has R 16. A drawing that shows the radius settles it.
- Bottom radius (the punch radius, r_P):
  - between draws, R_i = (d_{i−1} − d_i)/2 (B 11.9);
  - for a single draw, A&T p.110 gives about 10·T for aluminium and 5–10·T for stainless;
  - A&T's own tools use r_P = 1.0–1.25 × the flange radius (Ø152.4 punch, r_P 20.07 / r_D 16.00, A&T p.116).
  - A&T p.110 also says "r_P is 3–5 × r_D", which disagrees with its own numbers; do not use it.
- Ironing punch nose: (0.9–1.0)·T for brass, (1.3–1.4)·T for steel.

## 5. Other formed features (B Ch. 5, 7; A&T Ch. 2 to 4)

**Hole flange / extruded hole** (B 7.14 to 7.18, Tables 7.3, 7.4): a cylindrical rim stretched out of a
pierced hole, often tapped. D is the flange's mean diameter, d the pre-pierced hole and H the height.
- A **dimple** is different (A&T p.21): a small conical flange round a rivet hole, used where the sheet is too
  thin to countersink. Model it as the drawn cone, not with the formulas below.
- A&T's hole-expansion limit (conical punch, against UTS; A&T Fig. 4.32):

  | UTS (MPa) | 300 | 400 | 480 | 550 | 650 | 800 | 1000–1450 |
  |---|---|---|---|---|---|---|---|
  | %HE | 165 | 100 | 65 | 50 | 38 | 30 | 27 |

  - %HE = (D_f − D₀)/D₀ × 100.
  - So the hole's edge stays whole if d ≥ D_edge/(1 + %HE/100). This is derived from the table, not printed.
- H = (D − d)/2 + 0.43·Rm + 0.715·T, so the pre-hole is d = D − 2(H − 0.43·Rm − 0.72·T).
- Rm is the die corner radius: (4–5)·T for T ≤ 2 mm, (2–3)·T for T > 2 mm.
- The flange lip thins to T′ = T·√(d/D).
- Smallest d/D one flanging reaches, by (T/d)×100:

  | (T/d)×100 | 2 | 3 | 5 | 8 | 10 | 15 | 20 | 30 | 70 |
  |---|---|---|---|---|---|---|---|---|---|
  | drilled hole | 0.75 | 0.57 | 0.48 | 0.41 | 0.40 | 0.34 | 0.32 | 0.26 | 0.22 |
  | punched hole | 0.70 | 0.60 | 0.52 | 0.50 | 0.50 | 0.48 | 0.46 | 0.45 | — |

- In the app the flange's toroidal radius makes the part FORMED (no unfold). Give the pre-hole d in the
  report summary so the blank can still be cut.

**Curl, hinge, hem, joggle, flange types:**
- A **curl** rolls the edge into a tube of inside radius Ri, for stiffness and a safe edge (B §5.4.4).
- A **hem** folds the edge over itself through 180° or more, in steps: 90°, then about 135°, then 180° or more
  (A&T p.11).
- Its forms, which the drawing's section tells apart (A&T p.12, Fig. 2.6):

  | Hem | Section |
  |---|---|
  | flat | folded flat; no gap |
  | open | folded round a radius, leaving a gap between the legs |
  | teardrop | the return leg touches the panel at its tip, leaving a teardrop void at the fold |
  | radius flat | wrapped round an inner panel's edge; round nose, return leg flat on the inner panel |
  | modified flat | like radius flat, but with a flattened, angled nose |
  | rope | a round bead round the inner panel's edge, 4–6·T high overall |

- `sm.profile` refuses a 180° hem.
  - Model a curl as bends of its own radius `[x, z, r]` going round.
  - Model an open hem the same way: two 90° corners of the drawn radius, with no straight run between them
    (like the R30 loop in the DSL reference).
  - A teardrop, flat or closed hem has legs that touch. Model it as the drawing shows it, or as part design if
    the type cannot hold it, and say so.
- A **joggle** is two parallel bends in opposite directions at the same angle. It offsets a flat face by its
  **depth** over its **runout**, so two sheets lap flush (A&T p.14, Fig. 2.12).
  - In `sm.profile` it is two corners with the drawn radius. The offset and runout come from the drawing.
- **Flange types** (A&T p.13, Fig. 2.10). The edge's curve in plan decides the type:
  - straight;
  - stretch: concave edge, the flange edge in tension;
  - shrink: convex edge, the flange edge compressed;
  - reverse: S-curved, part stretch and part shrink;
  - jogged: a flange with a joggle in it;
  - hole flange.

  A flange whose edge curves in plan is FORMED: it does not unfold exactly.

**Nosing (necking down a tube or cup end), expanding, bulging** (B §7.2, §7.3):
- One nosing reduces the diameter by the ratio m_s = d/D (B Table 7.1). Steel: T < 0.5 → 0.80; 0.5–1.0 →
  0.75; > 1.0 → 0.70–0.65. Brass: 0.85; 0.80–0.70; 0.70–0.65.
  - The first operation uses 0.9·m_s.
  - Number of operations: n = (log d_n − log D)/log m_s.
  - The nosed end thickens: T′ = T·√(D/d).
- One expansion enlarges by K = D/d (B Table 7.2), annealed / hard:
  - low carbon steel 1.20 / 1.10 (thin) and 1.15 / 1.05 (thicker);
  - aluminium and copper 1.25 / 1.20 and 1.20 / 1.15.

**Spinning** (B §7.5):
- Shear spinning over a cone of half-angle α leaves the wall T′ = T·sin α (the sine law). The diameter stays
  constant; only the wall thins.
- Conventional (manual) spinning keeps T.
- Tube spinning thins the wall and lengthens the tube.

**Stretch forming and flexible-die forming** (B §7.1, §7.6; MIT):
- Stretch force: F = (YS + UTS)/2 × A (cross-section). The blank is pre-stretched about 2% before wrapping.
- Guerin / Verson-Wheelon rubber or fluid pad forming:
  - pressure up to about 100 MPa;
  - pad at least 1.5× (usually 3×) the form block's height.
- Hydroforming pressure: aluminium 5–20 MPa, steel 20–60, stainless 30–100 (B).
  - A&T p.197 gives about 200 MPa or more for sheet hydroforming in a die and for tube hydroforming, supplied
    by an intensifier. The press only clamps.
- Limits in one operation (B Table 7.6), as m / h / smallest radius:
  - aluminium 0.45 / 1.0d / 1.5T;
  - Al alloy 0.50 / 0.75d / 2.5T;
  - low carbon steel 0.50 / 0.75d / 4.0T;
  - stainless 0.65 / 0.33d / 2.0T.
  - Rectangular boxes: h ≤ Re for steel, h ≤ 3.5·Re for aluminium.
- A forming limit diagram (FLD) plots major against minor strain from an etched circle grid. Above the curve
  the sheet splits.
  - In a tensile test the strain path is ε₁ = −2ε₂ and necking starts at true strain ε = n.
  - In pure shear ε₁ = −ε₂.
  - Volume is constant (ε₁ + ε₂ + ε₃ = 0), so the thickness after forming is T·exp[−(ε₁ + ε₂)] (A&T Eq 3.16).

    | Strain path | Strain relation | Thickness strain |
    |---|---|---|
    | equibiaxial stretch (dome) | ε₁ = ε₂ | −2ε₁ |
    | plane strain | ε₂ = 0 | −ε₁ |
    | uniaxial (r = 1) | ε₁ = −2ε₂ | −ε₁/2 |
    | deep-drawn flange | ε₁ = −ε₂ | 0 |

  - Keeler–Brazier curve for steels with n ≤ 0.21 (A&T Eq 4.26 to 4.28, as corrected in §9; T in mm):
    - FLD₀ = ln[1 + ((23.3 + 14.13·T)/100)·(n/0.21)];
    - draw side, ε₂ < 0: ε₁ = FLD₀ − ε₂;
    - stretch side, ε₂ > 0: ε₁ = ln[0.6·(e^ε₂ − 1) + e^FLD₀].
    - The draw side is a line of constant thickness, so the thinnest wall before a neck is about T·e^(−FLD₀).
      This is derived, not printed.
    - Check: TRIP600, T 1.4, n 0.21 → FLD₀ 0.358, and the book's curve shows about 0.35 (A&T Fig. 4.37).
    - The curve is conservative for DP and TRIP steels.

## 6. Material data (use when a calculation needs it)

**Elastic modulus E:**
- steel 207 GPa (30×10⁶ psi);
- aluminium 73 GPa (10.6×10⁶ psi). A&T gives 69 for 3003-O and 6009-T4, and 73 for 6111-T4 (A&T Table 4.2);
- titanium 103 GPa (15×10⁶ psi).

**Yield stress YS** (MIT):
- mild steel 228 MPa (33 ksi);
- Al 5052-H32: MIT says 228 MPa (33 ksi), but A&T Table 4.2 gives YS 175 MPa and UTS 230 MPa (33 ksi).
  MIT's figure is that alloy's tensile strength, so use YS 175 MPa;
- Al 2024-T3 345 MPa (50 ksi);
- Al EC (99.0%) 97 MPa (14 ksi);
- titanium 552 MPa (80 ksi).

**Springback grows with YS/E**, not with strength alone:
- 2024-T3 springs back more than mild steel of the same yield;
- 5052-H32 springs back more than mild steel at the same yield, because its E is a third.
- Springback falls with a thicker sheet, overbending, stretch bending, or coining / bottoming the bend.

**Flow curve σ = K·εⁿ** (MIT, from Kalpakjian Table 2.3), K in MPa:

| Material | K | n | Material | K | n |
|---|---|---|---|---|---|
| Al 1100-O | 180 | 0.20 | Steel low C, annealed | 530 | 0.26 |
| Al 2024-T4 | 690 | 0.16 | Steel 1020, annealed | 745 | 0.20 |
| Al 5052-O | 202 | 0.13 | Steel 4135, annealed | 1015 | 0.17 |
| Al 6061-O | 205 | 0.20 | Steel 4135, cold rolled | 1100 | 0.14 |
| Al 6061-T6 | 410 | 0.05 | Steel 4340, annealed | 640 | 0.15 |
| Al 7075-O | 400 | 0.17 | Stainless 304, annealed | 1275 | 0.45 |
| Brass 70-30, annealed | 900 | 0.49 | Stainless 410, annealed | 960 | 0.10 |
| Brass 85-15, cold rolled | 580 | 0.34 | Ti-6Al-4V at 20 °C | 1400 | 0.015 |
| Copper, annealed | 315 | 0.54 | Ti-6Al-4V at 800 °C | 350 | 0.146 |

These are tensile fits. **Bulge-test (biaxial) flow curves** run to much larger strains, and A&T calls them better
suited to forming calculations (A&T App. A, p.221).

Fits printed on the graphs:
- St14 (DC04), 1 mm: σ = 732·ε^0.252 (A&T Fig. A.1).
- St1403, 1 mm: σ = 576·ε^0.200, with r₀ 1.65, r₄₅ 1.25, r₉₀ 1.94 (A&T Fig. A.2).
- AISI 1018, 2.13 mm: σ = 926·ε^0.12 (A&T Fig. A.3).
- AA 5754-O: σ = 400·ε^0.24 at 1.3 mm, and 432·ε^0.30 at 1.01 mm (A&T Figs. A.20, A.21).

Flow stress read off the graphs, ±5% (A&T Figs. A.4–A.22):

| Material, T mm | σ at ε 0.05 | 0.1 | 0.2 | 0.3 |
|---|---|---|---|---|
| AKDQ, 0.72–0.83 | 340–385 | 410–440 | 485–515 | 535–560 |
| DQS-270D, galvannealed (GA) + phosphate, 0.75 | 285 | 340 | 410 | 450 |
| BH 210 | 390 | 450 | 525 | 565 |
| DP 600, 1 | 655 | 750 | 845 | 890 |
| DP 780, 1 | 915 | 1015 | 1090 | 1125 |
| TRIP 780, 1 | 830 | 965 | 1070 | 1110 |
| DP 980, 1 | 1185 | 1260 | (ends at 0.12) | — |
| SS 304, 1 | 465 | 575 | 740 | 870 |
| AA 6111, 1.04 | 285 | 340 | 405 | 435 |
| X626-T4P aluminium, 0.95 | 225 | 260 | 305 | 325 |

- MIT's annealed 304 (K 1275, n 0.45) gives 331 / 452 / 618 / 742 at the same strains. A&T's measured 304 sits
  higher.
- **Magnesium AZ31B is formed warm.** Flow stress at ε 0.1, tensile test, 0.002 s⁻¹ (A&T Fig. A.23):
  - 275 MPa at 50 °C;
  - 235 at 100 °C;
  - 195 at 150 °C;
  - 165 at 200 °C;
  - 142 at 235 °C.

**Carbon steels, UTS / YS in MPa** (B Table 13.4):

| Steel | as rolled | annealed |
|---|---|---|
| 1020 | 448 / 330 | 393 / 294 |
| 1040 | 620 / 413 | 518 / 356 |
| 1060 | 813 / 482 | 625 / 372 |
| 1080 | 965 / 586 | 615 / 375 |

Annealed alloy steels: 4340 744 / 472, 6150 667 / 412, 8620 536 / 385.

**Sheet grades with anisotropy** (A&T Table 4.2, p.38). The r-values matter for drawn parts (§4 LDR):

| Material | E GPa | YS MPa | UTS MPa | e_u % | e_t % | r̄ | Δr | K MPa | n |
|---|---|---|---|---|---|---|---|---|---|
| Al-killed drawing-quality steel | 207 | 193 | 296 | 24 | 43 | 1.8 | 0.7 | 529 | 0.22 |
| Interstitial-free steel | 207 | 165 | 317 | 25 | 45 | 1.9 | 0.5 | 564 | 0.23 |
| Rimmed steel | 207 | 214 | 303 | 22 | 42 | 1.1 | 0.4 | — | 0.20 |
| HSLA steel | 207 | 345 | 448 | 20 | 31 | 1.2 | 0.2 | — | 0.18 |
| Dual-phase steel | 207 | 414 | 621 | 14 | 20 | 1.0 | 0.1 | — | 0.16 |
| Bake-hardened steel | — | 225 | 350 | — | — | — | — | 591 | 0.20 |
| 301 stainless | 193 | 276 | 690 | 58 | 60 | 1.0 | 0.0 | — | 0.48 |
| 409 stainless | 207 | 262 | 469 | 23 | 30 | 1.2 | 0.1 | — | 0.20 |
| 3003-O aluminium | 69 | 48 | 110 | 23 | 33 | 0.6 | 0.2 | — | 0.24 |
| 5052-H32 aluminium | 60 (doubtful) | 175 | 230 | — | — | — | — | 371 | 0.16 |
| 6009-T4 aluminium | 69 | 131 | 234 | 21 | 26 | 0.6 | 0.1 | — | 0.23 |
| 6111-T4 aluminium | 73 | 168 | 298 | 23 | 25 | 0.6 | 0.1 | 533 | 0.24 |
| 70/30 brass | 110 | 110 | 331 | 54 | 61 | 0.9 | 0.2 | — | 0.56 |

**Cold-rolled low-carbon sheet** (A&T Table 6.3, p.74). AISI 1006–1008; ASTM A619 is DQ and A620 is DQSK:

| Quality | UTS MPa | YS MPa | Elong. % | r | n |
|---|---|---|---|---|---|
| CR commercial quality (CQ) | 331 | 234 | 36 | 1.2 | 0.20 |
| CR drawing quality (DQ) | 317 | 207 | 40 | 1.2 | 0.21 |
| CR DQ, Al-killed (DQSK) | 303 | 193 | 42 | 1.5 | 0.22 |
| CR interstitial-free (IF, EDDS) | 310 | 179 | 45 | 2.0 | 0.23 |
| HR commercial quality | 358 | 234 | 35 | 1.0 | 0.18 |
| HR drawing quality | 345 | 220 | 39 | 1.0 | 0.19 |

- A deep-drawn part's steel is DQSK or IF: aluminium-killed, non-ageing (A&T p.73, p.78).
- Bake-hardenable steel rises from YS 210–310 to 280–365 MPa after the paint bake (A&T p.76).
- MIT's "low-C annealed, n 0.26" sits above A&T's 0.18–0.23 for real sheet grades. Prefer A&T for sheet.

**Stainless, annealed** (A&T Table 6.5, specification minima; n from A&T p.80, p.82):

| Type | UTS MPa | YS MPa | Elong. % | n |
|---|---|---|---|---|
| 304 / 304L | 515 / 480 | 205 / 170 | 40 | 0.38–0.42 |
| 316 / 316L | 515 / 485 | 205 / 170 | 40 | — |
| 301 | — | — | — | ≥ 0.45 |
| 409 (ferritic) | 380 | 205 | 20 | 0.18–0.22, r 1.1–1.8 |
| 430 / 439 (ferritic) | 450 | 205 | 20 / 22 | 0.18–0.22, r 1.1–1.8 |
| 420 (martensitic) | 690 | — | 15 | — |

MIT's "304 annealed n 0.45" is high for 304. A&T gives 0.38–0.42 and puts 0.45 at 301.

**Aluminium body sheet** (A&T Table 6.8, p.84; temper as supplied for forming):

| Alloy | UTS MPa | YS MPa | Elong. % | n | r |
|---|---|---|---|---|---|
| 5052 | 190 | 90 | 26 | 0.26 | 0.66 |
| 5182 | 265 | 125 | 28 | 0.33 | 0.8 |
| 5022 | 275 | 135 | 30 | 0.30 | 0.67 |
| 6016 | 235 | 130 | 28 | 0.23 | 0.7 |
| 6022 | 275 | 155 | 31 | 0.25 | 0.6 |
| 6111 | 290 | 160 | 28 | 0.26 | 0.6 |

- 5754-O, 1.3 mm, from the bulge test: σ = 400·ε^0.24 MPa (A&T Fig. 6.7).
- 2024-O: K 266 MPa, n 0.134 (A&T p.117). Compare MIT 2024-T4: K 690, n 0.16.
- MIT's 5052-O n 0.13 is half A&T's 0.26.
- Aluminium's r is below 1, and steel's above 1 (A&T p.109).
- **Tempers:** O annealed; H1x strain hardened; H2x strain hardened then partly annealed; H3x stabilised; T4
  solution treated and naturally aged; T6 solution treated and artificially aged. 2xxx, 6xxx and 7xxx are
  heat-treatable (A&T p.84).

**Magnesium AZ31B-H24** (A&T Table 6.9):

| Temperature °C | 21 | 100 | 200 | 315 |
|---|---|---|---|---|
| UTS MPa | 290 | 207 | 103 | 41 |
| YS MPa | 221 | 145 | 59 | 21 |
| Elongation % | 15 | 30 | 55 | 125 |

Magnesium sheet is formed warm.

**Steel A1011 DS type B** (A&T's drawing test): E 210 GPa, K 499 MPa, n 0.131, r̄ 1.5 (A&T Table 8.4).

**Coatings** (galvanized, galvannealed, aluminised, terne, prepainted): A&T gives no coating thickness. Use the
drawing's thickness as the total. The mill's dry-film lubricant is about 1 µm and negligible (A&T p.92).

**Friction coefficient μ in drawing** (B Table 6.3):
- mineral oil: steel 0.14–0.16, aluminium 0.15;
- graphite grease: steel 0.06–0.10;
- dry: steel 0.18–0.20, aluminium 0.35.
- A&T has lower values with a lubricant and higher ones dry:
  - typical deep drawing 0.04–0.10 (A&T p.111);
  - measured 0.07–0.09 on DS steel and 0.04 on 2024-O;
  - by regime (A&T Fig. 7.2): dry > 0.3, boundary 0.1–0.3, mixed 0.03–0.1, hydrodynamic < 0.03.
- Hot stamping 22MnB5 with Al-Si coating: about 0.52–0.58 dry and 0.30 with lubricant (A&T Fig. 7.17).
- Coulomb friction τ = μ·p holds only up to the shear yield k = σ̄/√3, so μ < 0.577. Past that it is shear
  friction, τ = m·k with 0 ≤ m ≤ 1 (A&T Eq 7.1, 7.2).

## 7. Forces (only when asked what a part needs to be made)

**Shearing, blanking, punching** (B 4.3, 4.4, 4.6; MIT): F = L·T·τ = 0.7·L·T·UTS, where L is the cut
perimeter.
- The press needs 1.3·F.
- A shear angle on the tool cuts the force to k·F:
  - k = 0.4–0.6 with a bevel height of T;
  - k = 0.2–0.4 with a bevel height of 2T;
  - bevel height ≤ 2T and angle ≤ 5° for T ≤ 3 mm; height T and angle ≤ 8° above that.
  - On a blanking tool the bevel goes on the die; on a punching tool, on the punch.
- Worked check: Ø76 disc, T 3, τ 530 MPa → F = 379 kN, press ≈ 493 kN (50 t).

**Bending**, with UTS the tensile strength, w the bend length and l the die opening:
- U-die: F = 0.67·UTS·w·T²/l, with l = Ri + Rk + T (B 5.7).
  - Add 30% with an ejector.
  - Bottom planishing: F = p·A, with p = 78–147 MPa for steel (B Table 5.1).
- Wiping die: F = 0.33·UTS·w·T²/l (B 5.8).
- V-die air bend: F = w·T²·UTS/W, with W the die opening (MIT).
  - Coining the bend after it: F₁ = 2·p·b·c·cos(φ/2) (B 5.9a).
- Curling: F = M/(Ri + 0.5T), with M = n·UTS·b·T²/4 and n = 1.6–1.8 (B 5.10).
- Three-roll bending: B 5.12.

**Deep drawing:**
- Punch force F ≈ π·d·T·UTS·(D/d − 0.7) (B 6.8a).
  - It comes out 1.25–1.35 × the maximum forces in A&T's simulated cups (A&T Tables 8.6–8.24), so it errs high.
  - A&T's fuller form (Siebel; A&T Eq 8.16), with d_m = d₁ + T, F_N the holder force, and σ_fm,I and σ_fm,II the
    mean flow stresses in the flange and over the die radius:

    F_max = π·d_m·T·[e^(μπ/2)·1.1·σ_fm,I·ln(D_F/d_m) + 2μ·F_N/(π·D_F·T) + σ_fm,II·T/(2r_D)]

    The three terms are flange deformation, holder friction and bending over the die radius.
- A blank holder is needed unless both of these hold (B 11.10, 11.11; MIT says when D/T < 25–40):
  - first draw: T/D×100 ≥ 2% and m₁ ≥ 0.6;
  - later draws: T/d×100 ≥ 1.5% and m ≥ 0.8;
  - a hemisphere: T/D×100 ≥ 3%.
- Blank-holder pressure (Siebel; A&T Eq 8.7, p.111):
  - p = (0.002–0.003)·[(D/d₁ − 1)³ + D/(200T)]·UTS, which typically comes out at 1–3 MPa for steel.
  - B 11.12 prints the factor as (0.2–0.3), 100× too large, and uses d₁ in the second term.
  - Check: DR 2, D/T 343, UTS 258 MPa → 1.75 MPa. A&T's test used about 2.2–2.6 MPa (117 kN).
- Blank-holder force: F = π/4·[D² − (d_p + 2R_p)²]·p, the blank area under the holder (B 11.13; A&T Eq 8.8).
- Too little holder force wrinkles the flange; too much tears the wall near the punch radius (MIT forming
  window).

**Stretch forming over a die** (MIT capstan example): the tension builds as T_load = T_hold·e^(μθ) over the
die's contact angle θ, and the strain at the apex can be checked against the strain at necking (ε = n).

**Press capacity** (A&T Ch. 9, 10):
- A press must give the force at every point of the stroke where the part needs it (A&T Eq 9.1).
- A mechanical press gives its rated load L_N only from about 30° of crank before bottom dead centre (BDC)
  down to BDC (A&T p.152). That point is about 0.067 × stroke above BDC (A&T Eq 10.12).
- Higher up the load falls as L_N·sin 30°/sin α, where α is the crank angle before BDC: 0.71·L_N at 45°,
  0.58 at 60° and 0.50 at 90°.
- So a deep draw that needs its force high in the stroke can need more than B's 1.3·F. A hydraulic press gives
  its full force anywhere in the stroke (A&T p.133).
- Slide velocity for stamping: about 0.2–0.5 m/s (A&T p.147).

## 8. Press tools: proportions for a die model (B Ch. 8 to 14; A&T Ch. 9 to 13)

Use these when the request is to model a die or press tool, or one of its parts, and the drawing or prompt
leaves sizes open.

**8.1 Die set**
- Two parts:
  - the upper shoe (punch holder), carrying the punch plate, backing plate and punches;
  - the lower shoe, carrying the die block, guide rails, stripper and stops.
- Guide posts sit two or four to a set, in one of four layouts (B Fig. 8.3).
  - Make the posts on one side a different diameter so the set cannot go together wrong.
  - Fits: post in the lower shoe H7/p6 (or H6/p5); post in its bushing H7/h6 (or G7/h6).
  - A ball cage gives the closest guidance.
- Under OSHA 1910.217 a shank may align the punch holder but must not clamp it to the ram; clamp through
  holes or slots in the holder.

**8.2 Die block** (B 9.1, 9.2, Tables 9.1, 9.2):
- Height H = (10 + 5T + 0.7·√(a + b))·c, in mm, where a × b is the die opening. The book prints √(a + c);
  its own worked example uses √(a + b).
  - c by the work material's UTS: 117 MPa → 0.6, 245 → 0.8, 392 → 1.0, 784 → 1.3.
- Wall from the opening to the block edge: e = (10–12) + 0.8·H, plus 15–20% where the opening has a corner
  under 90°. So A = a + 2e and B = b + 2e.
- Check in bending: σ = 0.75·F·l/((B − b)·H²) ≤ 490 MPa, where l is the span between supports.
  - The book takes c from the next UTS column up, not interpolated: 372 MPa → 1.0.
  - Worked example: 100 × 200 opening, T 3, UTS 372 MPa, span l 120:
    - H = (10 + 15 + 0.7·√300)·1.0 = 37.2 → rounded up to 40;
    - e = 12 + 0.8·40 = 44 → rounded up to 50, so the block is 200 × 300;
    - F = 2(a + b)·T·0.8·UTS = 535.7 kN;
    - σ = 0.75·535 700·120/(100·40²) = 301 MPa ≤ 490.
    - The book prints F = 53.662 kN and σ = 402.6 MPa. The stress is F·l/((B − b)·H²) without the 0.75.
- Opening profile:
  - a straight land h (T < 0.5 → 3–5 mm; 0.5–5 → 5–10; 5–10 → 10–15), then a relief of 3–5°;
  - or a taper all the way, 10′–20′ for T < 1 and 25′–45′ for T 1–5;
  - holes of 5 mm or less: a straight land, then a relief bore of D = d + 3.
- Big or complex openings are sectioned. Break lines run square off the profile, never through an
  opening's corner (B Fig. 9.3).
  - Large thin blanks (T ≤ 1.5) may use welded hard edges up to 60 HRC.
  - Carbide inserts are pressed into a steel holder: SAE 4140, 4340 or 6145 at 38–42 HRC, about 2:1 holder
    to insert.

**8.3 Clearance, punch and die sizes** (B 4.1, 4.2, Tables 4.1, 4.2):
- Clearance per side, c. As a percentage of T, the double clearance 2c is:

  | Material | T < 1 | 1–2 | 2.1–3 | 3.1–5 | 5.1–7 |
  |---|---|---|---|---|---|
  | Low carbon steel, copper, soft brass | 5 | 6 | 7 | 8 | 9 |
  | Medium carbon steel (0.20–0.25% C), hard brass | 6 | 7 | 8 | 9 | 10 |
  | Hard steel (0.40–0.60% C) | 7 | 8 | 9 | 10 | 12 |

  Aluminium takes about twice the low-carbon value (B Table 4.2: 2c = 0.10 at T 1, 0.20 at T 2, 0.50 at T 5).
- Or c = k·T·√τ/6.32, with k = 0.01 (0.005–0.035) and τ in MPa.
- **Blanking:** the die is the part size and the punch is the die − 2c.
- **Punching a hole:** the punch is the hole size and the die is the punch + 2c.
- Drawing (B 11.4 to 11.8):
  - clearance c = T + k·√(10T), with k = 0.07 for steel, 0.02 for aluminium, 0.04 for other non-ferrous
    metals, and 0.20 for high-temperature alloys (A&T Table 8.2 adds the last);
  - part toleranced outside: die = d_min, punch = die − 2c;
  - part toleranced inside: punch = d_min inside, die = punch + 2c.
- Bending: the punch-to-die gap is at least the maximum sheet thickness. B 5.23 prints c = T_max − 0.1, which
  would pinch the sheet; read it as T_max + 0.1.

**8.4 Punches** (B 9.6 to 9.9):
- Compression: σ = F/A ≤ 980–1560 MPa for hardened tool steel.
- Buckling:
  - Free length l_max = √(π²·E·I_min/(4·F)), with F = L·T·0.8·UTS. The book prints 4l, not 4l², in 9.7.
  - A punch guided at its tip in the stripper may be √8 ≈ 2.8× longer.
- Put a hardened backing plate behind the punch head when 4F/(π·d_head²) > 245 MPa on the holder.
- Long thin punches get a stepped (larger) body or a guide bushing.
- Small punches are retained so they can be swapped (ball and screw, ball and spring, a screw with a flat).
- Faces:
  - flat;
  - concave;
  - bevel (blanking: shear on the die, so the blank stays flat);
  - double bevel (punching: shear on the punch).
- Springback correction of a bend punch: punch angle = 180° − φ_f/K_s (B 5.21, Table 5.4). Overbend 2–8%:
  less for steel, more for aluminium.

  | R_f/T | 1.0 | 1.6 | 2.5 | 4.0 | 6.3 | 10 | 25 |
  |---|---|---|---|---|---|---|---|
  | 2024-T | 0.92 | 0.905 | 0.88 | 0.85 | 0.80 | 0.70 | 0.35 |
  | 7075-O / 2024-O | 0.98 | 0.98 | 0.98 | 0.98 | 0.975 | 0.97 | 0.945 |
  | 7075-T | 0.935 | 0.93 | 0.925 | 0.915 | 0.88 | 0.85 | 0.748 |
  | 1100-O | 0.99 | 0.99 | 0.99 | 0.99 | 0.98 | 0.97 | 0.943 |

  - Radius: R_i = K_s·(R_f + T/2) − T/2.
  - Worked example: 7075-T, R_f 8, T 2, profile angle 108° (bend angle φ_f 72°), R_f/T 4 → K_s 0.915 →
    R_i = 0.915 × 9 − 1 = 7.235 mm and punch angle 180 − 72/0.915 = 101.31°. The book prints 5.405 mm and
    101.13°: it computed 0.915 × (8 − 1) − 1, against its own eq. 5.21.

**8.5 Strippers, springs, pads** (B 9.10 to 9.17):
- Stripping force F_s = C_s·F (B Table 9.3):

  | T (mm) | simple die | compound | punch and blank together |
  |---|---|---|---|
  | to 1 | 0.02–0.06 | 0.06–0.08 | 0.10–0.12 |
  | 1–5 | 0.06–0.08 | 0.10–0.12 | 0.12–0.15 |
  | > 5 | 0.08–0.10 | 0.12–0.15 | 0.15–0.20 |

- Helical spring (d wire, D coil, n active coils):
  - F_max = π·d³·τ/(8D), with τ = 490–685 MPa;
  - deflection f = 8·n·D³·F/(G·d⁴), with G = 75–83 GPa;
  - free length L = (n + 1.5)·d + n·s, with s_min = 0.1·d;
  - preload 0.1–0.2 F_max;
  - spaced evenly round the centre of pressure. B Appendix 4 lists standard springs and DIN 2093 disc
    springs.
- Disc (Belleville) springs:
  - in parallel, the load doubles at the same stroke;
  - in series, the stroke doubles at the same load.
- Urethane or rubber pad:
  - at least 68 Shore, h/D 0.5–1.5;
  - deflection f_max = 0.35–0.40·h;
  - p = 3.5 MPa at 0.4·h, so F = p·π/4·(D² − d²).

**8.6 Guiding and stopping the strip** (B Tables 9.4, 9.5):
- Channel width A = B + 2c, with c = 0.25–0.75 for fixed rails and 2.5–4.0 for sprung rails.
- Channel height H and stop height h by T, as manual feed / automatic feed / h:
  - 0.3–2 mm: 6–8 / 4–6 / 3;
  - 2–3: 8–10 / 6–8 / 4;
  - 3–4: 10–12 / 6–8 / 4;
  - 4–6: 12–15 / 8–10 / 5;
  - 6–10: 15–25 / 10–15 / 8.
- French (pitch) notch width:
  - T ≤ 1.5: (2–3)·T;
  - T > 1.5: 1.5·T for steel, 2·T for softer metals.
- Pilots fit the pierced hole within 0.02–0.15 mm. They are hardened, with a spherical or conical nose, and
  have a through hole behind them for knocking out.
- **Centre of pressure:** X = Σ(Lᵢ·xᵢ)/ΣLᵢ and Y = Σ(Lᵢ·yᵢ)/ΣLᵢ, using each cut edge's length and centroid.
  The shank and the press centre go on it.

**8.7 Drawing, bending and forming dies** (B Ch. 10 to 12):
- Draw ring:
  - corner radius R_p (§4) with a straight land h₀ = (3–5)·T;
  - or a conical ring with a 40–45° half-angle (up to 52°) for later draws, and 12–18° for ironing.
- Draw beads:
  - a bead that helps the flow sits on the ring, R = 0.05·d·√T (as the book prints it);
  - beads that restrict the flow sit on the holder, running along the straight sides of boxes.
- Punches are vented: an air hole down the axis.
- Single-action press: the blank holder rides on a cushion below the bed. Double-action press: the punch is
  on the inner slide and the holder on the outer slide.
- An ironing die strips with a segmental ring held by a garter spring.
- Multi-ring ironing dies space the rings so the cup is never free between two rings.
- Bending dies:
  - U and V dies with a pressure pad or ejector;
  - side cams or rocking segments to close a profile past 90°;
  - curling dies on a horizontal cam slide.
- Progressive dies:
  - pierce the pilot holes at the first station;
  - spread close holes over several stations;
  - put idle stations where blocks would be weak;
  - cut off last unless the shape forces otherwise;
  - balance the load about the slide's centre.

**8.8 Tool materials** (B Table 13.9):
- Cold-work tool steels:
  - A2: 57–62 HRC; blanking and forming dies, punches;
  - D2: 57–62 HRC; blanking, drawing, trimming, shear blades; very high wear resistance;
  - D3: 57–64 HRC; the highest abrasion resistance;
  - O1: 59–61 HRC; general dies, easy to machine.
- Short runs: zinc alloy (Kirksite), or aluminium 2024 / 7075.
- Guide bushings: aluminium bronze.
- Shoes: carbon steel. Guide posts: case-hardened steel.

**8.9 Quick die change** (B Ch. 14):
- Clamp force per clamp: F_c = W_d,max × 4/N_c, with equal numbers of clamps top and bottom.
- Die lifters: W_d < D_L × L_d × N_L, using only the length of lifter actually under the die.
- Payback in months: t = CI × 14.4/(DC × M × t_s).
- A&T (§9.3) describes the same sequence and clamp types, but gives no dimensions: no clamp slots, lifter
  ratings or standard heights.

**8.10 Fitting a die to the press** (A&T Ch. 9 to 13). These chapters give no physical sizes. What a die model
can use:
- **Heights:**
  - shut height = bolster to slide face at BDC;
  - daylight = bolster to slide face at top dead centre (TDC) = shut height + stroke (A&T p.130).
  - The die's closed height must fall within the press's shut-height adjustment. The adjustment also covers
    regrinding and sheet-thickness changes (A&T p.156).
- **Single-action press with a cushion** (A&T p.206, Fig. 13.7):
  - the die is on the slide and the punch on the bed;
  - the blank holder rides on pressure pins that pass through the lower die and the bolster to a cushion box;
  - so the lower die and the bolster carry through-holes on the press's pin pattern;
  - only the tallest pins carry load, so all pins are one height.
- **Double-action press:** the die is on the bed, the holder on the outer slide and the punch on the inner slide
  (A&T p.203; see §8.7).
- **Cushion force:**
  - a pneumatic cushion works at up to 1.6 MPa, so its piston area is A = F_BH/1.6 MPa (for example, 100 kN
    needs Ø282 mm) (A&T p.206);
  - a hydraulic cushion controls the force through the stroke;
  - multipoint cushions use 4 to 8 cylinders (A&T p.211).
- **Nitrogen gas springs in the die** (A&T p.214–216). Force rises over the stroke:
  - one-chamber springs, up to +70%;
  - two-chamber springs, or springs on a manifold plate, +10–20%.
- **The upper die's weight** sets the press counterbalance pressure (A&T p.157). Give it in the report when you
  model a die set.
- A gap-frame (C-frame) press goes up to about 2500 kN. Larger dies go in straight-side presses (A&T p.131).
- Strokes per minute (A&T p.148):
  - direct drive 90–1000, for blanking and shallow parts;
  - single gear reduction 35–150, for drawing;
  - double gear reduction 8–30, for large transfer presses.

## 9. Misprints found in the sources (do not copy them)

| Where | Printed | Use |
|---|---|---|
| B 4.10 (strip width, i rows) | (i + 1) | (i − 1) |
| B 5.23 (bend die gap) | T_max − 0.1 | T_max + 0.1 |
| B §5.7 springback example | R_i 5.405 mm, punch 101.13° | R_i 7.235 mm, punch 101.31° (eq. 5.21: K_s·(R_f + T/2) − T/2) |
| B §5.6 worked example total | 117.6 mm | 316.97 mm (the parts it lists) |
| B 9.1 (die block height) | √(a + c) | √(a + b) (the book's own example) |
| B §9.2.4 die block example | F 53.662 kN, σ 402.6 MPa | F 535.7 kN, σ 301 MPa (eq. 9.5a keeps the 0.75) |
| B 9.7 (Euler) | 4·l | 4·l² |
| B 11.1a (later draw radius) | d₁ − d_n | d_{n−1} − d_n |
| B 11.3a (box side b) | 0.35 | 0.035 |
| B Table 6.7 heading | d/h_c | h/d |
| B Table A3.2, 9 GA non-ferrous | .1019 in | .1144 in (2.906 mm) |
| B Table 2.1 bronze 500 °C, B Table 5.1 (aluminium/brass) | blank or inverted values | do not use those cells |
| B 11.12 (blank-holder pressure) | (0.2–0.3)·[(D/d₁ − 1)³ + d₁/(200T)]·UTS | (0.002–0.003)·[(D/d₁ − 1)³ + D/(200T)]·UTS (Siebel, A&T Eq 8.7) |
| A&T Eq 4.26 (FLD₀) | ln[1 + (23.3 + 14.13t)·n/0.21] | ln[1 + ((23.3 + 14.13t)/100)·n/0.21], t in mm (matches its Fig. 4.37) |
| A&T Eq 4.28 (stretch side) | ln[0.6(e^ε₂ − 1)] + e^FLD₀ | ln[0.6(e^ε₂ − 1) + e^FLD₀] |
| A&T p.9 (shear yield) | k = 2σ̄/√3 | k = σ̄/√3 |
| A&T p.41 (volume constancy) | ε₁ − ε₂ − ε₃ = 0 | ε₁ + ε₂ + ε₃ = 0 (its Eq 3.16) |
| A&T Table 4.1 (linear hardening) | σ̄ = σ₀ − P·ε̄ | σ̄ = σ₀ + P·ε̄ |
| A&T Table 4.2 heading | "Planar anisotropy, r" | Δr |
| A&T Table 4.2, 5052-H32 E | 60 GPa | doubtful; other aluminium rows are 69–73 |
| A&T Eq 8.14 | e^(μs/2) | e^(μπ/2) (as in its Eq 8.16) |
| A&T p.110 | r_P = 3–5 × r_D | r_P ≈ 1–1.25 × r_D, as in its own tools and material values |
| A&T Table 8.25 column | "Temperature" 0 / 90 / 45 °F | angle to the rolling direction 0° / 90° / 45° |
| A&T Table 6.7, AA5454 and AA5154 | UTS = YS (110, 105 MPa) | do not use those UTS values |
| A&T Table 6.7, AA6061 | 315 / 275 MPa, no temper | these are T6 values |
| A&T p.119 | more holder pressure on box corners | less on the corners, more on the sides (its pp.118, 125) |
| A&T Eq 10.11 (flywheel energy) | ½(ω₀ − ω₁)² | ½·I·(ω₀² − ω₁²) |
| A&T p.195 (parallelism) | 0.05–0.2 mm/m = 0.002–0.008 in/ft | 0.0006–0.0024 in/ft; use the mm/m values |
| A&T Table 12.1, emulsion bulk modulus | 2.5–3.5 GPa | at most about 2.4 GPa (water's value) |
| A&T Appendix B (glossary, pp.233–266) | — | missing from the PDF that was given; only the index's synonyms survive (§10) |

## 10. Terms on die and part drawings (A&T index cross-references, Ch. 2)

The same part goes by several names. Read a drawing's term as the one this file uses:

| On the drawing | Means |
|---|---|
| binder, binder ring, draw pad, hold-down, ring | blank holder (binder force = blank-holder force) |
| air pin, cushion pin, transfer pin | pressure pin (§8.10) |
| spleen / lock spleen | draw bead / locking bead |
| spank | restrike |
| French cut, pitch notch | French notch (§8.6) |
| advance, feed, progression | pitch of a strip |
| skeleton, scrap strip | the strip left after blanking |
| chop-off | cut-off |
| die button, pierce button | die bushing for a piercing punch |
| leader pin, rider pin, guide pin | guide post; its bushing is the guide-post bushing |
| locating pin, gauge pin | pilot or locator |
| kicker | ejector |
| stripper bolt | shoulder screw |
| nitro-dyne, nitrogen die cylinder | gas spring (§8.10) |
| compound die | combination die |
| toggle draw die | double-action die |
| ram, platen, plunger | press slide |
| gap frame, OBI (open-back inclinable) | C-frame press |
| flying, walking or dog-leg cam | aerial cam (one cam, four names) |
| spearing, hole flanging | extruding a hole (§5) |
| back-off, undercut | relief (behind a die land) |
| closed hem | flat (flattened) hem |
| loose hem | open hem (radius flat) |
| cup drawing, radial drawing | deep drawing |
| wrap forming | stretch forming |
| hydromechanical deep drawing | sheet hydroforming |

Definitions already given above: hem forms, joggle and flange types (§5), dimple (§5), and the bending
methods (§2). Two more from A&T Ch. 2:
- **Ironing** thins and evens a drawn wall by pushing the cup through a die ring smaller than wall + punch
  (A&T p.23).
- **Coining** thins or thickens the metal locally, for lettering or ribs, to the die's shape (A&T p.23).
