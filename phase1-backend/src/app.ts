import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { logger } from "./utils/logger.js";
import { apiRouter } from "./api/routes.js";
import { errorHandler, notFound } from "./api/middleware/error.middleware.js";

export function createApp(): Express {
  const app = express();

  app.use(pinoHttp({ logger }));
  app.use(cors());
  // JSON only for non-multipart endpoints; multipart handled by multer per-route.
  app.use(express.json({ limit: "256kb" }));

  app.use("/v1", apiRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
