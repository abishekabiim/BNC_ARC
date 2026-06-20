import type { ErrorRequestHandler, RequestHandler } from "express";
import { MulterError } from "multer";
import { AppError } from "../../utils/errors.js";
import { isProd } from "../../config/env.js";
import { logger } from "../../utils/logger.js";

/** 404 for unmatched routes. */
export const notFound: RequestHandler = (req, res) => {
  res.status(404).json({
    type: "about:blank",
    title: "Not Found",
    status: 404,
    detail: `No route for ${req.method} ${req.path}`,
  });
};

/** Centralised error → RFC 7807 problem+json. Never leaks internals in prod. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    res.status(status).json({
      type: "about:blank",
      title: "Upload Error",
      status,
      code: err.code,
      detail: err.message,
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.status).json({
      type: "about:blank",
      title: err.code,
      status: err.status,
      code: err.code,
      detail: err.message,
      ...(err.detail !== undefined ? { errors: err.detail } : {}),
    });
    return;
  }

  logger.error({ err, path: req.path }, "unhandled error");
  res.status(500).json({
    type: "about:blank",
    title: "Internal Server Error",
    status: 500,
    code: "internal_error",
    detail: isProd ? "An unexpected error occurred." : String(err?.message ?? err),
  });
};
