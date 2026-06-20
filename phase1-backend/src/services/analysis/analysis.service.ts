import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import type { AnalysisMetrics, AnalysisResult } from "../../domain/types/analysis.js";
import type { AABB, FaceRecord, SurfaceType } from "../../domain/types/geometry.js";
import { TimeoutError } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";
import { stepParserService, type StepInput } from "../step/step-parser.service.js";
import { faceDetectionService } from "./face-detection.service.js";
import { faceClassificationService } from "./face-classification.service.js";

/**
 * Pipeline orchestrator for Phase 1:
 *   STEP buffer → parse/heal → detect faces → classify faces → metrics → JSON.
 *
 * Owns timing, the wall-clock guard, and guaranteed disposal of OCCT handles.
 * Holds NO geometry/HTTP logic of its own — purely composition.
 */
export class AnalysisService {
  async analyze(input: StepInput): Promise<AnalysisResult> {
    const t0 = performance.now();
    const analysisId = randomUUID();
    logger.info({ analysisId, filename: input.filename }, "analysis: start");

    return this.withTimeout(env.ANALYSIS_TIMEOUT_MS, async () => {
      // 1) Parse + heal
      const tImport0 = performance.now();
      const parsed = await stepParserService.parseAsync(input);
      const importMs = performance.now() - tImport0;

      try {
        const { shape } = parsed;

        // 2) Detect + 3) Classify (single pass)
        const tDetect0 = performance.now();
        const faces: FaceRecord[] = [];
        const histogram = faceClassificationService.emptyHistogram();

        faceDetectionService.detect(shape, (face) => {
          const record = faceClassificationService.classify(face);
          faces.push(record);
          histogram[record.surfaceType] += 1;
        });
        const detectionMs = performance.now() - tDetect0;

        // 4) Metrics
        const tClassify0 = performance.now();
        const counts = shape.counts();
        const metrics: AnalysisMetrics = {
          faceCount: faces.length,
          solidCount: counts.solids,
          shellCount: counts.shells,
          totalSurfaceArea: round(sum(faces.map((f) => f.area)), 6),
          volume: round(shape.volume(), 6),
          bbox: shape.boundingBox(),
          faceTypeHistogram: histogram,
        };
        const classificationMs = performance.now() - tClassify0;

        const result: AnalysisResult = {
          schemaVersion: 1,
          analysisId,
          source: {
            filename: input.filename,
            bytes: parsed.bytes,
            sha256: parsed.sha256,
            declaredUnit: shape.declaredUnit,
            unitScaleToMm: shape.unitScaleToMm,
          },
          healing: shape.healing,
          metrics,
          faces,
          timing: {
            importMs: round(importMs, 2),
            detectionMs: round(detectionMs, 2),
            classificationMs: round(classificationMs, 2),
            totalMs: round(performance.now() - t0, 2),
          },
        };

        logger.info(
          { analysisId, faces: faces.length, totalMs: result.timing.totalMs },
          "analysis: done",
        );
        return result;
      } finally {
        // Always release OCCT handles, even on partial failure.
        parsed.shape.dispose();
      }
    });
  }

  private async withTimeout<T>(ms: number, fn: () => Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new TimeoutError(`Analysis exceeded ${ms}ms`)), ms);
    });
    try {
      return await Promise.race([fn(), timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}

function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}
function round(n: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

// Re-export for typing convenience at call sites.
export type { AABB, SurfaceType };

export const analysisService = new AnalysisService();
