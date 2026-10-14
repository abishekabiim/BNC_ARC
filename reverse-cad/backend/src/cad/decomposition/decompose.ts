import Anthropic from "@anthropic-ai/sdk";
import type { DecompositionResult } from "./types";
import { validateManifest } from "./validate";
import { DECOMP_SPEC } from "./spec";
import { inferDesignIntent } from "./design-intent";

export interface DecomposeOptions {
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 22_000;
const DECOMP_MODEL       = "claude-sonnet-4-6";
const DECOMP_MAX_TOKENS  = 2500;

const anthropic = new Anthropic();

export async function decompose(
  prompt: string,
  options?: DecomposeOptions
): Promise<DecompositionResult | null> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    const apiCall = anthropic.messages.create({
      model: DECOMP_MODEL,
      max_tokens: DECOMP_MAX_TOKENS,
      temperature: 0,
      system: DECOMP_SPEC,
      messages: [{ role: "user", content: prompt }],
    });

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("decompose: timeout")), timeoutMs)
    );

    const response = await Promise.race([apiCall, timeout]);

    const block = response.content[0];
    if (!block || block.type !== "text") return null;

    const rawText = block.text.trim();
    if (!rawText) return null;

    const parsed: unknown = JSON.parse(rawText);
    const result = validateManifest(parsed);
    if (result !== null) {
      result.engineeringIntent = inferDesignIntent(
        prompt,
        result.objectType,
        result.components,
      );
    }
    return result;
  } catch {
    return null;
  }
}
