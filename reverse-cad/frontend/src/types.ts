export interface GenerateResponse {
  code: string;
  model: string;
  provider: "groq" | "kimi" | "openai" | "anthropic" | "mock" | "generator";
  /** Number of LLM calls made. > 1 means validation-driven retries occurred. */
  attempts: number;
  /** Set when the model returned a best-effort draft that failed validation. */
  warning?: string;
  /**
   * Base64-encoded STEP file from CadQuery execution.
   * When present, the frontend renders via STEP import instead of DSL.
   */
  stepData?: string;
  /**
   * Named parts from PARTS dict — name → base64-encoded STEP.
   * When present, the viewer shows a parts panel with per-part visibility.
   */
  parts?: Record<string, string>;
  /** "python" = CadQuery code; "dsl" or absent = legacy DSL. */
  codeLanguage?: "dsl" | "python";
  /**
   * What actually informed this generation, e.g. "local reference: car · web
   * research: citroen.com, wikipedia.org". Undefined when nothing matched.
   */
  sourceNote?: string;
}
