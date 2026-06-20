import type { Request, Response, NextFunction } from "express";
import { ValidationError } from "../../utils/errors.js";
import { analysisService } from "../../services/analysis/analysis.service.js";
import { AnalyzeBodySchema } from "../validators/analysis.schema.js";

/**
 * HTTP boundary only: extract the file, validate the request shape, delegate to
 * the analysis service, return JSON. No geometry logic here.
 */
export class AnalysisController {
  /** POST /v1/analysis/step  (multipart/form-data, field "file") */
  async analyzeStep(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const file = req.file;
      if (!file) {
        throw new ValidationError("Missing file. Send multipart/form-data with field 'file'.");
      }

      const parsedBody = AnalyzeBodySchema.safeParse(req.body ?? {});
      if (!parsedBody.success) {
        throw new ValidationError("Invalid request body", parsedBody.error.flatten().fieldErrors);
      }

      const result = await analysisService.analyze({
        filename: file.originalname,
        buffer: file.buffer,
      });

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
}

export const analysisController = new AnalysisController();
