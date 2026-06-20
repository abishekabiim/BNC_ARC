import type { GenerateResponse } from "../types";

export type ChatKind = "generate" | "modify";

/**
 * Build a short, conversational assistant reply from the generation result.
 * Deterministic — no extra API call. Uses the result metadata (triangle count,
 * provider) that the frontend already has after rendering.
 */
export function buildReply(
  kind: ChatKind,
  prompt: string,
  res: GenerateResponse,
  tris: number | null,
): string {
  // Best-effort draft that failed validation — surface the caveat.
  if (res.warning) {
    return "⚠ I couldn't fully validate this one — here's the best attempt. Review and tweak it in the Code tab.";
  }

  const meta = [
    tris != null ? `${tris.toLocaleString()} triangles` : "",
    res.provider,
  ].filter(Boolean).join(" · ");
  const suffix = meta ? ` — ${meta}` : "";

  if (kind === "modify") {
    return `✓ Done${suffix}. Anything else you'd like to change?`;
  }

  const name = prompt.trim() ? `Your "${prompt.trim()}"` : "Your model";
  return `✓ ${name} is ready${suffix}. Want to resize it, add a feature, or change the material?`;
}
