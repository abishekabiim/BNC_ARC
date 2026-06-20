import multer from "multer";
import { env } from "../../config/env.js";
import { UnsupportedFileError } from "../../utils/errors.js";

/**
 * In-memory upload: STEP files are small enough (≤ MAX_UPLOAD_BYTES) to hold in
 * RAM, and the kernel reads from a Buffer. Avoids disk churn and temp-file
 * cleanup. Single field "file".
 */
const storage = multer.memoryStorage();

export const uploadStep = multer({
  storage,
  limits: {
    fileSize: env.MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(step|stp)$/i.test(file.originalname);
    if (!ok) {
      cb(new UnsupportedFileError("Only .step / .stp files are accepted"));
      return;
    }
    cb(null, true);
  },
}).single("file");
