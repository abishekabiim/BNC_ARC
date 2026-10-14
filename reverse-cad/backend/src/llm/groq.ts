import { CQ_SPEC } from "../cadquery-spec";
import { extractPythonCode, type GenerateResult, type LlmProvider, type UploadedImage } from "./provider";
import { sanitizeAiError } from "./ai-error";

/**
 * Groq provider — OpenAI-compatible API with free tier.
 *
 * Endpoint : https://api.groq.com/openai/v1/chat/completions
 * Auth     : Authorization: Bearer <GROQ_API_KEY>
 * Text     : llama-3.3-70b-versatile | llama3-70b-8192 | mixtral-8x7b-32768
 * Vision   : meta-llama/llama-4-scout-17b-16e-instruct (natively multimodal;
 *            override via GROQ_VISION_MODEL if Groq retires this model id)
 *
 * Vision request shape is standard OpenAI-compatible multimodal content:
 *   { role: "user", content: [{type:"text",text}, {type:"image_url",image_url:{url:"data:<mime>;base64,<b64>"}}] }
 * Groq caps a base64 image at 4MB — see MAX_GROQ_IMAGE_BASE64_CHARS below.
 */

const MAX_ATTEMPTS = 3;
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_VISION_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";
// 4MB raw limit, base64-inflated (~4/3) with a safety margin.
const MAX_GROQ_IMAGE_BASE64_CHARS = 5_200_000;

type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

interface OAIMessage {
  role: "system" | "user" | "assistant";
  content: string | ContentPart[];
}

export class GroqProvider implements LlmProvider {
  readonly name = "groq" as const;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly visionModel: string;

  constructor(apiKey: string, model = process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile") {
    this.apiKey = apiKey;
    this.model = model;
    this.visionModel = process.env.GROQ_VISION_MODEL ?? DEFAULT_VISION_MODEL;
  }

  async generate(prompt: string, _onProgress?: (msg: string) => void, images?: UploadedImage[], _referenceImages?: import("./provider").ReferenceImage[], _skipGenerators?: boolean, cadContext?: string): Promise<GenerateResult> {
    const userText = cadContext
      ? `Create a 3D model: ${prompt}\n\n--- CAD Reference Geometry (STEP/STL) ---\n${cadContext}\n\nUse these real-world dimensions to create accurate geometry.`
      : `Create a 3D model: ${prompt}`;

    const usableImages = (images ?? []).filter((img) => img.base64.length <= MAX_GROQ_IMAGE_BASE64_CHARS);
    const skippedForSize = (images?.length ?? 0) - usableImages.length;
    const useVision = usableImages.length > 0;
    const activeModel = useVision ? this.visionModel : this.model;

    const firstUserContent: string | ContentPart[] = useVision
      ? [
          { type: "text", text: `${userText}\n\nAn image is attached — study it closely and replicate its actual shape, proportions, and details, not a generic guess.` },
          ...usableImages.map((img): ContentPart => ({ type: "image_url", image_url: { url: `data:${img.mimeType};base64,${img.base64}` } })),
        ]
      : skippedForSize > 0
        ? `${userText}\n\n(Note: ${skippedForSize} attached image(s) exceeded Groq's 4MB vision limit and were skipped.)`
        : userText;

    const messages: OAIMessage[] = [
      { role: "user", content: firstUserContent },
    ];

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const raw = await this.callApi(messages, activeModel);
      const code = extractPythonCode(raw);
      if (code) {
        return { code, model: activeModel, provider: "groq", attempts: attempt, codeLanguage: "python" };
      }
      if (attempt < MAX_ATTEMPTS) {
        messages.push({ role: "assistant", content: raw });
        messages.push({
          role: "user",
          content:
            "Your response did not contain valid CadQuery Python code. " +
            "Return ONLY Python code that assigns a CadQuery solid to `result`. No prose.",
        });
      }
    }

    throw new Error(`CadQuery generation failed after ${MAX_ATTEMPTS} attempts for prompt "${prompt}".`);
  }

  private async callApi(messages: OAIMessage[], model: string): Promise<string> {
    const res = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model,
        // Groq's free tier checks (prompt tokens + max_tokens) against a
        // 12,000 TPM cap BEFORE generating — CQ_SPEC alone is ~6,000 tokens,
        // so a reserved completion budget of 3000 left almost no room for
        // cadContext (reference geometry + authored notes) before tipping
        // over into a 413 "rate_limit_exceeded" response. 2048 keeps plenty
        // of room for a full CadQuery script while restoring that headroom.
        max_tokens: 2048,
        temperature: 0.3,
        messages: [{ role: "system", content: CQ_SPEC }, ...messages],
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
