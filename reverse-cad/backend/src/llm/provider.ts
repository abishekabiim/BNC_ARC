export interface GenerateResult {
  code: string;
  model: string;
  provider: "groq" | "kimi" | "openai" | "anthropic" | "mock" | "generator";
  /** Number of LLM calls made (> 1 means validation-driven retries occurred). */
  attempts: number;
  /**
   * Set when generation could NOT fully satisfy validation but a best-effort
   * draft is still returned so the user can fix it manually in the editor.
   * Undefined on clean success.
   */
  warning?: string;
}

export interface ReferenceImage {
  base64: string;
  mimeType: string;
}

export interface LlmProvider {
  readonly name: "groq" | "kimi" | "openai" | "anthropic" | "mock";
  generate(
    prompt: string,
    onProgress?: (msg: string) => void,
    imageBase64?: string,
    imageMimeType?: string,
    referenceImages?: ReferenceImage[],
    /** When true, bypass deterministic fast-path generators (used by /api/modify). */
    skipGenerators?: boolean,
  ): Promise<GenerateResult>;
  /**
   * Optional pre-generation intake: decide whether the request is specific
   * enough to model, or return short clarifying questions for the chat UI.
   * Providers that don't implement it simply skip clarification.
   */
  clarify?(prompt: string): Promise<import("./clarify").ClarifyResult>;
}

/** True if a line looks like DSL: a comment, declaration, assignment, or call. */
function looksLikeDslLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (t.startsWith("//")) return true;
  if (/^(const|let|var|return)\s/.test(t)) return true;       // declaration / return
  if (/^[a-zA-Z_][a-zA-Z0-9_]*\s*=/.test(t)) return true;     // assignment: name = ...
  if (/^[a-zA-Z_][a-zA-Z0-9_.]*\s*\(/.test(t)) return true;   // call: name(...) / sk.line(...)
  return false;
}

/**
 * Strip ```fences``` and surrounding prose, keep just the DSL code.
 *
 * IMPORTANT: leading-prose removal is LINE-BASED — it drops whole non-DSL lines
 * from the top and never slices mid-line. A character-offset slice (the previous
 * approach) corrupted output by deleting leading `Param.number()` declarations
 * and the `name = ` prefix of the first geometry line, producing bogus
 * "undefined variable" errors.
 */
export function extractCode(raw: string): string {
  // Prefer a fenced code block when present — its contents are verbatim code.
  const fence = raw.match(/```(?:js|javascript|ts|tsx)?\s*([\s\S]*?)```/i);
  let code = (fence ? fence[1]! : raw).trim();

  // No fence: the model may have prefixed prose ("Here is the code:"). Drop only
  // the leading lines that don't look like DSL; keep everything from the first
  // real DSL line onward (assignments, Param.number declarations, calls, etc.).
  if (!fence) {
    const lines = code.split("\n");
    let start = 0;
    while (start < lines.length && !looksLikeDslLine(lines[start]!)) start++;
    if (start < lines.length) code = lines.slice(start).join("\n");
  }

  return code.trim();
}
