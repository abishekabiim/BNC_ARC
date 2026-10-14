export interface ValidationError {
  filePath: string;
  componentSlug?: string;
  module: string;
  severity: 'error' | 'warning';
  message: string;
  field?: string;
  /** Stable machine-readable code. Does not change when message text changes. */
  code?: string;
}

export class CflLoaderError extends Error {
  constructor(
    message: string,
    public readonly errors: ValidationError[],
  ) {
    super(message);
    this.name = 'CflLoaderError';
  }
}
