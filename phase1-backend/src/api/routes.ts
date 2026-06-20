import { Router } from "express";
import { uploadStep } from "./middleware/upload.middleware.js";
import { analysisController } from "./controllers/analysis.controller.js";

export const apiRouter: Router = Router();

/** Liveness/readiness probe. */
apiRouter.get("/health", (_req, res) => {
  res.json({ status: "ok", phase: 1 });
});

/**
 * Phase 1 endpoint:
 *   POST /v1/analysis/step
 *   multipart/form-data: file=<.step|.stp>, [heal=true|false]
 *   200 -> AnalysisResult JSON
 */
apiRouter.post("/analysis/step", uploadStep, (req, res, next) =>
  analysisController.analyzeStep(req, res, next),
);
