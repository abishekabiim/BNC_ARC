export type ProviderName = "groq" | "kimi" | "openai" | "anthropic" | "zhipu" | "cloudflare";

export interface ProviderConfig {
  apiKey: string;
  model: string;
}

export interface Settings {
  active: ProviderName;
  groq:        ProviderConfig;
  kimi:        ProviderConfig;
  openai:      ProviderConfig;
  anthropic:   ProviderConfig;
  zhipu:       ProviderConfig;
  cloudflare:  ProviderConfig;
}

const DEFAULTS: Settings = {
  active:      "groq",
  groq:        { apiKey: "", model: "llama3-70b-8192" },
  kimi:        { apiKey: "", model: "moonshot-v1-auto" },
  openai:      { apiKey: "", model: "gpt-4o-mini" },
  anthropic:   { apiKey: "", model: "claude-sonnet-4-5" },
  zhipu:       { apiKey: "", model: "glm-4-plus" },
  cloudflare:  { apiKey: "", model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" },
};

const STORAGE_KEY = "bnc-arc-settings";

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULTS);
    return { ...structuredClone(DEFAULTS), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}

/** Returns the active provider config, or null if no key is configured. */
export function getActiveConfig(
  s: Settings,
): { provider: ProviderName; apiKey: string; model: string } | null {
  const cfg = s[s.active];
  if (!cfg.apiKey.trim()) return null;
  return { provider: s.active, apiKey: cfg.apiKey.trim(), model: cfg.model };
}

export const PROVIDER_META: Record<
  ProviderName,
  { label: string; baseUrl: string; defaultModel: string; knownModels: string[] }
> = {
  groq: {
    label: "Groq (Free)", baseUrl: "https://api.groq.com/openai/v1", defaultModel: "llama3-70b-8192",
    knownModels: ["llama-3.3-70b-versatile", "llama3-70b-8192", "llama3-8b-8192", "mixtral-8x7b-32768", "gemma2-9b-it", "llama-3.1-8b-instant"],
  },
  kimi: {
    label: "KIMI / Moonshot", baseUrl: "https://api.moonshot.cn/v1", defaultModel: "moonshot-v1-auto",
    knownModels: ["moonshot-v1-auto", "moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k"],
  },
  openai: {
    label: "OpenAI", baseUrl: "https://api.openai.com/v1", defaultModel: "gpt-4o-mini",
    knownModels: ["gpt-4o", "gpt-4o-mini", "gpt-4.1", "gpt-4.1-mini", "gpt-4-turbo", "gpt-4", "gpt-3.5-turbo"],
  },
  anthropic: {
    label: "Premium", baseUrl: "https://api.anthropic.com/v1", defaultModel: "claude-sonnet-4-6",
    knownModels: ["claude-opus-4-6", "claude-opus-4-8", "claude-sonnet-4-6", "claude-haiku-4-5-20251001", "claude-3-5-sonnet-20241022", "claude-3-opus-20240229"],
  },
  zhipu: {
    label: "ZhipuAI / GLM", baseUrl: "https://open.bigmodel.cn/api/paas/v4", defaultModel: "glm-4-plus",
    knownModels: ["glm-4-plus", "glm-4", "glm-4-flash", "glm-4v-plus", "glm-4v", "glm-z1-flash"],
  },
  cloudflare: {
    label: "Cloudflare AI", baseUrl: "https://api.cloudflare.com/client/v4", defaultModel: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    knownModels: [
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "@cf/meta/llama-3.1-70b-instruct",
      "@cf/meta/llama-3.1-8b-instruct",
      "@cf/google/gemma-7b-it",
      "@cf/mistral/mistral-7b-instruct-v0.1",
      "@cf/qwen/qwen1.5-14b-chat-awq",
    ],
  },
};
