import type { DecompositionResult } from "../decomposition/types";

export interface PulleyParams {
  pulleySubtype?: "flat_pulley" | "v_belt_pulley" | "timing_pulley";
  outerRadius: number;
  width: number;
  boreRadius: number;
  grooveCount: number;   // v_belt: ≥ 1; flat/timing: 0 (ignored)
  flangeRadius: number;  // 0 = no flanges; > outerRadius = flanges; v_belt: 0 (ignored)
  flangeThick: number;   // axial thickness of each flange; 0 = no flanges
  teethCount: number;    // timing_pulley only: 0 = ignored by other subtypes
  toothHeight: number;   // timing_pulley only: radial tooth height; 0 = auto (12% of outerRadius)
}

export const DEFAULT_PULLEY_PARAMS: PulleyParams = {
  pulleySubtype: "flat_pulley",
  outerRadius: 60,
  width: 30,
  boreRadius: 10,
  grooveCount: 0,
  flangeRadius: 0,
  flangeThick: 0,
  teethCount: 20,
  toothHeight: 0,
};

/**
 * Builds PulleyParams directly from plain numbers (diameters, not radii —
 * matches how dimensions are normally read off a photo/drawing). Used by the
 * image-based generation path, which extracts these via a dedicated vision
 * call rather than the DecompositionResult manifest extractPulleyParams()
 * expects (that's text-prompt-only — see anthropic.ts's decompose() usage).
 */
export function buildTimingPulleyParams(raw: {
  outerDiameter: number;
  width: number;
  teethCount: number;
  boreDiameter: number;
  flangeDiameter?: number;
  flangeThickness?: number;
}): PulleyParams {
  const outerRadius = raw.outerDiameter / 2;
  const boreRadius = Math.min(raw.boreDiameter / 2, outerRadius - 8);
  const flangeRadius = raw.flangeDiameter && raw.flangeDiameter > raw.outerDiameter
    ? raw.flangeDiameter / 2
    : 0;
  // Fallback (when the vision extraction call doesn't return a thickness) is
  // scaled to the toothed section's width, not a flat constant — a flat "3"
  // produced a paper-thin ~3mm disc under a 60-70mm-diameter flange (looks
  // like a flying saucer), regardless of how large the rest of the part is.
  // Real timing-pulley flanges are usually a substantial fraction of the
  // toothed width, not a token lip.
  const flangeThick = flangeRadius > 0 ? Math.max(raw.flangeThickness ?? raw.width * 0.5, 3) : 0;
  return {
    pulleySubtype: "timing_pulley",
    outerRadius,
    width: raw.width,
    boreRadius,
    grooveCount: 0,
    flangeRadius,
    flangeThick,
    teethCount: Math.min(Math.max(Math.round(raw.teethCount), 8), 60),
    toothHeight: 0,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Subtype detection
// ─────────────────────────────────────────────────────────────────────────────

function detectPulleySubtype(
  manifest: DecompositionResult,
  prompt: string,
): "flat_pulley" | "v_belt_pulley" | "timing_pulley" {
  const { components } = manifest;
  const key = prompt.toLowerCase().replace(/[\s-]+/g, "_");

  // Manifest-based detection takes priority over prompt keywords.
  if (components.some((c) => c.canonicalType === "v_groove_element")) return "v_belt_pulley";
  if (/timing|toothed|gt2|htd|synchronous/.test(key)) return "timing_pulley";
  if (components.some((c) => c.canonicalType === "belt_groove")) return "flat_pulley";

  // Prompt fallback.
  if (/v_belt|vbelt|v_groove|sheave/.test(key)) return "v_belt_pulley";
  return "flat_pulley";
}

// ─────────────────────────────────────────────────────────────────────────────
// Parameter extraction
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Extracts pulley geometry parameters from a validated decomposition manifest.
 * Never throws — missing components or undefined sizeHint fields fall back to
 * DEFAULT_PULLEY_PARAMS values.
 *
 * Subtype is resolved from manifest components first (most reliable), then
 * from prompt keywords, then defaults to flat_pulley.
 *
 * @param prompt  The original user prompt. Omit or pass "" to use manifest detection only.
 */
export function extractPulleyParams(
  manifest: DecompositionResult,
  prompt = "",
): PulleyParams {
  const { components } = manifest;

  const discComp   = components.find((c) => c.canonicalType === "pulley_disc");
  const boreComp   = components.find((c) => c.canonicalType === "bore");
  const grooveComp = components.find((c) => c.canonicalType === "v_groove_element");
  const flangeComp = components.find((c) => c.canonicalType === "pulley_flange");

  const outerRadius = discComp?.sizeHint.radius ?? DEFAULT_PULLEY_PARAMS.outerRadius;
  const width       = discComp?.sizeHint.height ?? DEFAULT_PULLEY_PARAMS.width;

  const rawBoreRadius = boreComp?.sizeHint.radius ?? DEFAULT_PULLEY_PARAMS.boreRadius;
  const boreRadius = Math.min(rawBoreRadius, outerRadius - 4);

  const pulleySubtype = detectPulleySubtype(manifest, prompt);

  const rawGrooveCount = grooveComp?.quantity ?? (pulleySubtype === "v_belt_pulley" ? 1 : 0);
  const grooveCount = pulleySubtype === "v_belt_pulley"
    ? Math.min(Math.max(rawGrooveCount, 1), 6)
    : 0;

  const rawFlangeRadius = flangeComp?.sizeHint.radius ?? 0;
  const flangeRadius = rawFlangeRadius > outerRadius ? rawFlangeRadius : 0;

  const rawFlangeThick = flangeRadius > 0
    ? (flangeComp?.sizeHint.height ?? Math.min(4, width * 0.1))
    : 0;
  const flangeThick = flangeRadius > 0
    ? Math.min(rawFlangeThick, width / 2 - 1)
    : 0;

  const toothComp = components.find((c) => c.canonicalType === "gear_tooth");
  const teethCount = pulleySubtype === "timing_pulley"
    ? Math.min(Math.max(toothComp?.quantity ?? DEFAULT_PULLEY_PARAMS.teethCount, 8), 60)
    : 0;

  return {
    pulleySubtype, outerRadius, width, boreRadius, grooveCount, flangeRadius, flangeThick,
    teethCount, toothHeight: 0,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Internal helpers
// ─────────────────────────────────────────────────────────────────────────────

function r(n: number): string {
  return n.toFixed(2);
}

// ─────────────────────────────────────────────────────────────────────────────
// Subtype DSL generators
// ─────────────────────────────────────────────────────────────────────────────

function generateFlatPulleyDsl(params: PulleyParams): string {
  const { outerRadius, width, boreRadius, flangeRadius, flangeThick } = params;

  if (flangeRadius > 0 && flangeThick > 0) {
    return [
      `OR = Param.number("Outer Radius", ${r(outerRadius)})`,
      `W = Param.number("Width", ${r(width)})`,
      `BR = Param.number("Bore Radius", ${r(boreRadius)})`,
      `FR = Param.number("Flange Radius", ${r(flangeRadius)})`,
      `disc = cylinder(W, OR)`,
      `body = subtract(disc, cylinder(W, BR))`,
      `flangeBase = cylinder(${r(flangeThick)}, FR)`,
      `flange = subtract(flangeBase, cylinder(${r(flangeThick)}, OR))`,
      `rightFlange = translate(flange, 0, 0, ${r(width - flangeThick)})`,
      `union(union(body, flange), rightFlange)`,
    ].join("\n");
  }

  return [
    `OR = Param.number("Outer Radius", ${r(outerRadius)})`,
    `W = Param.number("Width", ${r(width)})`,
    `BR = Param.number("Bore Radius", ${r(boreRadius)})`,
    `disc = cylinder(W, OR)`,
    `subtract(disc, cylinder(W, BR))`,
  ].join("\n");
}

function generateVBeltPulleyDsl(params: PulleyParams): string {
  const { outerRadius, width, boreRadius, grooveCount } = params;

  const rimMargin = Math.max(3.0, width * 0.08);
  const slotWidth = (width - 2 * rimMargin) / grooveCount;
  // Cap grooveDepth so the groove always fits in its slot with a 10% margin.
  // This prevents the degenerate check from firing for any extractPulleyParams output.
  const maxDepthForSlot = (slotWidth * 0.9) / (2 * Math.tan((20 * Math.PI) / 180));
  const grooveDepth = Math.min(
    outerRadius * 0.20,
    (outerRadius - boreRadius) / 2 - 2,
    maxDepthForSlot,
  );
  const grooveHalfW = grooveDepth * Math.tan((20 * Math.PI) / 180);
  const gBottom     = outerRadius - grooveDepth;

  // Groove wider than its slot — only reachable via externally-constructed params.
  if (grooveHalfW * 2 >= slotWidth) return "";

  const grooves = Array.from({ length: grooveCount }, (_, i) => {
    const gCenter = rimMargin + slotWidth * (i + 0.5);
    return {
      gLeft:   gCenter - grooveHalfW,
      gCenter,
      gRight:  gCenter + grooveHalfW,
    };
  });

  const lines: string[] = [
    `sk = sketch("xz")`,
    `sk.line(${r(boreRadius)}, 0, ${r(outerRadius)}, 0)`,
    `sk.line(${r(outerRadius)}, 0, ${r(outerRadius)}, ${r(grooves[0].gLeft)})`,
  ];

  for (let i = 0; i < grooveCount; i++) {
    const g = grooves[i];
    lines.push(`sk.line(${r(outerRadius)}, ${r(g.gLeft)}, ${r(gBottom)}, ${r(g.gCenter)})`);
    lines.push(`sk.line(${r(gBottom)}, ${r(g.gCenter)}, ${r(outerRadius)}, ${r(g.gRight)})`);
    if (i < grooveCount - 1) {
      lines.push(
        `sk.line(${r(outerRadius)}, ${r(g.gRight)}, ${r(outerRadius)}, ${r(grooves[i + 1].gLeft)})`,
      );
    }
  }

  lines.push(
    `sk.line(${r(outerRadius)}, ${r(grooves[grooveCount - 1].gRight)}, ${r(outerRadius)}, ${r(width)})`,
    `sk.line(${r(outerRadius)}, ${r(width)}, ${r(boreRadius)}, ${r(width)})`,
    `sk.line(${r(boreRadius)}, ${r(width)}, ${r(boreRadius)}, 0)`,
    `pulley = revolve(sk)`,
    `shaft = cylinder(${r(width + 2)}, ${r(boreRadius)})`,
    `subtract(pulley, shaft)`,
  );

  return lines.join("\n");
}

/**
 * Toothed timing/synchronous belt pulley — a plain cylinder ("root") with a
 * circular pattern of trapezoidal teeth reaching out to the tip radius, plus
 * an optional flange and a through bore. Reuses the exact tooth-sketch +
 * circularPattern() technique already proven correct in gear-generator.ts —
 * a real angular wedge shape per tooth, sized with an 85% duty cycle so teeth
 * nearly fill the circumference. This matters: an earlier freehand-LLM
 * attempt at this same shape placed small individual tooth boxes with plain
 * trig math and left ~25% angular gaps between them, exposing the smooth
 * root cylinder underneath and reading as "rods on a drum" instead of a
 * toothed pulley — the dense duty cycle here is what avoids that failure.
 */
function generateTimingPulleyDsl(params: PulleyParams): string {
  const { outerRadius, width, boreRadius, flangeRadius, flangeThick, teethCount } = params;
  const toothHeight = params.toothHeight > 0 ? params.toothHeight : outerRadius * 0.12;
  const rootRadius = Math.max(outerRadius - toothHeight, boreRadius + 4);

  const halfToothAngleDeg = (180 / teethCount) * 0.85;
  const halfTipAngleDeg = halfToothAngleDeg * 0.85; // slight taper toward tip
  const rootHalfWidth = rootRadius * Math.sin((halfToothAngleDeg * Math.PI) / 180);
  const tipHalfWidth = outerRadius * Math.sin((halfTipAngleDeg * Math.PI) / 180);

  const lines = [
    `TW = Param.number("Tooth Section Width", ${r(width)})`,
    `BR = Param.number("Bore Radius", ${r(boreRadius)})`,
    `body = cylinder(TW, ${r(rootRadius)})`,
    `toothSk = sketch("xy")`,
    `toothSk.line(${r(rootRadius)}, -${r(rootHalfWidth)}, ${r(outerRadius)}, -${r(tipHalfWidth)})`,
    `toothSk.line(${r(outerRadius)}, -${r(tipHalfWidth)}, ${r(outerRadius)}, ${r(tipHalfWidth)})`,
    `toothSk.line(${r(outerRadius)}, ${r(tipHalfWidth)}, ${r(rootRadius)}, ${r(rootHalfWidth)})`,
    `toothSk.line(${r(rootRadius)}, ${r(rootHalfWidth)}, ${r(rootRadius)}, -${r(rootHalfWidth)})`,
    `tooth = extrude(toothSk, TW)`,
    `teeth = circularPattern(tooth, ${teethCount})`,
    `pulleyBody = union(body, teeth)`,
  ];

  const hasFlange = flangeRadius > 0 && flangeThick > 0;
  if (hasFlange) {
    lines.push(
      `flange = cylinder(${r(flangeThick)}, ${r(flangeRadius)})`,
      `flangePlaced = translate(flange, 0, 0, TW)`,
      `assembled = union(pulleyBody, flangePlaced)`,
    );
  }

  const totalHeight = width + (hasFlange ? flangeThick : 0) + 2;
  lines.push(
    `bore = cylinder(${r(totalHeight)}, BR)`,
    `boreShifted = translate(bore, 0, 0, -1)`,
    `subtract(${hasFlange ? "assembled" : "pulleyBody"}, boreShifted)`,
  );

  return lines.join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// Public dispatch
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generates executable BNC ARC DSL for a pulley.
 * Routes to the appropriate subtype generator based on params.pulleySubtype.
 * Returns "" for degenerate geometry — callers must check validateDsl().ok.
 * Pure function — same params produce identical output.
 *
 * Subtypes:
 *   flat_pulley   — cylinder disc minus bore, optional washer flanges at each end
 *   v_belt_pulley — revolved cross-section profile with N V-grooves ("xz" sketch + revolve)
 *   timing_pulley — root cylinder + circular-patterned trapezoidal teeth, optional flange
 */
export function generatePulleyDsl(params: PulleyParams): string {
  switch (params.pulleySubtype) {
    case "v_belt_pulley": return generateVBeltPulleyDsl(params);
    case "timing_pulley": return generateTimingPulleyDsl(params);
    default:              return generateFlatPulleyDsl(params);
  }
}
