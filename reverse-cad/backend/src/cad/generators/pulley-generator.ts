import type { DecompositionResult } from "../decomposition/types";

export interface PulleyParams {
  pulleySubtype?: "flat_pulley" | "v_belt_pulley";
  outerRadius: number;
  width: number;
  boreRadius: number;
  grooveCount: number;   // v_belt: ≥ 1; flat: 0 (ignored by flat generator)
  flangeRadius: number;  // 0 = no flanges; > outerRadius = flanges; v_belt: 0 (ignored)
  flangeThick: number;   // axial thickness of each flange; 0 = no flanges
}

export const DEFAULT_PULLEY_PARAMS: PulleyParams = {
  pulleySubtype: "flat_pulley",
  outerRadius: 60,
  width: 30,
  boreRadius: 10,
  grooveCount: 0,
  flangeRadius: 0,
  flangeThick: 0,
};

// ─────────────────────────────────────────────────────────────────────────────
// Subtype detection
// ─────────────────────────────────────────────────────────────────────────────

function detectPulleySubtype(
  manifest: DecompositionResult,
  prompt: string,
): "flat_pulley" | "v_belt_pulley" {
  const { components } = manifest;

  // Manifest-based detection takes priority over prompt keywords.
  if (components.some((c) => c.canonicalType === "v_groove_element")) return "v_belt_pulley";
  if (components.some((c) => c.canonicalType === "belt_groove")) return "flat_pulley";

  // Prompt fallback.
  const key = prompt.toLowerCase().replace(/[\s-]+/g, "_");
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

  return { pulleySubtype, outerRadius, width, boreRadius, grooveCount, flangeRadius, flangeThick };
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

// ─────────────────────────────────────────────────────────────────────────────
// Public dispatch
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generates executable ForgeCAD DSL for a pulley.
 * Routes to the appropriate subtype generator based on params.pulleySubtype.
 * Returns "" for degenerate geometry — callers must check validateDsl().ok.
 * Pure function — same params produce identical output.
 *
 * Subtypes:
 *   flat_pulley   — cylinder disc minus bore, optional washer flanges at each end
 *   v_belt_pulley — revolved cross-section profile with N V-grooves ("xz" sketch + revolve)
 */
export function generatePulleyDsl(params: PulleyParams): string {
  switch (params.pulleySubtype) {
    case "v_belt_pulley": return generateVBeltPulleyDsl(params);
    default:              return generateFlatPulleyDsl(params);
  }
}
