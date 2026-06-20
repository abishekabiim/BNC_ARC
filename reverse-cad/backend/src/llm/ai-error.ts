/**
 * Converts raw API HTTP errors into BNC-branded user-facing messages.
 * No provider names (Anthropic, Groq, OpenAI, Kimi) ever reach the UI.
 */
export function sanitizeAiError(status: number, rawDetail: string): Error {
  // Extract human-readable message from JSON payload if possible
  let detail = rawDetail;
  try {
    const parsed = JSON.parse(rawDetail) as {
      error?: { message?: string; type?: string };
      message?: string;
    };
    detail = parsed.error?.message ?? parsed.message ?? rawDetail;
  } catch { /* keep raw */ }

  const low = detail.toLowerCase();

  if (status === 400) {
    if (low.includes("credit") || low.includes("balance") || low.includes("billing")) {
      return new Error(
        "BNC AI credits insufficient. Please top up your account to continue generating.",
      );
    }
    if (low.includes("thinking") || low.includes("extended_thinking")) {
      return new Error("BNC AI: extended thinking not supported by this model tier.");
    }
    if (low.includes("invalid_api_key") || low.includes("invalid api key")) {
      return new Error("BNC AI API key invalid. Update it in Settings.");
    }
    return new Error("BNC AI request error. Check your settings and try again.");
  }

  if (status === 401) {
    return new Error("BNC AI API key invalid or expired. Update it in Settings.");
  }

  if (status === 402) {
    return new Error("BNC AI credits insufficient. Please top up your account.");
  }

  if (status === 403) {
    return new Error("BNC AI access denied. Check your API key permissions.");
  }

  if (status === 429) {
    if (low.includes("token")) {
      return new Error("BNC AI token limit reached. Please wait a moment before trying again.");
    }
    return new Error("BNC AI rate limit reached. Please wait a moment before trying again.");
  }

  if (status === 529 || (status >= 500 && status < 600)) {
    return new Error("BNC AI service temporarily unavailable. Please try again shortly.");
  }

  return new Error(`BNC AI error (${status}). Please try again.`);
}
