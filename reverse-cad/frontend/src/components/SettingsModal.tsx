import { useState, useEffect } from "react";
import { X, Eye, EyeOff, CircleCheck, CircleX } from "lucide-react";
import {
  loadSettings,
  saveSettings,
  type Settings,
  type ProviderName,
  PROVIDER_META,
} from "../lib/settings";

interface TestResult {
  ok: boolean;
  models?: string[];
  error?: string;
}

interface Props {
  onClose: () => void;
  onSave: (s: Settings) => void;
}

export function SettingsModal({ onClose, onSave }: Props) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [tab, setTab] = useState<ProviderName>(settings.active);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  // Reset test result when switching tabs
  useEffect(() => {
    setTestResult(null);
    setShowKey(false);
  }, [tab]);

  const cur = settings[tab];
  const meta = PROVIDER_META[tab];

  function setKey(v: string) {
    setTestResult(null);
    setSettings((s) => ({ ...s, [tab]: { ...s[tab], apiKey: v } }));
  }

  function setModel(v: string) {
    setSettings((s) => ({ ...s, [tab]: { ...s[tab], model: v } }));
  }

  // Direct browser fetch — no backend needed
  async function testDirect(provider: ProviderName, apiKey: string): Promise<TestResult> {
    // Cloudflare: key format is "accountId:apiToken"
    if (provider === "cloudflare") {
      const colon = apiKey.indexOf(":");
      if (colon === -1) return { ok: false, error: "Format must be accountId:apiToken" };
      const token = apiKey.slice(colon + 1);
      const r = await fetch("https://api.cloudflare.com/client/v4/user/tokens/verify", {
        headers: { authorization: `Bearer ${token}` },
      });
      if (!r.ok) {
        const d = await r.text().catch(() => "");
        return { ok: false, error: `${r.status}: ${d.slice(0, 200)}` };
      }
      return {
        ok: true,
        models: [
          "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
          "@cf/meta/llama-3.1-70b-instruct",
          "@cf/meta/llama-3.1-8b-instruct",
          "@cf/google/gemma-7b-it",
          "@cf/mistral/mistral-7b-instruct-v0.1",
          "@cf/qwen/qwen1.5-14b-chat-awq",
        ],
      };
    }

    const ENDPOINTS: Partial<Record<ProviderName, { url: string; headers: Record<string, string> }>> = {
      groq:      { url: "https://api.groq.com/openai/v1/models",               headers: { authorization: `Bearer ${apiKey}` } },
      kimi:      { url: "https://api.moonshot.cn/v1/models",                   headers: { authorization: `Bearer ${apiKey}` } },
      openai:    { url: "https://api.openai.com/v1/models",                    headers: { authorization: `Bearer ${apiKey}` } },
      anthropic: { url: "https://api.anthropic.com/v1/models",                 headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" } },
      zhipu:     { url: "https://open.bigmodel.cn/api/paas/v4/models",         headers: { authorization: `Bearer ${apiKey}` } },
    };
    const ep = ENDPOINTS[provider];
    if (!ep) return { ok: false, error: `No test endpoint for ${provider}` };
    const r = await fetch(ep.url, { headers: ep.headers });
    if (!r.ok) {
      const detail = await r.text().catch(() => "");
      return { ok: false, error: `${r.status}: ${detail.slice(0, 200)}` };
    }
    const data = (await r.json()) as { data?: Array<{ id: string }> };
    let models = (data.data ?? []).map((m) => m.id);
    if (provider === "openai") {
      const CHAT = ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "gpt-4", "gpt-3.5-turbo", "gpt-4.1"];
      const f = models.filter((id) => CHAT.some((cm) => id.startsWith(cm)));
      models = f.length ? f : models.slice(0, 10);
    }
    if (provider === "groq") {
      models = models.filter((id) => !id.includes("whisper") && !id.includes("tts") && !id.includes("guard"));
    }
    if (provider === "zhipu") {
      const glm = models.filter((id) => id.startsWith("glm-"));
      models = glm.length ? glm : models;
    }
    return { ok: true, models };
  }

  function applyTestResult(data: TestResult) {
    setTestResult(data);
    if (data.ok && data.models?.length) {
      const defaultModel = meta.defaultModel;
      if (!data.models.includes(defaultModel) && cur.model === defaultModel) {
        setSettings((s) => ({ ...s, [tab]: { ...s[tab], model: data.models![0]! } }));
      }
    }
  }

  async function testConnection() {
    if (!cur.apiKey.trim()) return;
    setTesting(true);
    setTestResult(null);
    const key = cur.apiKey.trim();
    try {
      // Try backend proxy first (works when backend server is running)
      const res = await fetch("/api/test-provider", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider: tab, apiKey: key }),
      });
      const text = await res.text();
      let data: TestResult;
      try { data = JSON.parse(text) as TestResult; }
      catch { data = { ok: false, error: text ? `Unexpected response: ${text.slice(0, 120)}` : "Empty response from server" }; }
      applyTestResult(data);
    } catch {
      // Backend not reachable — call provider API directly from browser
      try {
        const data = await testDirect(tab, key);
        applyTestResult(data);
      } catch (e2) {
        const msg = (e2 as Error).message ?? "Failed to fetch";
        // CORS block or direct network error
        const hint = msg === "Failed to fetch"
          ? "Cannot reach provider. Start the backend server (npm run dev in /backend) to test via proxy."
          : msg;
        setTestResult({ ok: false, error: hint });
      }
    } finally {
      setTesting(false);
    }
  }

  function handleSave() {
    const updated: Settings = { ...settings, active: tab };
    saveSettings(updated);
    onSave(updated);
    onClose();
  }

  const TABS: ProviderName[] = ["groq", "kimi", "openai", "anthropic", "zhipu", "cloudflare"];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="modal-header">
          <span className="modal-title">API Settings</span>
          <button className="modal-close" onClick={onClose}><X size={15} /></button>
        </div>

        {/* Provider tabs */}
        <div className="modal-tabs">
          {TABS.map((t) => (
            <button
              key={t}
              className={`modal-tab ${tab === t ? "active" : ""}`}
              onClick={() => setTab(t)}
            >
              {PROVIDER_META[t].label}
              {settings[t].apiKey && <span className="tab-dot" />}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="modal-body">
          {/* API Key row */}
          <label className="field-label">API Key</label>
          <div className="key-row">
            <input
              className="field-input"
              type={showKey ? "text" : "password"}
              value={cur.apiKey}
              onChange={(e) => setKey(e.target.value)}
              placeholder={tab === "cloudflare" ? "accountId:apiToken" : `Enter ${meta.label} API key…`}
              spellCheck={false}
            />
            <button className="icon-btn" title={showKey ? "Hide key" : "Show key"} onClick={() => setShowKey((v) => !v)}>
              {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
          {tab === "cloudflare" && (
            <p className="modal-note" style={{ marginTop: 0 }}>
              Format: <code>accountId:apiToken</code> — Account ID is found at dash.cloudflare.com → right sidebar. API token from Profile → API Tokens.
            </p>
          )}

          {/* Base URL row */}
          <label className="field-label">Base URL</label>
          <input
            className="field-input field-readonly"
            readOnly
            value={tab === "anthropic" ? "Managed endpoint" : meta.baseUrl}
          />

          {/* Model — always a dropdown; test connection refreshes the list */}
          <label className="field-label">Model</label>
          {(() => {
            // Brand-free display name for premium model ids (real id stays the
            // option value, so API calls are unchanged).
            const displayModel = (id: string): string => {
              if (!id.startsWith("claude")) return id;
              const tier = id.includes("opus") ? "Max" : id.includes("haiku") ? "Lite" : "Pro";
              const ver = id.match(/(\d+)[-.](\d+)/);
              return `Premium ${tier}${ver ? ` ${ver[1]}.${ver[2]}` : ""}`;
            };
            const liveModels = testResult?.ok ? (testResult.models ?? []) : [];
            const allModels = [...new Set([...liveModels, ...meta.knownModels])];
            const isCustom = cur.model && !allModels.includes(cur.model);
            return (
              <>
                <select
                  className="field-input"
                  value={isCustom ? "__custom__" : cur.model}
                  onChange={(e) => {
                    if (e.target.value !== "__custom__") setModel(e.target.value);
                  }}
                >
                  {allModels.map((m) => (
                    <option key={m} value={m}>{displayModel(m)}</option>
                  ))}
                  {isCustom && <option value="__custom__">{displayModel(cur.model)}</option>}
                </select>
                {tab !== "anthropic" && (
                  <input
                    className="field-input"
                    style={{ marginTop: 4, fontFamily: "monospace", fontSize: 11 }}
                    value={cur.model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="or type a custom model ID…"
                  />
                )}
              </>
            );
          })()}

          {/* Test connection */}
          <div className="test-row">
            <button
              className="btn test-btn"
              disabled={!cur.apiKey.trim() || testing}
              onClick={() => void testConnection()}
            >
              {testing ? "Testing…" : "Test connection"}
            </button>
            {testResult && (
              <span className={`test-status ${testResult.ok ? "ok" : "fail"}`}>
                {testResult.ok ? (
                  <><CircleCheck size={13} /> Connected — {testResult.models?.length ?? 0} models available</>
                ) : (
                  <><CircleX size={13} /> {testResult.error ?? "Failed"}</>
                )}
              </span>
            )}
          </div>

          {/* Active provider note */}
          <p className="modal-note">
            Saving will set <strong>{meta.label}</strong> as the active provider for this session.
            Keys are stored in browser localStorage only.
          </p>
        </div>

        {/* Footer */}
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={handleSave}>Save</button>
        </div>
      </div>
    </div>
  );
}
