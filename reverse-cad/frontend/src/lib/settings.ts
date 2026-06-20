export type ProviderName = "groq" | "kimi" | "openai" | "anthropic";

export interface ProviderConfig {
  apiKey: string;
  model: string;
}

export interface Settings {
  active: ProviderName;
  groq:      ProviderConfig;
  kimi:      ProviderConfig;
  openai:    ProviderConfig;
  anthropic: ProviderConfig;
}

const DEFAULTS: Settings = {
  active:    "groq",
  groq:      { apiKey: "", model: "llama3-70b-8192" },
  kimi:      { apiKey: "", model: "moonshot-v1-auto" },
  openai:    { apiKey: "", model: "gpt-4o-mini" },
  anthropic: { apiKey: "", model: "claude-sonnet-4-5" },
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
  { label: string; baseUrl: string; defaultModel: string }
> = {
  groq:      { label: "Groq (Free)",     baseUrl: "https://api.groq.com/openai/v1",   defaultModel: "llama3-70b-8192" },
  kimi:      { label: "KIMI / Moonshot", baseUrl: "https://api.moonshot.cn/v1",       defaultModel: "moonshot-v1-auto" },
  openai:    { label: "OpenAI",          baseUrl: "https://api.openai.com/v1",        defaultModel: "gpt-4o-mini" },
  anthropic: { label: "Anthropic",       baseUrl: "https://api.anthropic.com/v1",     defaultModel: "claude-sonnet-4-5" },
};
