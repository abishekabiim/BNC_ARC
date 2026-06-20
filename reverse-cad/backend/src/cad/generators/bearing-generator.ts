import type { DecompositionResult } from "../decomposition/types";

export interface BearingParams {
  bearingSubtype?: "deep_groove" | "thrust";
  outerRadius: number;
  innerRadius: number;
  /** deep_groove: bearing axial width (ring height). thrust: race washer thickness. */
  height: number;
  ballRadius: number;
  ballCount: number;
}

export const DEFAULT_BEARING_PARAMS: BearingParams = {
  bearingSubtype: "deep_groove",
  outerRadius: 30,
  innerRadius: 12,
  height: 8,
  ballRadius: 4,
  ballCount: 12,
};

// ─────────────────────────────────────────────────────────────────────────────
// Subtype detection
// ─────────────────────────────────────────────────────────────────────────────

function detectBearingSubtype(prompt: string): "deep_groove" | "thrust" {
  const key = prompt.toLowerCase().replace(/[\s-]+/g, "_");
  if (/thrust|axial_ball|axial_bearing|thrust_washer/.test(key)) return "thrust";
  return "deep_groove";
}

// ─────────────────────────────────────────────────────────────────────────────
// Parameter extraction
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Extracts bearing geometry parameters from a validated decomposition manifest.
 * Never throws — missing components or undefined sizeHint fields fall back to
 * DEFAULT_BEARING_PARAMS values.
 *
 * @param prompt  The original user prompt used to detect bearing subtype
 *                (deep_groove / thrust). Omit or pass "" to default to deep_groove.
 */
export function extractBearingParams(
  manifest: DecompositionResult,
  prompt = "",
): BearingParams {
  const { components } = manifest;

  const outerComp = components.find((c) => c.canonicalType === "bearing_outer_race");
  const innerComp = components.find((c) => c.canonicalType === "bearing_inner_race");
  const ballComp  = components.find((c) => c.canonicalType === "bearing_ball");

  const outerRadius = outerComp?.sizeHint.radius ?? DEFAULT_BEARING_PARAMS.outerRadius;
  const height      = outerComp?.sizeHint.height ?? DEFAULT_BEARING_PARAMS.height;

  const rawInnerRadius = innerComp?.sizeHint.radius ?? DEFAULT_BEARING_PARAMS.innerRadius;
  const innerRadius = Math.min(rawInnerRadius, outerRadius - 4);

  const rawBallRadius = ballComp?.sizeHint.radius ?? DEFAULT_BEARING_PARAMS.ballRadius;
  const maxBallRadius = (outerRadius - innerRadius) / 2 - 1;
  const ballRadius = Math.min(rawBallRadius, maxBallRadius);

  const ballCount = Math.max(
    ballComp?.quantity ?? DEFAULT_BEARING_PARAMS.ballCount,
    6,
  );

  const bearingSubtype = detectBearingSubtype(prompt);

  return { bearingSubtype, outerRadius, innerRadius, height, ballRadius, ballCount };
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

function generateDeepGrooveDsl(params: BearingParams): string {
  const { outerRadius, innerRadius, height, ballRadius, ballCount } = params;

  const trackOuter  = outerRadius - ballRadius * 1.2;
  const trackInner  = innerRadius + ballRadius * 1.2;
  const pitchRadius = (outerRadius + innerRadius) / 2;
  const ballCenterZ = height / 2;

  // Raceway groove space must accommodate at least one ball diameter.
  if (trackOuter <= trackInner) return "";

  return [
    `OR = Param.number("Outer Radius", ${r(outerRadius)})`,
    `IR = Param.number("Inner Radius", ${r(innerRadius)})`,
    `H = Param.number("Height", ${r(height)})`,
    `BR = Param.number("Ball Radius", ${r(ballRadius)})`,
    `outerRace = subtract(cylinder(H, OR), cylinder(H, ${r(trackOuter)}))`,
    `innerRace = subtract(cylinder(H, ${r(trackInner)}), cylinder(H, IR))`,
    `ballRaw = sphere(BR)`,
    `ball = translate(ballRaw, ${r(pitchRadius)}, 0, ${r(ballCenterZ)})`,
    `balls = circularPattern(ball, ${ballCount})`,
    `union(union(outerRace, innerRace), balls)`,
  ].join("\n");
}

function generateThrustDsl(params: BearingParams): string {
  const { outerRadius, innerRadius, height, ballRadius, ballCount } = params;

  const pitchRadius    = (outerRadius + innerRadius) / 2;
  const ballCenterZ    = height + ballRadius;
  const upperRaceOffset = height + 2 * ballRadius;

  return [
    `OR = Param.number("Outer Radius", ${r(outerRadius)})`,
    `IR = Param.number("Inner Radius", ${r(innerRadius)})`,
    `RH = Param.number("Race Height", ${r(height)})`,
    `BR = Param.number("Ball Radius", ${r(ballRadius)})`,
    `lowerRace = subtract(cylinder(RH, OR), cylinder(RH, IR))`,
    `upperRace = translate(lowerRace, 0, 0, ${r(upperRaceOffset)})`,
    `ballRaw = sphere(BR)`,
    `ball = translate(ballRaw, ${r(pitchRadius)}, 0, ${r(ballCenterZ)})`,
    `balls = circularPattern(ball, ${ballCount})`,
    `union(union(lowerRace, upperRace), balls)`,
  ].join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// Public dispatch
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generates executable ForgeCAD DSL for a bearing.
 * Routes to the appropriate subtype generator based on params.bearingSubtype.
 * Returns "" for degenerate geometry — callers must check validateDsl().ok.
 * Pure function — same params produce identical output.
 *
 * Subtypes:
 *   deep_groove — radial ball bearing (outer ring + inner ring + balls)
 *   thrust      — axial ball bearing (lower washer + upper washer + balls)
 */
export function generateBearingDsl(params: BearingParams): string {
  switch (params.bearingSubtype) {
    case "thrust": return generateThrustDsl(params);
    default:       return generateDeepGrooveDsl(params);
  }
}
