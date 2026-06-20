import type { AABB, FaceRecord, SurfaceType } from "./geometry.js";

/** Length unit declared by the STEP file before normalisation to mm. */
export type SourceUnit = "mm" | "cm" | "m" | "inch" | "foot" | "unknown";

export interface HealingReport {
  /** Did the shape pass BRepCheck before any fixing. */
  validOnImport: boolean;
  /** Did we run ShapeFix. */
  healed: boolean;
  /** Free-text notes surfaced to the user as a trust signal. */
  notes: string[];
}

export interface AnalysisMetrics {
  faceCount: number;
  solidCount: number;
  shellCount: number;
  /** Sum of face areas, mm². */
  totalSurfaceArea: number;
  /** Total solid volume, mm³ (0 if no closed solids). */
  volume: number;
  bbox: AABB;
  /** Histogram of faces by classified surface type. */
  faceTypeHistogram: Record<SurfaceType, number>;
}

/**
 * The Phase 1 JSON contract. This is the single output object the API returns.
 */
export interface AnalysisResult {
  schemaVersion: 1;
  analysisId: string;
  source: {
    filename: string;
    bytes: number;
    sha256: string;
    declaredUnit: SourceUnit;
    /** Factor applied to convert source units to mm. */
    unitScaleToMm: number;
  };
  healing: HealingReport;
  metrics: AnalysisMetrics;
  faces: FaceRecord[];
  timing: {
    importMs: number;
    detectionMs: number;
    classificationMs: number;
    totalMs: number;
  };
}
