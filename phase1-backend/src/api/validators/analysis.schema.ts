import { z } from "zod";

/**
 * Request validation for the analyze endpoint. The file itself is validated by
 * multer + the STEP parser (magic bytes); here we validate the presence of the
 * file part and any optional flags carried in the multipart body.
 */
export const AnalyzeBodySchema = z.object({
  /** Optional: skip ShapeFix healing (debugging / already-clean files). */
  heal: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
});

export type AnalyzeBody = z.infer<typeof AnalyzeBodySchema>;
