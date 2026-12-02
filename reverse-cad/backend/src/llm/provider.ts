export interface GenerateResult {
  code: string;
  model: string;
  provider: "groq" | "kimi" | "openai" | "anthropic" | "zhipu" | "cloudflare" | "mock" | "generator" | "local" | "ollama";
  /** Number of LLM calls made (> 1 means validation-driven retries occurred). */
  attempts: number;
  /**
   * Set when generation could NOT fully satisfy validation but a best-effort
   * draft is still returned so the user can fix it manually in the editor.
   * Undefined on clean success.
   */
  warning?: string;
  /**
   * Base64-encoded STEP file produced by executing the CadQuery code.
   * Present only when CadQuery execution succeeds. When set, the frontend
   * renders the model via STEP import rather than the DSL evaluator.
   */
  stepData?: string;
  /**
   * Named parts from PARTS dict — each value is a base64-encoded STEP file.
   * Present when the Python code defines a top-level PARTS dict with 2+ entries.
   */
  parts?: Record<string, string>;
  /** "python" when code is CadQuery; "dsl" (default) for the legacy DSL. */
  codeLanguage?: "dsl" | "python";
  /**
   * What actually informed this generation, e.g. "local reference: car · web
   * research: citroen.com, wikipedia.org" — surfaced to the user so grounding
   * isn't an invisible black box. Undefined when nothing matched/was cited.
   */
  sourceNote?: string;
}

export interface ReferenceImage {
  base64: string;
  mimeType: string;
}

/** A user-uploaded image, or an image rasterized from a page of a user-uploaded PDF. */
export interface UploadedImage {
  base64: string;
  mimeType: string;
  /** Optional display/debug label, e.g. "invoice.pdf p.2". Not required for generation. */
  label?: string;
}

export interface LlmProvider {
  readonly name: "groq" | "kimi" | "openai" | "anthropic" | "zhipu" | "cloudflare" | "mock" | "local" | "ollama";
  generate(
    prompt: string,
    onProgress?: (msg: string) => void,
    images?: UploadedImage[],
    referenceImages?: ReferenceImage[],
    /** When true, bypass deterministic fast-path generators (used by /api/modify). */
    skipGenerators?: boolean,
    /** Formatted STEP/STL metadata from matched reference files (text context for generation). */
    cadContext?: string,
    /**
     * When true, this is an internal auto-repair call fixing a CadQuery error
     * (see repairCadQuery in index.ts) — skip the quality self-critique pass,
     * which reviews fidelity to the ORIGINAL request/reference and doesn't
     * apply to "does this specific error fix compile". Distinct from
     * skipGenerators, which is about bypassing canned shapes, not review.
     */
    isRepairCall?: boolean,
    /**
     * Which language to generate. "dsl" is the default and what every new
     * model is built in — the OCCT kernel compiles it and no Python is needed.
     *
     * "python" exists only for an in-place edit of a model that was ALREADY
     * generated as CadQuery, before the switch to the DSL. Such an edit must
     * come back in the same language it went out in: the request embeds the
     * existing Python source and asks for it modified, and the result is
     * compiled by the CadQuery executor. Generating DSL for that call would
     * both contradict the instruction and fail the compile step.
     */
    language?: "dsl" | "python",
  ): Promise<GenerateResult>;
}

/** True if a line looks like Python/CadQuery code. */
function looksLikePythonLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (t.startsWith("#")) return true;
  if (/^(import|from)\s/.test(t)) return true;
  if (/^[A-Z_][A-Z0-9_]*\s*=/.test(t)) return true;
  if (/^[a-zA-Z_][a-zA-Z0-9_]*\s*=/.test(t)) return true;
  if (/^cq\./.test(t)) return true;
  if (/^result\s*=/.test(t)) return true;
  if (/^for\s/.test(t)) return true;
  return false;
}

/**
 * Strip markdown fences and surrounding prose, return just the Python code.
 */
export function extractPythonCode(raw: string): string {
  const fence = raw.match(/```(?:python|py)?\s*([\s\S]*?)```/i);
  let code = (fence ? fence[1]! : raw).trim();

  if (!fence) {
    const lines = code.split("\n");
    let start = 0;
    while (start < lines.length && !looksLikePythonLine(lines[start]!)) start++;
    if (start < lines.length) code = lines.slice(start).join("\n");
  }

  // Strip any import lines — executor adds them automatically.
  code = code
    .split("\n")
    .filter((l) => !/^\s*(import cadquery|from cadquery|import math)\b/.test(l))
    .join("\n")
    .trim();

  return code;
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
