import { config as loadDotenv } from "dotenv";
import { z } from "zod";

loadDotenv();

/**
 * Centralised, validated environment. Fail fast on boot if misconfigured.
 * Never read process.env outside this module.
 */
const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),

  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(50 * 1024 * 1024),
  UPLOAD_TMP_DIR: z.string().default("./.tmp/uploads"),

  ANALYSIS_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  MAX_FACE_COUNT: z.coerce.number().int().positive().default(200_000),

  MESH_DEFLECTION: z.coerce.number().positive().default(0.1),
});

export type Env = z.infer<typeof EnvSchema>;

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env: Env = parsed.data;
export const isProd = env.NODE_ENV === "production";
