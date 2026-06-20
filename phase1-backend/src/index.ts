import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./utils/logger.js";
import { warmupOcct } from "./services/occt/occt-loader.js";

async function main(): Promise<void> {
  const app = createApp();

  // Compile the WASM kernel before accepting traffic so the first request is fast.
  await warmupOcct().catch((err) => {
    logger.error({ err }, "OCCT warmup failed; continuing (will retry lazily)");
  });

  const server = app.listen(env.PORT, () => {
    logger.info(`Reverse-CAD backend (Phase 1) listening on :${env.PORT}`);
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, "shutting down");
    server.close(() => process.exit(0));
    // Force-exit if connections linger.
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.fatal({ err }, "fatal boot error");
  process.exit(1);
});
