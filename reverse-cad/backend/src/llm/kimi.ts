import { DSL_SPEC } from "../dsl-spec";
import { validateDsl } from "../dsl-validator";
import { extractCode, type GenerateResult, type LlmProvider } from "./provider";
import { sanitizeAiError } from "./ai-error";
import { clarifyOpenAICompatible, type ClarifyResult } from "./clarify";

/**
 * Kimi (Moonshot AI) provider — OpenAI-compatible API.
 *
 * Endpoint : https://api.moonshot.cn/v1/chat/completions
 * Auth     : Authorization: Bearer <KIMI_API_KEY>
 * Models   : moonshot-v1-8k | moonshot-v1-32k | moonshot-v1-128k
 *
 * Uses the same DSL_SPEC system prompt and multi-turn retry logic as the
 * Anthropic provider so both produce identical output contracts.
 */

const MAX_ATTEMPTS = 3;
const KIMI_ENDPOINT = "https://api.moonshot.cn/v1/chat/completions";

interface OAIMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export class KimiProvider implements LlmProvider {
  readonly name = "kimi" as const;
  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model = process.env.KIMI_MODEL ?? "moonshot-v1-auto") {
    this.apiKey = apiKey;
    this.model = model;
  }

  clarify(prompt: string): Promise<ClarifyResult> {
    return clarifyOpenAICompatible(KIMI_ENDPOINT, this.apiKey, this.model, prompt);
  }

  async generate(prompt: string, _onProgress?: (msg: string) => void, _imageBase64?: string, _imageMimeType?: string, _referenceImages?: import("./provider").ReferenceImage[], _skipGenerators?: boolean): Promise<GenerateResult> {
    const messages: OAIMessage[] = [
      { role: "user", content: `Create a 3D model: ${prompt}` },
    ];

    let lastError = "";
    let lastCode = "";

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const raw = await this.callApi(messages);
      lastCode = extractCode(raw);

      const validation = validateDsl(lastCode);

      if (validation.ok) {
        return {
          code: lastCode,
          model: this.model,
          provider: "kimi",
          attempts: attempt,
        };
      }

      lastError = validation.error!;

      if (attempt < MAX_ATTEMPTS) {
        messages.push({ role: "assistant", content: raw });
        messages.push({
          role: "user",
          content:
            `Your code has this error: ${lastError}\n\n` +
            `Fix it. Use ONLY: box, cylinder, sphere, union, subtract, ` +
            `translate, rotateX, rotateY, rotateZ. ` +
            `No loops, no functions, no arrow functions, no other identifiers. ` +
            `Return ONLY the corrected DSL code, nothing else.`,
        });
      }
    }

    throw new Error(
      `DSL generation failed after ${MAX_ATTEMPTS} attempts for prompt "${prompt}". ` +
        `Last validation error: ${lastError}`,
    );
  }

  private async callApi(messages: OAIMessage[]): Promise<string> {
    const res = await fetch(KIMI_ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 2048,
        temperature: 0.3,
        // System prompt injected as the first message (OpenAI convention).
        messages: [{ role: "system", content: DSL_SPEC }, ...messages],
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
