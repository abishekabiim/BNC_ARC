import { createHash } from "node:crypto";
import { env } from "../../config/env.js";
import { UnsupportedFileError } from "../../utils/errors.js";
import { occtKernel } from "../occt/occt-kernel.js";
import type { ParsedShape } from "../occt/kernel.types.js";

const STEP_EXTENSIONS = [".step", ".stp"];
// STEP files are ASCII and begin with "ISO-10303-21".
const STEP_MAGIC = "ISO-10303-21";

export interface StepInput {
  filename: string;
  buffer: Buffer;
}

export interface StepParseOutput {
  shape: ParsedShape;
  sha256: string;
  bytes: number;
}

/**
 * Validates the upload is genuinely STEP, then delegates to the kernel to read
 * and heal it. Owns NO geometry logic — that lives in the kernel. The caller is
 * responsible for `output.shape.dispose()`.
 */
export class StepParserService {
  parse(input: StepInput): StepParseOutput {
    this.assertStep(input);
    // Returns a promise; kept sync-looking via the orchestrator's await.
    throw new Error("Use parseAsync");
  }

  async parseAsync(input: StepInput): Promise<StepParseOutput> {
    this.assertStep(input);

    const shape = await occtKernel.importStep(input.buffer, {
      heal: true,
      maxFaceCount: env.MAX_FACE_COUNT,
    });

    return {
      shape,
      bytes: input.buffer.byteLength,
      sha256: createHash("sha256").update(input.buffer).digest("hex"),
    };
  }

  private assertStep(input: StepInput): void {
    const lower = input.filename.toLowerCase();
    const extOk = STEP_EXTENSIONS.some((e) => lower.endsWith(e));
    if (!extOk) {
      throw new UnsupportedFileError("Only .step / .stp files are accepted", {
        filename: input.filename,
      });
    }
    // Magic-byte check on the head of the buffer (guards mislabelled uploads).
    const head = input.buffer.subarray(0, 64).toString("latin1");
    if (!head.includes(STEP_MAGIC)) {
      throw new UnsupportedFileError("File is not a valid STEP (missing ISO-10303-21 header)");
    }
  }
}

export const stepParserService = new StepParserService();
