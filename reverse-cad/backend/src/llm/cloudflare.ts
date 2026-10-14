import { DSL_SPEC } from "../dsl-spec";
import { validateDsl } from "../dsl-validator";
import { extractCode, type GenerateResult, type LlmProvider } from "./provider";
import { sanitizeAiError } from "./ai-error";

/**
 * Cloudflare Workers AI provider — OpenAI-compatible API.
 *
 * API key format : "accountId:apiToken"
 * Endpoint       : https://api.cloudflare.com/client/v4/accounts/{accountId}/ai/v1/chat/completions
 * Auth           : Authorization: Bearer <apiToken>
 * Models         : @cf/meta/llama-3.3-70b-instruct-fp8-fast | @cf/meta/llama-3.1-8b-instruct | etc.
 *
 * Get account ID : dash.cloudflare.com → right sidebar
 * Get API token  : dash.cloudflare.com/profile/api-tokens
 */

const MAX_ATTEMPTS = 3;

function parseKey(rawKey: string): { accountId: string; token: string } {
  const colon = rawKey.indexOf(":");
  if (colon === -1) throw new Error("Cloudflare API key must be in format accountId:apiToken");
  return { accountId: rawKey.slice(0, colon), token: rawKey.slice(colon + 1) };
}

export class CloudflareProvider implements LlmProvider {
  readonly name = "cloudflare" as const;
  private readonly accountId: string;
  private readonly token: string;
  private readonly model: string;
  private readonly endpoint: string;

  constructor(apiKey: string, model = process.env.CLOUDFLARE_MODEL ?? "@cf/meta/llama-3.3-70b-instruct-fp8-fast") {
    const { accountId, token } = parseKey(apiKey);
    this.accountId = accountId;
    this.token = token;
    this.model = model;
    this.endpoint = `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/ai/v1/chat/completions`;
  }

  async generate(prompt: string, _onProgress?: (msg: string) => void, _images?: import("./provider").UploadedImage[], _referenceImages?: import("./provider").ReferenceImage[], _skipGenerators?: boolean, _cadContext?: string): Promise<GenerateResult> {
    const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      { role: "user", content: `Create a 3D model: ${prompt}` },
    ];

    let lastError = "";
    let lastCode = "";

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const raw = await this.callApi(messages);
      lastCode = extractCode(raw);

      const validation = validateDsl(lastCode);

      if (validation.ok) {
        return { code: lastCode, model: this.model, provider: "cloudflare", attempts: attempt, codeLanguage: "dsl" };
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

  private async callApi(messages: Array<{ role: "system" | "user" | "assistant"; content: string }>): Promise<string> {
    const res = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.token}`,
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 2048,
        temperature: 0.3,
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
