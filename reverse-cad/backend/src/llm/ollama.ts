import type { GenerateResult, LlmProvider, ReferenceImage, UploadedImage } from "./provider";
import { extractCode } from "./provider";
import { validateDsl } from "../dsl-validator";

/**
 * Condensed system prompt for LOCAL models.
 *
 * The full DSL_SPEC is ~7k tokens — far too heavy for a small CPU-bound local
 * model (prompt processing alone can take minutes). This trimmed spec keeps
 * only the essential API + rules + one example, so a local model responds in a
 * reasonable time and leaves context room for the output.
 */
const LOCAL_SYS = `You generate BNC Arc CAD DSL code. Output ONLY code — no markdown, no prose, no comments.

UNITS: millimetres, Z up, ground z=0. box & cylinder sit base-on-z=0, centred in X/Y. sphere centred at origin.

PRIMITIVES:
box(width, depth, height)
cylinder(height, radius)
cylinder(height, rBottom, rTop)
sphere(radius)

OPERATIONS:
union(a, b)            subtract(a, b)
fillet(shape, radius)  chamfer(shape, distance)
translate(shape, x, y, z)
rotateX(shape, deg)  rotateY(shape, deg)  rotateZ(shape, deg)
color(shape, "#rrggbb")
Param.number("Label", default, min, max)

RULES (strict):
- Bare assignments only:  name = expression
- NO const/let/var/return, NO loops, NO functions, NO comments
- Every name must be assigned on an earlier line before it is used
- Build each distinct part, then re-assign it wrapped in color() on its own line:
    seat = box(400, 400, 40)
    seat = color(seat, "#3a3f47")
- A subtraction tool must overshoot the part it cuts by a few mm
- The LAST line MUST be a shape EXPRESSION such as union(a, b) — NEVER a bare variable name
- Use realistic millimetre sizes

EXAMPLE — a simple table:
W = Param.number("Width", 1200, 600, 2000)
top = box(W, 700, 40)
top = translate(top, 0, 0, 720)
top = color(top, "#6b5544")
leg = cylinder(720, 30)
legA = translate(leg, W/2 - 60, 280, 0)
legA = color(legA, "#3a3f47")
legB = translate(leg, -(W/2 - 60), 280, 0)
legB = color(legB, "#3a3f47")
legC = translate(leg, W/2 - 60, -280, 0)
legC = color(legC, "#3a3f47")
legD = translate(leg, -(W/2 - 60), -280, 0)
legD = color(legD, "#3a3f47")
t = union(top, legA)
t = union(t, legB)
t = union(t, legC)
union(t, legD)

Now output ONLY the DSL for the requested object.`;

/**
 * Ollama provider — a LOCAL LLM running on the user's own machine
 * (http://localhost:11434). No API key, no per-token charge: it lets the
 * keyless Local engine generate ANY prompt (not just the canned generators),
 * fully offline. Quality depends on the local model — a code model such as
 * `qwen2.5-coder` is far better at DSL than a small general model.
 */

const OLLAMA_URL = process.env.OLLAMA_URL ?? "http://localhost:11434";

/** List installed Ollama model names ([] if the server is unreachable). */
export async function ollamaModels(): Promise<string[]> {
  try {
    const r = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return [];
    const d = (await r.json()) as { models?: Array<{ name: string }> };
    return (d.models ?? []).map((m) => m.name);
  } catch {
    return [];
  }
}

/**
 * Choose which local model to use:
 *   1. $OLLAMA_MODEL if set
 *   2. a code-specialised model if one is installed (best for DSL)
 *   3. otherwise the first installed model
 * Returns null when Ollama isn't running / has no models.
 */
export async function pickOllamaModel(): Promise<string | null> {
  const env = process.env.OLLAMA_MODEL;
  const models = await ollamaModels();
  if (env) return env; // trust explicit choice even if listing failed
  if (models.length === 0) return null;
  const coder = models.find((m) => /coder|code|deepseek|qwen2\.5|starcoder/i.test(m));
  return coder ?? models[0]!;
}

export class OllamaProvider implements LlmProvider {
  readonly name = "ollama" as const;
  constructor(private readonly model: string) {}

  async generate(
    prompt: string,
    onProgress?: (msg: string) => void,
    _images?: UploadedImage[],
    _referenceImages?: ReferenceImage[],
    _skipGenerators?: boolean,
    _cadContext?: string,
  ): Promise<GenerateResult> {
    let lastErr = "";
    let lastCode = "";
    for (let attempt = 1; attempt <= 2; attempt++) {
      const user =
        attempt === 1
          ? prompt
          : `${prompt}\n\nYour previous DSL was invalid: ${lastErr}\nReturn ONLY corrected DSL, no prose.`;
      onProgress?.(attempt === 1 ? `Local LLM (${this.model}) generating…` : "Local LLM fixing errors…");
      const raw = await this.chat(LOCAL_SYS, user);
      const code = extractCode(raw);
      lastCode = code;
      const v = validateDsl(code);
      if (v.ok) {
        return { code, provider: "local", model: `ollama:${this.model}`, attempts: attempt, codeLanguage: "dsl" };
      }
      lastErr = v.error ?? "invalid DSL";
    }
    // Both attempts failed validation — return the best-effort draft so the user
    // can fix it in the editor, with a warning. Still NO API charge.
    return {
      code: lastCode,
      provider: "local",
      model: `ollama:${this.model}`,
      attempts: 2,
      codeLanguage: "dsl",
      warning:
        `Local LLM (${this.model}) produced DSL that didn't fully validate: ${lastErr}. ` +
        `Edit it in the Code panel, or use a stronger local model (e.g. 'ollama pull qwen2.5-coder').`,
    };
  }

  private async chat(system: string, user: string): Promise<string> {
    const r = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        stream: false,
        options: { temperature: 0.2, num_ctx: 8192, num_predict: 1200 },
      }),
      signal: AbortSignal.timeout(300000),
    });
    if (!r.ok) {
      throw new Error(`Ollama ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
    }
    const d = (await r.json()) as { message?: { content?: string } };
    return d.message?.content ?? "";
  }
}
