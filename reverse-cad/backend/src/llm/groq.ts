import { CQ_SPEC } from "../cadquery-spec";
import { DSL_SPEC } from "../dsl-spec";
import { validateDsl } from "../dsl-validator";
import { extractCode, extractPythonCode, type GenerateResult, type LlmProvider, type UploadedImage } from "./provider";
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

  async generate(prompt: string, _onProgress?: (msg: string) => void, images?: UploadedImage[], _referenceImages?: import("./provider").ReferenceImage[], _skipGenerators?: boolean, cadContext?: string, _isRepairCall?: boolean, language: "dsl" | "python" = "dsl"): Promise<GenerateResult> {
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

    const isPy = language === "python";
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const raw = await this.callApi(messages, activeModel, isPy ? CQ_SPEC : DSL_SPEC);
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
        return { code, model: activeModel, provider: "groq", attempts: attempt, codeLanguage: language };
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

  private async callApi(messages: OAIMessage[], model: string, spec: string = DSL_SPEC): Promise<string> {
    const res = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model,
        // Groq's free tier checks (prompt tokens + max_tokens) against a
        // 12,000 TPM cap BEFORE generating. That was workable with the
        // CadQuery spec (24 KB, ~6,100 tokens): 6,100 + 2,048 left room for
        // cadContext. It is NOT workable with the DSL spec, which is 47 KB,
        // ~11,800 tokens — 11,800 + 2,048 is already ~13,900, over the cap
        // before a single word of the prompt, so a free-tier key now gets a
        // 413 "rate_limit_exceeded" on every call. Lowering max_tokens cannot
        // rescue it: the system prompt alone nearly fills the window.
        //
        // Left as-is deliberately rather than quietly reverting this provider
        // to CadQuery — the app generates DSL now, and a Groq key that cannot
        // carry the spec needs a paid tier (higher TPM), not a second
        // language in the codebase. Anthropic is the configured provider for
        // deployments; this one is a free-tier convenience.
        max_tokens: 2048,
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
