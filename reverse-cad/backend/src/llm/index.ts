import type { LlmProvider } from "./provider";
import { GroqProvider } from "./groq";
import { KimiProvider } from "./kimi";
import { OpenAIProvider } from "./openai";
import { AnthropicProvider } from "./anthropic";
import { ZhipuProvider } from "./zhipu";
import { CloudflareProvider } from "./cloudflare";
import { MockProvider } from "./mock";
import { LocalProvider } from "./local";

/**
 * Provider factory.
 *
 * Resolution order:
 *   LLM_PROVIDER=local      → LocalProvider      (KEYLESS — procedural generators)
 *   LLM_PROVIDER=mock       → MockProvider       (offline dev/test, templates)
 *   LLM_PROVIDER=<cloud>    → that provider, if its API key is set (explicit
 *                             override — takes priority over the auto-detected
 *                             order below; e.g. LLM_PROVIDER=anthropic forces
 *                             Anthropic even with GROQ_API_KEY also present)
 *   GROQ_API_KEY        → GroqProvider        (primary  — free tier)
 *   KIMI_API_KEY        → KimiProvider        (secondary)
 *   OPENAI_API_KEY      → OpenAIProvider      (tertiary)
 *   ANTHROPIC_API_KEY   → AnthropicProvider   (quaternary)
 *   none                → LocalProvider       (KEYLESS fallback — no crash)
 */
export function createProvider(): LlmProvider {
  if (process.env.LLM_PROVIDER === "local") {
    console.log("[CAD] Provider: local (keyless — procedural generators + templates)");
    return new LocalProvider();
  }

  if (process.env.LLM_PROVIDER === "mock") {
    console.warn("[CAD] ⚠  Mock provider active — set an API key for real generation.");
    return new MockProvider();
  }

  const explicit = process.env.LLM_PROVIDER;
  if (explicit && explicit !== "local" && explicit !== "mock") {
    try {
      const apiKey = {
        groq: process.env.GROQ_API_KEY,
        kimi: process.env.KIMI_API_KEY,
        openai: process.env.OPENAI_API_KEY,
        anthropic: process.env.ANTHROPIC_API_KEY,
        zhipu: process.env.ZHIPU_API_KEY,
        cloudflare: process.env.CLOUDFLARE_API_KEY,
      }[explicit];
      if (apiKey) {
        console.log(`[CAD] Provider: ${explicit} (explicit LLM_PROVIDER override)`);
        return createProviderFromConfig({ provider: explicit, apiKey });
      }
      console.warn(`[CAD] ⚠  LLM_PROVIDER=${explicit} set but its API key is missing — falling back to auto-detection.`);
    } catch {
      console.warn(`[CAD] ⚠  LLM_PROVIDER=${explicit} is not a recognized provider — falling back to auto-detection.`);
    }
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

  const zhipuKey = process.env.ZHIPU_API_KEY;
  if (zhipuKey) {
    const model = process.env.ZHIPU_MODEL ?? "glm-4-plus";
    console.log(`[CAD] Provider: zhipu (${model})`);
    return new ZhipuProvider(zhipuKey);
  }

  const cfKey = process.env.CLOUDFLARE_API_KEY; // format: accountId:apiToken
  if (cfKey) {
    const model = process.env.CLOUDFLARE_MODEL ?? "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
    console.log(`[CAD] Provider: cloudflare (${model})`);
    return new CloudflareProvider(cfKey);
  }

  // No API key found → run the KEYLESS local engine instead of crashing.
  // Procedural generators (mug, drone, car, chair, table, bottle, laptop,
  // phone, wrench, BNC Challenger) work with no key; arbitrary prompts fall
  // back to templates with a note to connect a key for full AI generation.
  console.warn(
    [
      "",
      "══════════════════════════════════════════════════════",
      "  No LLM API key found → running the KEYLESS local engine.",
      "  Procedural generators work with no key. For full AI",
      "  generation of any prompt, set a key (Groq is free):",
      "    GROQ_API_KEY=gsk_...   /   ANTHROPIC_API_KEY=sk-ant-...",
      "══════════════════════════════════════════════════════",
      "",
    ].join("\n"),
  );
  return new LocalProvider();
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
    case "zhipu":      return new ZhipuProvider(cfg.apiKey, cfg.model);
    case "cloudflare": return new CloudflareProvider(cfg.apiKey, cfg.model);
    default: throw new Error(`Unknown provider: ${cfg.provider}`);
  }
}

/**
 * Provider to route image-bearing requests to when the active/selected provider
 * doesn't support vision. Only AnthropicProvider implements real image analysis
 * (see anthropic.ts visionAnalysis) — every other provider here silently ignores
 * uploaded images, which produces ungrounded/hallucinated geometry.
 */
export function createVisionFallbackProvider(): LlmProvider | null {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  return anthropicKey
    ? new AnthropicProvider(anthropicKey, process.env.LLM_MODEL ?? "claude-sonnet-4-5")
    : null;
}

export type { LlmProvider, GenerateResult } from "./provider";
