import { sanitizeAiError } from "./ai-error";

/**
 * OpenAI Images API — generates a reference photo from a text description so
 * a user can go text → AI image → the same photo-to-3D pipeline as an upload.
 *
 * Endpoint : https://api.openai.com/v1/images/generations
 * Auth     : Authorization: Bearer <apiKey>
 */

const OPENAI_IMAGES_ENDPOINT = "https://api.openai.com/v1/images/generations";

export async function generateReferenceImage(
  prompt: string,
  apiKey: string,
  model = "gpt-image-1",
): Promise<{ base64: string; mimeType: string }> {
  const res = await fetch(OPENAI_IMAGES_ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      prompt: `A clean, well-lit, realistic studio photo of: ${prompt}. Plain neutral background, single object, no text or watermarks.`,
      size: "1024x1024",
      n: 1,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw sanitizeAiError(res.status, detail);
  }

  const data = (await res.json()) as { data?: Array<{ b64_json?: string }> };
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) throw new Error("Image generation returned no data.");

  return { base64: b64, mimeType: "image/png" };
}
