/**
 * Typed application errors. The error middleware maps these to RFC 7807 responses.
 * Anything not an AppError becomes a 500 with no internal detail leaked.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly detail?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, detail?: unknown) {
    super(400, "validation_error", message, detail);
  }
}

export class UnsupportedFileError extends AppError {
  constructor(message: string, detail?: unknown) {
    super(415, "unsupported_file", message, detail);
  }
}

/** STEP could not be read/translated into a valid OCCT shape. */
export class StepParseError extends AppError {
  constructor(message: string, detail?: unknown) {
    super(422, "step_parse_error", message, detail);
  }
}

/** Geometry is valid STEP but exceeds configured analysis limits. */
export class AnalysisLimitError extends AppError {
  constructor(message: string, detail?: unknown) {
    super(413, "analysis_limit_exceeded", message, detail);
  }
}

export class TimeoutError extends AppError {
  constructor(message: string) {
    super(504, "analysis_timeout", message);
  }
}
