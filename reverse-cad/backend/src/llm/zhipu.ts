import { CQ_SPEC } from "../cadquery-spec";
import { DSL_SPEC } from "../dsl-spec";
import { validateDsl } from "../dsl-validator";
import { extractCode, extractPythonCode, type GenerateResult, type LlmProvider } from "./provider";
import { sanitizeAiError } from "./ai-error";

/**
 * ZhipuAI (z.ai) provider — OpenAI-compatible API.
 *
 * Endpoint : https://open.bigmodel.cn/api/paas/v4/chat/completions
 * Auth     : Authorization: Bearer <ZHIPU_API_KEY>
 * Models   : glm-4-plus | glm-4 | glm-4-flash (free) | glm-4v-plus
 *
 * API keys: https://bigmodel.cn/usercenter/apikeys
 */

const MAX_ATTEMPTS = 3;
const ZHIPU_ENDPOINT = "https://open.bigmodel.cn/api/paas/v4/chat/completions";

interface OAIMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export class ZhipuProvider implements LlmProvider {
  readonly name = "zhipu" as const;
  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model = process.env.ZHIPU_MODEL ?? "glm-4-plus") {
    this.apiKey = apiKey;
    this.model = model;
  }

  async generate(prompt: string, _onProgress?: (msg: string) => void, _images?: import("./provider").UploadedImage[], _referenceImages?: import("./provider").ReferenceImage[], _skipGenerators?: boolean, cadContext?: string, _isRepairCall?: boolean, language: "dsl" | "python" = "dsl"): Promise<GenerateResult> {
    const userContent = cadContext
      ? `Create a 3D model: ${prompt}\n\n--- CAD Reference Geometry (STEP/STL) ---\n${cadContext}\n\nUse these real-world dimensions to create accurate geometry.`
      : `Create a 3D model: ${prompt}`;
    const messages: OAIMessage[] = [
      { role: "user", content: userContent },
    ];

    const isPy = language === "python";
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const raw = await this.callApi(messages, isPy ? CQ_SPEC : DSL_SPEC);
      const code = isPy ? extractPythonCode(raw) : extractCode(raw);
      // Validated here, as in the Anthropic provider: returning code that
      // cannot compile just moves the failure to the OCCT step, where the
      // model no longer has the conversation to fix it from.
      // A python edit is not DSL, so the DSL validator must not judge it —
      // its compile check is the CadQuery executor, back in the route.
      const validation = isPy
        ? { ok: !!code, error: "" }
        : code ? validateDsl(code) : { ok: false, error: "" };
      if (code && validation.ok) {
        return { code, model: this.model, provider: "zhipu", attempts: attempt, codeLanguage: language };
      }
      if (attempt < MAX_ATTEMPTS) {
        messages.push({ role: "assistant", content: raw });
        messages.push({
          role: "user",
          content: isPy
            ? "Your response did not contain valid CadQuery Python code. " +
              "Return ONLY Python code that assigns a CadQuery solid to `result`. No prose."
            : code
            ? `That DSL did not validate:\n${validation.error}\n\n` +
              "Fix exactly that and return the COMPLETE corrected DSL. No prose."
            : "Your response did not contain any DSL. " +
              "Return ONLY CAD DSL, ending in a shape expression or assignment. No prose.",
        });
      }
    }

    throw new Error(`${isPy ? "CadQuery" : "DSL"} generation failed after ${MAX_ATTEMPTS} attempts for prompt "${prompt}".`);
  }

  private async callApi(messages: OAIMessage[], spec: string = DSL_SPEC): Promise<string> {
    const res = await fetch(ZHIPU_ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 3000,
        temperature: 0.3,
        messages: [{ role: "system", content: spec }, ...messages],
      }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw sanitizeAiError(res.status, detail);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    return (data.choices?.[0]?.message?.content ?? "").trim();
  }
}
