// Load .env before anything else reads process.env.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require("dotenv").config();

import express from "express";
import cors from "cors";
import { createProvider, createProviderFromConfig } from "./llm";
import { matchReferenceImages } from "./reference-library";

const PORT = Number(process.env.PORT) || 4000;

// Fail immediately at startup if the provider cannot be configured.
let provider: ReturnType<typeof createProvider>;
try {
  provider = createProvider();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "12mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", provider: provider.name });
});

/**
 * POST /api/generate
 * Body: { prompt, provider?, apiKey?, model? }
 *
 * If provider+apiKey are supplied (from the settings modal), a temporary
 * provider is created for this request — .env default is not used.
 */
app.post("/api/generate", async (req, res) => {
  const { prompt, provider: reqProvider, apiKey, model, imageBase64, imageMimeType } = req.body as {
    prompt?: string;
    provider?: string;
    apiKey?: string;
    model?: string;
    imageBase64?: string;
    imageMimeType?: string;
  };

  const p = String(prompt ?? "").trim();
  if (!p && !imageBase64) return res.status(400).json({ error: "Missing 'prompt' or image." });

  const activeProvider =
    reqProvider && apiKey
      ? createProviderFromConfig({ provider: reqProvider, apiKey, model })
      : provider;

  // SSE streaming path — used by the frontend for live status updates.
  if (req.headers.accept?.includes("text/event-stream")) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const emit = (data: object) => {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    const refImages = p ? matchReferenceImages(p) : [];

    try {
      const result = await activeProvider.generate(p, (msg) => {
        emit({ type: "status", message: msg });
      }, imageBase64, imageMimeType, refImages.length > 0 ? refImages : undefined);
      emit({ type: "done", ...result });
    } catch (err) {
      console.error("generate error:", err);
      emit({ type: "error", message: (err as Error).message || "Generation failed." });
    } finally {
      res.end();
    }
    return;
  }

  // Non-streaming fallback (backward compat).
  try {
    const refImages = p ? matchReferenceImages(p) : [];
    const result = await activeProvider.generate(p, undefined, imageBase64, imageMimeType, refImages.length > 0 ? refImages : undefined);
    return res.json(result);
  } catch (err) {
    console.error("generate error:", err);
    return res.status(502).json({ error: (err as Error).message || "Generation failed." });
  }
});

/**
 * POST /api/modify
 * Body: { currentCode, instruction, provider?, apiKey?, model? }
 *
 * Applies a modification instruction to existing DSL code. Passes the current
 * code as context so the AI modifies rather than re-generates from scratch.
 * Streams SSE events identical to /api/generate.
 */
app.post("/api/modify", async (req, res) => {
  const { currentCode, instruction, provider: reqProvider, apiKey, model } = req.body as {
    currentCode?: string;
    instruction?: string;
    provider?: string;
    apiKey?: string;
    model?: string;
  };

  const inst = String(instruction ?? "").trim();
  const code = String(currentCode ?? "").trim();
  if (!inst) return res.status(400).json({ error: "Missing 'instruction'." });
  if (!code) return res.status(400).json({ error: "Missing 'currentCode'." });

  const modifyPrompt = `Existing DSL code:\n\`\`\`\n${code}\n\`\`\`\n\nModification: ${inst}\n\nReturn ONLY the complete modified DSL — no markdown fences, no prose. Keep every part that doesn't need to change. Apply only the requested modification.`;

  const activeProvider =
    reqProvider && apiKey
      ? createProviderFromConfig({ provider: reqProvider, apiKey, model })
      : provider;

  if (req.headers.accept?.includes("text/event-stream")) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const emit = (data: object) => res.write(`data: ${JSON.stringify(data)}\n\n`);

    try {
      // skipGenerators=true: never let fast-path generators hijack a modification.
      const result = await activeProvider.generate(modifyPrompt, (msg) => emit({ type: "status", message: msg }), undefined, undefined, undefined, true);
      emit({ type: "done", ...result });
    } catch (err) {
      console.error("modify error:", err);
      emit({ type: "error", message: (err as Error).message || "Modification failed." });
    } finally {
      res.end();
    }
    return;
  }

  try {
    const result = await activeProvider.generate(modifyPrompt, undefined, undefined, undefined, undefined, true);
    return res.json(result);
  } catch (err) {
    console.error("modify error:", err);
    return res.status(502).json({ error: (err as Error).message || "Modification failed." });
  }
});

/**
 * POST /api/clarify
 * Body: { prompt, provider?, apiKey?, model? }
 * 200:  { needsClarification: boolean, message?: string, questions?: [...] }
 *
 * Fast pre-generation intake. Asks the model whether the request is specific
 * enough or needs a couple of clarifying questions. Fail-open — always returns
 * 200 with needsClarification:false on any error so the chat can still generate.
 */
app.post("/api/clarify", async (req, res) => {
  const { prompt, provider: reqProvider, apiKey, model } = req.body as {
    prompt?: string;
    provider?: string;
    apiKey?: string;
    model?: string;
  };

  const p = String(prompt ?? "").trim();
  if (!p) return res.json({ needsClarification: false });

  const activeProvider =
    reqProvider && apiKey
      ? createProviderFromConfig({ provider: reqProvider, apiKey, model })
      : provider;

  try {
    if (typeof activeProvider.clarify === "function") {
      const result = await activeProvider.clarify(p);
      return res.json(result);
    }
    return res.json({ needsClarification: false });
  } catch (err) {
    console.error("clarify error:", err);
    return res.json({ needsClarification: false });
  }
});

/**
 * POST /api/test-provider
 * Body: { provider: "kimi"|"openai"|"anthropic", apiKey: string }
 * 200:  { ok: true, models: string[] }  |  { ok: false, error: string }
 *
 * Calls the provider's model-list endpoint to verify the key without
 * generating anything. Used by the settings modal "Test connection" button.
 */
app.post("/api/test-provider", async (req, res) => {
  const { provider: prov, apiKey } = req.body as { provider?: string; apiKey?: string };

  if (!prov || !apiKey) {
    return res.status(400).json({ ok: false, error: "provider and apiKey are required." });
  }

  type Endpoint = { url: string; headers: Record<string, string> };
  const endpoints: Record<string, Endpoint> = {
    groq: {
      url: "https://api.groq.com/openai/v1/models",
      headers: { authorization: `Bearer ${apiKey}` },
    },
    kimi: {
      url: "https://api.moonshot.cn/v1/models",
      headers: { authorization: `Bearer ${apiKey}` },
    },
    openai: {
      url: "https://api.openai.com/v1/models",
      headers: { authorization: `Bearer ${apiKey}` },
    },
    anthropic: {
      url: "https://api.anthropic.com/v1/models",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    },
  };

  const ep = endpoints[prov];
  if (!ep) return res.status(400).json({ ok: false, error: `Unknown provider: ${prov}` });

  try {
    const r = await fetch(ep.url, {
      headers: { "content-type": "application/json", ...ep.headers },
    });

    if (!r.ok) {
      const detail = await r.text().catch(() => "");
      return res.json({ ok: false, error: `${r.status}: ${detail.slice(0, 300)}` });
    }

    const data = (await r.json()) as { data?: Array<{ id: string }> };
    let models = (data.data ?? []).map((m) => m.id);

    // Filter to chat-relevant models only
    if (prov === "openai") {
      const CHAT = ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "gpt-4", "gpt-3.5-turbo", "gpt-4.1"];
      const f = models.filter((id) => CHAT.some((cm) => id.startsWith(cm)));
      models = f.length ? f : models.slice(0, 10);
    }
    if (prov === "groq") {
      // Only keep text-generation models (exclude whisper, tts, vision-only)
      models = models.filter((id) =>
        !id.includes("whisper") && !id.includes("tts") && !id.includes("guard"),
      );
    }

    return res.json({ ok: true, models });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e ?? "Unknown error");
    return res.json({ ok: false, error: msg });
  }
});

app.listen(PORT, () => {
  console.log(`CAD-as-Code backend  :${PORT}  provider=${provider.name}`);
});
