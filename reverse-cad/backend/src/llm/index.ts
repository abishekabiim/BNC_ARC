import type { LlmProvider } from "./provider";
import { GroqProvider } from "./groq";
import { KimiProvider } from "./kimi";
import { OpenAIProvider } from "./openai";
import { AnthropicProvider } from "./anthropic";
import { MockProvider } from "./mock";

/**
 * Provider factory.
 *
 * Resolution order:
 *   LLM_PROVIDER=mock   → MockProvider       (offline dev/test)
 *   GROQ_API_KEY        → GroqProvider        (primary  — free tier)
 *   KIMI_API_KEY        → KimiProvider        (secondary)
 *   OPENAI_API_KEY      → OpenAIProvider      (tertiary)
 *   ANTHROPIC_API_KEY   → AnthropicProvider   (quaternary)
 *   none                → startup error
 */
export function createProvider(): LlmProvider {
  if (process.env.LLM_PROVIDER === "mock") {
    console.warn("[CAD] ⚠  Mock provider active — set an API key for real generation.");
    return new MockProvider();
  }

  const groqKey = process.env.GROQ_API_KEY;
  if (groqKey) {
    const model = process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile";
    console.log(`[CAD] Provider: groq (${model})`);
    return new GroqProvider(groqKey);
  }

  const kimiKey = process.env.KIMI_API_KEY;
  if (kimiKey) {
    const model = process.env.KIMI_MODEL ?? "moonshot-v1-auto";
    console.log(`[CAD] Provider: kimi (${model})`);
    return new KimiProvider(kimiKey);
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
    console.log(`[CAD] Provider: openai (${model})`);
    return new OpenAIProvider(openaiKey);
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (anthropicKey) {
    const model = process.env.LLM_MODEL ?? "claude-sonnet-4-5";
    console.log(`[CAD] Provider: anthropic (${model})`);
    return new AnthropicProvider(anthropicKey);
  }

  throw new Error(
    [
      "",
      "══════════════════════════════════════════════════════",
      "  No LLM API key found. Set one of:",
      "",
      "    GROQ_API_KEY=gsk_...              ← primary (free)",
      "    KIMI_API_KEY=<moonshot key>        ← secondary",
      "    OPENAI_API_KEY=sk-proj-...         ← tertiary",
      "    ANTHROPIC_API_KEY=sk-ant-...       ← quaternary",
      "",
      "  Offline testing:",
      "    LLM_PROVIDER=mock npm run dev",
      "══════════════════════════════════════════════════════",
      "",
    ].join("\n"),
  );
}

/** Create a one-off provider from request-supplied config (settings modal). */
export function createProviderFromConfig(cfg: {
  provider: string;
  apiKey: string;
  model?: string;
}): LlmProvider {
  switch (cfg.provider) {
    case "groq":      return new GroqProvider(cfg.apiKey, cfg.model);
    case "kimi":      return new KimiProvider(cfg.apiKey, cfg.model);
    case "openai":    return new OpenAIProvider(cfg.apiKey, cfg.model);
    case "anthropic": return new AnthropicProvider(cfg.apiKey, cfg.model);
    default: throw new Error(`Unknown provider: ${cfg.provider}`);
  }
}

export type { LlmProvider, GenerateResult } from "./provider";
