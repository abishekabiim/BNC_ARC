export interface GenerateResponse {
  code: string;
  model: string;
  provider: "groq" | "kimi" | "openai" | "anthropic" | "mock" | "generator";
  /** Number of LLM calls made. > 1 means validation-driven retries occurred. */
  attempts: number;
  /** Set when the model returned a best-effort draft that failed validation. */
  warning?: string;
}

export interface ClarifyQuestion {
  question: string;
  options?: string[];
}

export interface ClarifyResult {
  needsClarification: boolean;
  message?: string;
  questions?: ClarifyQuestion[];
}
