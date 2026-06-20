/**
 * Smart clarification pre-step.
 *
 * Before generating, ask the model whether the user's request is specific
 * enough to build accurately, or whether a couple of short clarifying questions
 * would materially improve the result. Returns structured questions (with
 * suggested quick-pick options) the chat UI renders as chips.
 *
 * Fail-open: any error / unparseable response → { needsClarification: false }
 * so generation is never blocked by this optional step.
 */

export interface ClarifyQuestion {
  question: string;
  options?: string[];
}

export interface ClarifyResult {
  needsClarification: boolean;
  message?: string;
  questions?: ClarifyQuestion[];
}

const SYSTEM =
  "You are the intake assistant for a text-to-CAD app that turns a short description into a 3D model.\n" +
  "Decide whether the user's request is specific enough to model well, or whether a couple of quick " +
  "clarifying questions would materially improve the result.\n\n" +
  "Ask for clarification ONLY when the request is genuinely vague or under-specified — e.g. a bare " +
  "category like \"a chair\", \"laptop\", \"bottle\" with no style, size, or use. If the request already " +
  "names a specific product, gives dimensions, or has enough descriptive detail, do NOT ask — approve it.\n\n" +
  "Respond with ONLY a JSON object (no prose, no markdown fences):\n" +
  "{\n" +
  "  \"needsClarification\": boolean,\n" +
  "  \"message\": \"one friendly sentence shown before the questions\",\n" +
  "  \"questions\": [ { \"question\": \"short question\", \"options\": [\"opt1\",\"opt2\",\"opt3\"] } ]\n" +
  "}\n\n" +
  "Rules: at most 3 questions; each with 2-4 short noun-phrase options. Focus on the few things that most " +
  "change the geometry (type/style, overall size, material/finish, intended use). " +
  "If needsClarification is false, return an empty questions array.";

function parseClarify(text: string): ClarifyResult {
  try {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return { needsClarification: false };
    const parsed = JSON.parse(match[0]) as {
      needsClarification?: unknown;
      message?: unknown;
      questions?: unknown;
    };
    if (parsed.needsClarification !== true) return { needsClarification: false };

    const rawQs = Array.isArray(parsed.questions) ? parsed.questions : [];
    const questions: ClarifyQuestion[] = rawQs
      .slice(0, 3)
      .map((q) => {
        const obj = (q ?? {}) as { question?: unknown; options?: unknown };
        const question = String(obj.question ?? "").trim();
        const options = Array.isArray(obj.options)
          ? obj.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4)
          : undefined;
        return { question, options: options && options.length ? options : undefined };
      })
      .filter((q) => q.question.length > 0);

    if (questions.length === 0) return { needsClarification: false };

    const message =
      typeof parsed.message === "string" && parsed.message.trim()
        ? parsed.message.trim()
        : "A couple of quick questions to get this right:";

    return { needsClarification: true, message, questions };
  } catch {
    return { needsClarification: false };
  }
}

/** Anthropic Messages API clarify call. */
export async function clarifyAnthropic(apiKey: string, model: string, prompt: string): Promise<ClarifyResult> {
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 600,
        temperature: 0,
        system: SYSTEM,
        messages: [{ role: "user", content: `User request: "${prompt}"` }],
      }),
    });
    if (!res.ok) return { needsClarification: false };
    const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
    const text = (data.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
    return parseClarify(text);
  } catch {
    return { needsClarification: false };
  }
}

/** OpenAI-compatible chat/completions clarify call (groq, openai, kimi). */
export async function clarifyOpenAICompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  prompt: string,
): Promise<ClarifyResult> {
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: 600,
        temperature: 0,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `User request: "${prompt}"` },
        ],
      }),
    });
    if (!res.ok) return { needsClarification: false };
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = (data.choices?.[0]?.message?.content ?? "").trim();
    return parseClarify(text);
  } catch {
    return { needsClarification: false };
  }
}
