import type { DecompositionResult } from "../decomposition/types";

export interface GearParams {
  /** Gear geometry variant. Undefined falls back to spur. */
  gearSubtype?: "spur" | "helical" | "bevel";
  toothCount: number;
  outerRadius: number;
  faceWidth: number;
  hubRadius: number;
  boreRadius: number;
}

export const DEFAULT_GEAR_PARAMS: GearParams = {
  gearSubtype: "spur",
  toothCount: 8,
  outerRadius: 60,
  faceWidth: 20,
  hubRadius: 15,
  boreRadius: 8,
};

// ─────────────────────────────────────────────────────────────────────────────
// Subtype detection
// ─────────────────────────────────────────────────────────────────────────────

function detectSubtype(prompt: string): "spur" | "helical" | "bevel" {
  const key = prompt.toLowerCase().replace(/[\s-]+/g, "_");
  if (/bevel|miter|mitre|spiral_bevel|hypoid/.test(key)) return "bevel";
  if (/helical|herringbone|double_helical/.test(key)) return "helical";
  return "spur";
}

// ─────────────────────────────────────────────────────────────────────────────
// Parameter extraction
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Extracts gear geometry parameters from a validated decomposition manifest.
 * Never throws — missing components or undefined sizeHint fields fall back to
 * DEFAULT_GEAR_PARAMS values.
 *
 * @param prompt  The original user prompt used to detect gear subtype
 *                (spur / helical / bevel). Omit or pass "" to default to spur.
 */
export function extractGearParams(
  manifest: DecompositionResult,
  prompt = "",
): GearParams {
  const { components } = manifest;

  const disc = components.find((c) => c.canonicalType === "gear_disc");
  const tooth = components.find((c) => c.canonicalType === "gear_tooth");
  const hub = components.find((c) => c.canonicalType === "gear_hub");
  const boreComp = components.find((c) => c.canonicalType === "bore");

  const outerRadius = disc?.sizeHint.radius ?? DEFAULT_GEAR_PARAMS.outerRadius;
  const faceWidth = disc?.sizeHint.height ?? DEFAULT_GEAR_PARAMS.faceWidth;
  const toothCount = Math.max(tooth?.quantity ?? 20, 8);

  const defaultHubRadius = outerRadius * 0.25;
  const hubRadius = hub?.sizeHint.radius ?? defaultHubRadius;

  const defaultBoreRadius = hubRadius * 0.5;
  const rawBoreRadius = boreComp?.sizeHint.radius ?? defaultBoreRadius;
  const boreRadius = Math.min(rawBoreRadius, hubRadius - 2);

  const gearSubtype = detectSubtype(prompt);

  return { gearSubtype, toothCount, outerRadius, faceWidth, hubRadius, boreRadius };
}

// ─────────────────────────────────────────────────────────────────────────────
// Internal geometry
// ─────────────────────────────────────────────────────────────────────────────

interface GearGeometry {
  rootRadius: number;
  rootHalfWidth: number;
  tipHalfWidth: number;
}

function computeGearGeometry(params: GearParams): GearGeometry {
  const { toothCount, outerRadius, hubRadius } = params;

  // Standard module from tip circle: r_a = M(N+2)/2  →  M = 2*r_a/(N+2)
  const module = (2 * outerRadius) / (toothCount + 2);
  const pitchRadius = outerRadius - module;
  const rootRadius = Math.max(pitchRadius - 1.25 * module, hubRadius + 2);

  // Tooth half-angle at root circle (90% of half-pitch — leaves gap between teeth)
  const halfToothAngleDeg = (180 / toothCount) * 0.9;
  // Tooth narrows toward tip — scale by radius ratio and taper factor
  const halfTipAngleDeg = halfToothAngleDeg * (rootRadius / outerRadius) * 0.8;

  const rootHalfWidth = rootRadius * Math.sin((halfToothAngleDeg * Math.PI) / 180);
  const tipHalfWidth = outerRadius * Math.sin((halfTipAngleDeg * Math.PI) / 180);

  return { rootRadius, rootHalfWidth, tipHalfWidth };
}

function r(n: number): string {
  return n.toFixed(2);
}

// ─────────────────────────────────────────────────────────────────────────────
// Subtype DSL generators
// ─────────────────────────────────────────────────────────────────────────────

function generateSpurGearDsl(params: GearParams): string {
  const { toothCount, outerRadius, faceWidth, boreRadius } = params;
  const { rootRadius, rootHalfWidth, tipHalfWidth } = computeGearGeometry(params);

  return [
    `FW = Param.number("Face Width", ${r(faceWidth)})`,
    `BR = Param.number("Bore Radius", ${r(boreRadius)})`,
    `disc = cylinder(FW, ${r(rootRadius)})`,
    `bore = cylinder(FW, BR)`,
    `body = subtract(disc, bore)`,
    `toothSk = sketch("xy")`,
    `toothSk.line(${r(rootRadius)}, -${r(rootHalfWidth)}, ${r(outerRadius)}, -${r(tipHalfWidth)})`,
    `toothSk.line(${r(outerRadius)}, -${r(tipHalfWidth)}, ${r(outerRadius)}, ${r(tipHalfWidth)})`,
    `toothSk.line(${r(outerRadius)}, ${r(tipHalfWidth)}, ${r(rootRadius)}, ${r(rootHalfWidth)})`,
    `toothSk.line(${r(rootRadius)}, ${r(rootHalfWidth)}, ${r(rootRadius)}, -${r(rootHalfWidth)})`,
    `tooth = extrude(toothSk, FW)`,
    `teeth = circularPattern(tooth, ${toothCount})`,
    `union(body, teeth)`,
  ].join("\n");
}

function generateHelicalGearDsl(params: GearParams): string {
  // True helical profile requires loft/sweep — not yet in DSL surface area.
  // Produce spur geometry with 1.2× face width as visual approximation.
  return generateSpurGearDsl({ ...params, faceWidth: params.faceWidth * 1.2 });
}

function generateBevelGearDsl(params: GearParams): string {
  const { toothCount, outerRadius, faceWidth, boreRadius } = params;
  // Frustum: large face at z=0, tapers toward apex.
  // innerRadius ≈ 0.65 × outerRadius — standard 1:1 bevel pair (45° pitch cone).
  const innerRadius = outerRadius * 0.65;
  // Tooth height capped at 0.6 × faceWidth to limit protrusion beyond cone taper.
  const toothHeight = faceWidth * 0.6;
  const { rootRadius, rootHalfWidth, tipHalfWidth } = computeGearGeometry(params);

  return [
    `FW = Param.number("Face Width", ${r(faceWidth)})`,
    `BR = Param.number("Bore Radius", ${r(boreRadius)})`,
    `cone = cylinder(FW, ${r(outerRadius)}, ${r(innerRadius)})`,
    `bore = cylinder(FW, BR)`,
    `body = subtract(cone, bore)`,
    `toothSk = sketch("xy")`,
    `toothSk.line(${r(rootRadius)}, -${r(rootHalfWidth)}, ${r(outerRadius)}, -${r(tipHalfWidth)})`,
    `toothSk.line(${r(outerRadius)}, -${r(tipHalfWidth)}, ${r(outerRadius)}, ${r(tipHalfWidth)})`,
    `toothSk.line(${r(outerRadius)}, ${r(tipHalfWidth)}, ${r(rootRadius)}, ${r(rootHalfWidth)})`,
    `toothSk.line(${r(rootRadius)}, ${r(rootHalfWidth)}, ${r(rootRadius)}, -${r(rootHalfWidth)})`,
    `tooth = extrude(toothSk, ${r(toothHeight)})`,
    `teeth = circularPattern(tooth, ${toothCount})`,
    `union(body, teeth)`,
  ].join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// Public dispatch
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generates executable ForgeCAD DSL for a gear.
 * Routes to the appropriate subtype generator based on params.gearSubtype.
 * Pure function — same params produce identical output.
 *
 * Subtypes:
 *   spur    — standard spur gear (default when subtype is undefined)
 *   helical — spur approximation with 1.2× face width (true helical needs loft)
 *   bevel   — cone frustum body with teeth at large-radius face
 */
export function generateGearDsl(params: GearParams): string {
  switch (params.gearSubtype) {
    case "helical": return generateHelicalGearDsl(params);
    case "bevel":   return generateBevelGearDsl(params);
    default:        return generateSpurGearDsl(params);
  }
}
