// Load .env before anything else reads process.env.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require("dotenv").config();

import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import * as crypto from "crypto";
import express from "express";
import cors from "cors";
import { createProvider, createProviderFromConfig, createVisionFallbackProvider } from "./llm";
import type { LlmProvider } from "./llm/provider";
import { LocalProvider } from "./llm/local";
import { pickOllamaModel } from "./llm/ollama";
import { matchReferenceImages, matchCadContext, findReferenceStepMatch, refreshCategories, listCategories } from "./reference-library";
import { analyzeReferenceGeometry, formatGeometrySummary } from "./step-geometry-analyzer";
import { executeCadQuery } from "./cadquery-executor";
import { compileAndRender, type OutputFormat } from "./kernel/index";
import { detectCadTemplate } from "./cad/cadquery-templates";
import { tryGenerators, isSpecificRequest } from "./cad/generators/dispatch";
import type { UploadedImage } from "./llm/provider";
import type { GenerateResult } from "./llm/provider";
import { generateReferenceImage } from "./llm/image-gen";
import { McpQueue, type McpRequest } from "./mcp-queue";
import { saveDrawingModel, slugifyObjectName, storedSheets } from "./reference-save";
import { createMcpWorker, loadWorkerConfig } from "./mcp-worker";
import { runParametricExport, findCadKernel, exclusive, type ParametricRequest } from "./parametric-export";
import { buildScript, differs } from "./script-check";
import { saveImportedSolids, importedSolidFile, missingSolids, solidKeysIn } from "./imported-solids";
import {
  addFolder as addRecentFolder, isProjectId, listRecentProjects, recentFile, recentScript, recordDownload,
  removeFolder as removeRecentFolder, removeProject, renameProject, restoreHidden, saveThumb, thumbFile,
} from "./recent-projects";
import { activeStandards, activeStandardsText, loadStandards, resetStandards, standardsForJob, MAX_STANDARDS_BYTES } from "./standards";
import { readDrawingCheck, parseDrawingCheck, pushRefusal, reportFile, saveCheckModel, MAX_CHECK_MODEL_CHARS, type DrawingCheck } from "./drawing-check";
import { askState, cleanAnswer, cleanQuestion, holdOpen, publicQuestion, ASK_GIVE_UP_MS, ASK_MAX_WAIT_S } from "./ask";

const PORT = Number(process.env.PORT) || 4001;

// ── Multi-image / PDF-page upload limits ──────────────────────────────────────
// Mirrors MAX_ATTACHMENTS in frontend/src/components/ChatPanel.tsx — kept in sync
// manually since frontend and backend are separate TS projects with no shared package.
// 7, not 6: the Image Generate tab's "Use in AI Chat" sends 1 reference photo +
// 6 rendered angle shots (front/back/top/bottom/left/right) as one legitimate,
// well-defined case — bumped from 6 to fit it exactly, not to loosen the cap generally.
const MAX_IMAGES_PER_REQUEST = 7;
// ~8MB decoded per image, base64-inflated (~4/3): defense against a hand-crafted
// request bypassing the frontend's client-side downscale.
const MAX_IMAGE_BASE64_CHARS = 11_200_000;

// Disables the instant deterministic-generator shortcut (tryGenerators — canned
// DSL for "car", "mug", "chair", etc.) for plain text prompts, so every request
// — text or image — always goes through assets/references matching + live web
// research (visualResearch) + freehand LLM generation, instead of a fast but
// generic/un-researched shape. Trades the old instant, guaranteed-shape fallback
// for per-request accuracy. Does NOT affect `tmpl` (detectCadTemplate) — that's
// an exact verified-component match, a different and higher-precision mechanism
// than the generic procedural generators this flag disables.
const ALWAYS_RESEARCH_TEXT_PROMPTS = true;

/** Normalize the request body's image field(s) into one array, newest shape first. */
function normalizeUploadedImages(body: {
  images?: UploadedImage[];
  imageBase64?: string;
  imageMimeType?: string;
}): UploadedImage[] {
  if (body.images?.length) return body.images;
  if (body.imageBase64 && body.imageMimeType) {
    return [{ base64: body.imageBase64, mimeType: body.imageMimeType }];
  }
  return [];
}

// ── DSL compile resource limits ───────────────────────────────────────────────
const DSL_MAX_BYTES = 32 * 1024;       // 32 KB input cap
const DSL_TIMEOUT_MS = 30_000;         // 30 s per compile job
const DSL_MAX_CONCURRENT = 2;          // max simultaneous OCCT jobs

let _activeCompiles = 0;
const _compileQueue: Array<() => void> = [];

function _acquireCompileSlot(): Promise<void> {
  if (_activeCompiles < DSL_MAX_CONCURRENT) {
    _activeCompiles++;
    return Promise.resolve();
  }
  return new Promise((resolve) => _compileQueue.push(() => { _activeCompiles++; resolve(); }));
}

function _releaseCompileSlot(): void {
  _activeCompiles--;
  const next = _compileQueue.shift();
  if (next) next();
}

async function compileDslSafe(code: string, fmt: OutputFormat): Promise<Buffer> {
  if (Buffer.byteLength(code, "utf8") > DSL_MAX_BYTES) {
    throw new Error(`DSL input exceeds ${DSL_MAX_BYTES / 1024} KB limit`);
  }
  await _acquireCompileSlot();
  try {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("DSL compile timed out (30 s)")), DSL_TIMEOUT_MS),
    );
    return await Promise.race([compileAndRender(code, fmt), timeout]);
  } finally {
    _releaseCompileSlot();
  }
}

// The active provider. Starts from env (cloud if a key is set, else local) and
// can be switched at runtime from the web app via POST /api/engine/mode.
let provider: ReturnType<typeof createProvider>;
try {
  provider = createProvider();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
// The env-configured provider (the "Cloud" option) — kept so we can switch back
// to it after toggling Local. If no API key was set this is itself local.
const envProvider = provider;
const cloudAvailable = envProvider.name !== "local" && envProvider.name !== "mock";
let localProvider: ReturnType<typeof createProvider> | null = null;

/**
 * Resolve the provider for a request.
 *
 * KEYLESS GUARANTEE: when the active engine is the local/mock keyless provider
 * (the user is in "Local · no key" mode), a request-supplied API key is NEVER
 * used. Otherwise a saved key in the web app's Settings would silently override
 * Local mode and incur API charges — exactly the bug this prevents. In Local
 * mode there is ZERO chance of an outbound LLM call.
 *
 * IMAGE ROUTING: AnthropicProvider and GroqProvider (via its llama-4-scout
 * vision model, see groq.ts) both implement real image analysis — every
 * OTHER provider here still silently ignores uploaded images, which produces
 * ungrounded/hallucinated geometry. An image upload with one of those
 * providers selected is routed to Anthropic instead. Groq is deliberately
 * NOT force-upgraded to Anthropic anymore: it has its own vision path now,
 * and staying on Groq avoids burning Anthropic credits (and keeps working
 * even when the Anthropic account is out of credits/billing).
 */
function resolveBaseProvider(reqProvider?: string, apiKey?: string, model?: string) {
  if (provider.name === "local" || provider.name === "mock") return provider;
  return reqProvider && apiKey
    ? createProviderFromConfig({ provider: reqProvider, apiKey, model })
    : provider;
}

// Set true once an Anthropic call fails for credits/billing this session, so we
// stop preferring it on later requests (each doomed call wastes a round-trip and
// surfaces a scary banner before falling back to the selected provider anyway).
let anthropicResearchDisabled = false;
function noteProviderCreditFailure(): void {
  if (!anthropicResearchDisabled) {
    anthropicResearchDisabled = true;
    console.warn("[CAD] Anthropic research disabled for this session (out of credits) — using the selected provider directly.");
  }
}

function resolveProvider(reqProvider?: string, apiKey?: string, model?: string, hasImages = false) {
  const resolved = resolveBaseProvider(reqProvider, apiKey, model);
  if (provider.name === "local" || provider.name === "mock") return resolved;
  // AI (Cloud) engine policy: prefer Anthropic for generation because only it
  // does live web/visual research (visualResearch in anthropic.ts). groq/kimi/
  // openai text prompts can't browse, so branded, real-world objects like
  // "royal enfield thunderbird" come back as ungrounded guesses (a bicycle,
  // not the actual bike). When an Anthropic key is configured server-side,
  // route Cloud AI generation through it so the model is grounded in real
  // online references. Skipped once its credits are known-exhausted this
  // session; falls back to the selected provider on credit failure (see
  // usingPreferredProvider in /api/generate & /api/modify).
  if (!anthropicResearchDisabled && resolved.name !== "anthropic") {
    const research = createVisionFallbackProvider(); // env Anthropic, or null
    if (research) return research;
  }
  if (hasImages && resolved.name !== "anthropic" && resolved.name !== "groq") {
    const visionProvider = createVisionFallbackProvider();
    if (visionProvider) return visionProvider;
  }
  return resolved;
}

/**
 * True when an error thrown by a provider is the sanitized "out of credits /
 * billing" message (see ai-error.ts). Used to detect when the Anthropic
 * vision fallback specifically failed for billing reasons, so a text-only
 * retry on the originally-selected provider (e.g. Groq) can still produce
 * SOMETHING instead of a hard failure — at the cost of ignoring the image.
 */
function isCreditOrBillingError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes("credit");
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "40mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", provider: provider.name });
});

/**
 * GET /api/engine/status
 * Connection/health probe for the web app's "Connect" badge.
 * Reports whether the local keyless engine is active and what it can build
 * with no API key.
 */
app.get("/api/engine/status", async (_req, res) => {
  const { KEYLESS_OBJECTS } = await import("./cad/generators/dispatch.js");
  const keyless = provider.name === "local" || provider.name === "mock";
  // Detect a local LLM (Ollama) — lets Local mode build ANY prompt, no key.
  const localModel = await pickOllamaModel();
  res.json({
    connected: true,
    provider: provider.name,
    // "local" / "mock" → no key needed; otherwise a real LLM key is active.
    mode: keyless ? "local" : "cloud",
    keylessGeneration: provider.name === "local",
    // FCStd export is always available (runs client-side in the browser).
    fcstdExport: true,
    keylessObjects: provider.name === "local" ? [...KEYLESS_OBJECTS] : [],
    // Whether the "Cloud" option can be selected (an env API key is present).
    cloudAvailable,
    // Local LLM (Ollama) — present means Local mode can create anything, no key.
    localLLM: { available: localModel !== null, model: localModel },
  });
});

/**
 * POST /api/engine/mode
 * Body: { mode: "local" | "cloud" }
 *
 * Switches the ACTIVE engine at runtime so the web app can toggle between the
 * keyless local engine and the cloud (API-key) provider without a restart.
 */
app.post("/api/engine/mode", async (req, res) => {
  const { mode } = req.body as { mode?: string };
  const { KEYLESS_OBJECTS } = await import("./cad/generators/dispatch.js");

  if (mode === "local") {
    localProvider = localProvider ?? new LocalProvider();
    provider = localProvider;
  } else if (mode === "cloud") {
    if (!cloudAvailable) {
      return res.status(400).json({
        error:
          "No API key configured for Cloud mode. Add a key in backend/.env " +
          "(e.g. GROQ_API_KEY — free) or via Settings, then restart the backend.",
      });
    }
    provider = envProvider;
  } else {
    return res.status(400).json({ error: `Unknown mode "${mode}". Use "local" or "cloud".` });
  }

  const keyless = provider.name === "local" || provider.name === "mock";
  console.log(`[CAD] Engine switched → ${mode} (provider=${provider.name})`);
  return res.json({
    ok: true,
    connected: true,
    provider: provider.name,
    mode: keyless ? "local" : "cloud",
    keylessGeneration: provider.name === "local",
    fcstdExport: true,
    keylessObjects: provider.name === "local" ? [...KEYLESS_OBJECTS] : [],
    cloudAvailable,
  });
});

/**
 * Ask the LLM to fix a failing CadQuery script.
 * Returns the fixed Python code string, or null if the repair call itself fails.
 */
async function repairCadQuery(
  prov: LlmProvider,
  brokenCode: string,
  errorMsg: string,
  onStatus: (msg: string) => void,
  attempt: number,
): Promise<string | null> {
  onStatus(`Auto-repairing error (attempt ${attempt}/3)…`);
  const fixPrompt =
    `Fix this CadQuery Python code that failed with the error below.\n` +
    `Return ONLY the corrected Python code block — nothing else.\n\n` +
    `ERROR:\n${errorMsg}\n\n` +
    `FAILED CODE:\n\`\`\`python\n${brokenCode}\n\`\`\`\n\n` +
    `COMMON FIXES:\n` +
    `- BRep_API / command not done (near .revolve) →\n` +
    `  WRONG:   .center(R, 0).circle(r).revolve(angle, (0,0,0), (0,1,0))\n` +
    `           ↑ .center() shifts local origin so axis (0,0,0) = circle center → degenerate\n` +
    `  CORRECT: .circle(r).revolve(angle, (R, 0), (R, 1))   ← circle at origin, axis at distance R\n` +
    `  Also ensure BEND_R > PIPE_R * 1.7 (minimum clearance from axis)\n` +
    `- BRep_API / command not done (near .cut or .union) → outer_r must be > inner_r + 5\n` +
    `- No suitable edges for fillet → replace .fillet(r) with _sf(shape, r)\n` +
    `- Workplane must have ≥1 solid to union → outer_r must be > inner_r + 5 in every ring cut\n` +
    `- loft profile error → ensure both loft wires are closed planar circles\n` +
    `- "Result contains N disconnected solids" → a .union() was called on shapes that don't ` +
    `actually overlap in 3D (e.g. a handle revolve()d at a radius that leaves a gap from the ` +
    `body's outer wall, instead of overlapping INTO it). Fix the offending shape's position/` +
    `radius so it genuinely intersects the body it's unioned to — increase the revolve/extrude ` +
    `radius or translate it inward by a few mm, don't just move it slightly; verify the overlap ` +
    `arithmetically (e.g. handle inner radius < body outer radius) rather than eyeballing it.\n` +
    `Keep identical geometry intent; only fix the crashing operation.`;
  try {
    const fixed = await prov.generate(
      fixPrompt, onStatus,
      undefined, undefined,
      /* skipGenerators */ true, undefined,
      /* isRepairCall */ true,
    );
    if (fixed.codeLanguage === "python" && fixed.code) return fixed.code;
  } catch (e) {
    console.error("[cadquery] repair call failed:", (e as Error).message);
  }
  return null;
}

/**
 * Merge the TEXT-prompt local assets/references/ match (matchReferenceImages(p),
 * computed here from the raw prompt) into result.sourceNote. anthropic.ts only
 * discovers/reports a local match itself for the IMAGE branch (keyed on the
 * vision-identified object name, which index.ts can't know ahead of time) —
 * for text prompts the match is already known before generate() is even
 * called, so it's merged in here instead of threading it through the provider.
 */
function mergeLocalSourceNote(result: GenerateResult, refImages: { category: string }[], hasImages: boolean): void {
  if (hasImages || refImages.length === 0) return;
  const note = `local reference: ${refImages[0]!.category}`;
  result.sourceNote = result.sourceNote ? `${note} · ${result.sourceNote}` : note;
}

/**
 * Execute CadQuery code with up to maxAttempts auto-repair retries.
 * Updates result.code with the last attempted (possibly fixed) code.
 */
async function runCadQueryWithRetry(
  code: string,
  prov: LlmProvider,
  onStatus: (msg: string) => void,
  maxAttempts = 3,
): Promise<{ stepData: string; parts?: Record<string, string>; finalCode: string }> {
  let currentCode = code;
  let lastError = "";

  for (let attempt = 0; attempt <= maxAttempts; attempt++) {
    try {
      onStatus(attempt === 0 ? "Compiling CadQuery model…" : `Compiling repaired code…`);
      const cqOut = await executeCadQuery(currentCode);
      return {
        stepData: cqOut.step.toString("base64"),
        parts: cqOut.parts,
        finalCode: currentCode,
      };
    } catch (cqErr) {
      lastError = (cqErr as Error).message;
      console.error(`[cadquery] attempt ${attempt + 1} failed:`, lastError);
      if (attempt < maxAttempts) {
        const fixedCode = await repairCadQuery(prov, currentCode, lastError, onStatus, attempt + 1);
        if (fixedCode) currentCode = fixedCode;
      }
    }
  }
  throw new Error(lastError);
}

/**
 * POST /api/generate
 * Body: { prompt, provider?, apiKey?, model? }
 *
 * If provider+apiKey are supplied (from the settings modal), a temporary
 * provider is created for this request — .env default is not used.
 */
app.post("/api/generate", async (req, res) => {
  const { prompt, provider: reqProvider, apiKey, model, images, imageBase64, imageMimeType } = req.body as {
    prompt?: string;
    provider?: string;
    apiKey?: string;
    model?: string;
    images?: UploadedImage[];
    imageBase64?: string;
    imageMimeType?: string;
  };

  const p = String(prompt ?? "").trim();
  const allImages = normalizeUploadedImages({ images, imageBase64, imageMimeType });
  if (!p && allImages.length === 0) return res.status(400).json({ error: "Missing 'prompt' or image(s)." });
  if (allImages.length > MAX_IMAGES_PER_REQUEST) {
    return res.status(400).json({ error: `Too many images (max ${MAX_IMAGES_PER_REQUEST}).` });
  }
  if (allImages.some((img) => img.base64.length > MAX_IMAGE_BASE64_CHARS)) {
    return res.status(400).json({ error: "One or more images exceed the maximum allowed size." });
  }

  const baseProvider = resolveBaseProvider(reqProvider, apiKey, model);
  const activeProvider = resolveProvider(reqProvider, apiKey, model, allImages.length > 0);
  // True whenever we routed to a different provider than the user selected —
  // the Anthropic research preference (text or image) or the vision fallback.
  // This is the case where a credit/billing failure on the preferred provider
  // should retry on the originally-selected provider (e.g. free Groq) rather
  // than hard-failing the request.
  const usingPreferredProvider = activeProvider !== baseProvider;

  // SSE streaming path — used by the frontend for live status updates.
  if (req.headers.accept?.includes("text/event-stream")) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const emit = (data: object) => {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // The AI engine grounds a text prompt on the local reference library when a
    // category strongly matches: it feeds the reference's real measured
    // proportions + any authored notes to the LLM so it regenerates a FRESH,
    // editable model that matches a real stored object — e.g. "royal enfield
    // thunderbird" is grounded on the real Royal Enfield reference instead of
    // being guessed from scratch (which produced a bicycle). This does NOT
    // re-open or stream the stored STEP file — the geometry is generated anew.
    // Live web research (visualResearch) still runs on top for providers that
    // support it. Skipped for image uploads (the user wants THAT exact photo,
    // and category matching keys on prompt text only).
    let refImages: Awaited<ReturnType<typeof matchReferenceImages>> = [];
    let cadCtx: string | undefined;
    // Cloud providers always use the LLM → CadQuery. Only the local/mock keyless
    // engine falls back to pre-built DSL fast-path generators.
    const skipGenerators = activeProvider.name !== "local" && activeProvider.name !== "mock";

    try {
      if (allImages.length === 0) {
        refImages = await matchReferenceImages(p);
        cadCtx = await matchCadContext(p);
      }
      // ── Hardcoded template fast-path (cloud mode only) ─────────────────────
      // When a prompt matches a known model type, skip the LLM entirely and use
      // a verified geometry template to guarantee correct shapes and proportions.
      const tmpl = skipGenerators && allImages.length === 0 ? detectCadTemplate(p) : null;

      // ── Deterministic procedural generators (mug, chair, bottle, car, wrench,
      // phone, table, laptop, drone, BNC Challenger) ─────────────────────────
      // These were previously wired ONLY into AnthropicProvider, so a bare
      // "coffee mug" got a verified shape on Claude but an ungrounded raw LLM
      // guess on every other provider (Groq is the default active provider).
      // Running the check here makes the fast-path shared by every provider.
      // Skipped when a template already matched (more specific), for image
      // uploads (user wants THAT exact reference), and for specific/branded
      // requests that need real research rather than a canned generic shape.
      const genHit = (!ALWAYS_RESEARCH_TEXT_PROMPTS && !tmpl && skipGenerators && allImages.length === 0 && p && !isSpecificRequest(p))
        ? await tryGenerators(p, (msg) => emit({ type: "status", message: msg }))
        : null;

      // ── Real-geometry grounding ─────────────────────────────────────────────
      // When the prompt strongly names a category we have a curated reference
      // STEP file for, measure its ACTUAL solid bodies (sizes + positions) via
      // OCCT instead of relying only on the lightweight text metadata — this
      // is fed to the LLM so it replicates the reference's real proportions
      // and layout, while still generating fresh, parametric/editable code.
      // Category folder-name matching runs against the TEXT prompt only — an
      // uploaded image's content has nothing to do with prompt keywords/embedding
      // similarity, so with an image present this must never fire (it previously
      // could: a generic caption like "create a model of this image" alongside a
      // vending-machine photo matched "mountain cycle" purely on prompt-text
      // semantic drift, since it's currently the only category in the library).
      // Disabled for the AI engine — no local reference-file geometry lookup;
      // see the refImages/cadCtx comment above.
      const refMatch: Awaited<ReturnType<typeof findReferenceStepMatch>> = undefined;

      if (tmpl) {
        emit({ type: "status", message: "Building model from verified template…" });
        const cqResult = await runCadQueryWithRetry(
          tmpl.code, activeProvider,
          (msg) => emit({ type: "status", message: msg }),
        );
        emit({
          type: "done",
          code: cqResult.finalCode,
          codeLanguage: "python",
          stepData: cqResult.stepData,
          parts: cqResult.parts,
          description: tmpl.description,
        });
      } else {
        // ── Normal LLM generation (or a deterministic hit above) ──
        let result: GenerateResult;
        if (genHit) {
          result = { code: genHit.code, model: genHit.model, provider: "generator", attempts: 0, codeLanguage: "dsl" };
        } else {
          try {
            result = await activeProvider.generate(p, (msg) => {
              emit({ type: "status", message: msg });
            }, allImages.length > 0 ? allImages : undefined, refImages.length > 0 ? refImages : undefined, skipGenerators, cadCtx);
          } catch (visionErr) {
            // Vision fallback (Anthropic) hit a billing/credit wall — retry on
            // the originally-selected provider (e.g. Groq) as TEXT ONLY rather
            // than hard-failing the whole request. The image is dropped since
            // that provider can't actually see it; the prompt text still works.
            if (!usingPreferredProvider || !isCreditOrBillingError(visionErr)) throw visionErr;
            noteProviderCreditFailure();
            emit({ type: "status", message: "Cloud research provider is out of credits — falling back to the selected provider…" });
            result = await baseProvider.generate(p, (msg) => {
              emit({ type: "status", message: msg });
            }, allImages.length > 0 ? allImages : undefined, refImages.length > 0 ? refImages : undefined, skipGenerators, cadCtx);
            result.warning = result.warning
              ? `${result.warning} The Anthropic research provider was unavailable (credits) — generated on the fallback provider.`
              : "The Anthropic research provider was unavailable (credits) — generated on the fallback provider.";
          }
        }
        mergeLocalSourceNote(result, refImages, allImages.length > 0);

        if (result.codeLanguage === "python" && result.code) {
          try {
            const cqResult = await runCadQueryWithRetry(
              result.code, activeProvider,
              (msg) => emit({ type: "status", message: msg }),
            );
            result.stepData = cqResult.stepData;
            if (cqResult.parts) result.parts = cqResult.parts;
            result.code = cqResult.finalCode;
          } catch (cqErr) {
            console.error("[cadquery] all repair attempts failed:", (cqErr as Error).message);
            result.warning = `CadQuery execution failed: ${(cqErr as Error).message}`;
          }
        } else if ((result.codeLanguage === "dsl" || !result.codeLanguage) && result.code && !result.stepData) {
          try {
            emit({ type: "status", message: "Compiling DSL geometry (OCCT)…" });
            const stepBuf = await compileDslSafe(result.code, "step");
            result.stepData = stepBuf.toString("base64");
          } catch (dslErr) {
            console.warn("[dsl] compile failed:", (dslErr as Error).message);
            // Deterministic generators (mug/pulley/gear/etc.) are pre-validated
            // via validateDsl() before ever reaching here — a backend compile
            // failure for these means the DSL uses an op the server-side OCCT
            // evaluator doesn't implement yet (e.g. circularPattern's sketch-
            // chain compilation), NOT a geometry problem. The frontend's own
            // evaluator fully supports these ops and will render correctly
            // from `code` alone, so don't surface a scary, misleading warning
            // for output we already know is geometrically sound.
            if (result.provider !== "generator") {
              result.warning = `DSL geometry compilation failed: ${(dslErr as Error).message}`;
            }
          }
        }

        emit({ type: "done", ...result });
      }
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
    // Same reference-grounding policy as the SSE branch above — ground text
    // prompts on the local reference library so a real stored object is
    // regenerated fresh (not re-opened). Skipped for image uploads.
    let refImages: Awaited<ReturnType<typeof matchReferenceImages>> = [];
    let cadCtx: string | undefined;
    if (allImages.length === 0) {
      refImages = await matchReferenceImages(p);
      cadCtx = await matchCadContext(p);
    }
    const skipGen = activeProvider.name !== "local" && activeProvider.name !== "mock";

    const tmpl = skipGen && allImages.length === 0 ? detectCadTemplate(p) : null;

    // Shared deterministic generator fast-path — see the streaming branch above
    // for the full rationale (previously Anthropic-only, now every provider).
    const genHit = (!ALWAYS_RESEARCH_TEXT_PROMPTS && !tmpl && skipGen && allImages.length === 0 && p && !isSpecificRequest(p))
      ? await tryGenerators(p)
      : null;

    // Disabled for the AI engine — no local reference-file geometry lookup.
    const refMatch: Awaited<ReturnType<typeof findReferenceStepMatch>> = undefined;

    if (tmpl) {
      const cqResult = await runCadQueryWithRetry(
        tmpl.code, activeProvider, () => { /* no SSE on fallback path */ },
      );
      return res.json({
        code: cqResult.finalCode,
        codeLanguage: "python",
        stepData: cqResult.stepData,
        parts: cqResult.parts,
        description: tmpl.description,
      });
    }

    let result: GenerateResult;
    if (genHit) {
      result = { code: genHit.code, model: genHit.model, provider: "generator", attempts: 0, codeLanguage: "dsl" };
    } else {
      try {
        result = await activeProvider.generate(p, undefined, allImages.length > 0 ? allImages : undefined, refImages.length > 0 ? refImages : undefined, skipGen, cadCtx);
      } catch (visionErr) {
        if (!usingPreferredProvider || !isCreditOrBillingError(visionErr)) throw visionErr;
        noteProviderCreditFailure();
        result = await baseProvider.generate(p, undefined, allImages.length > 0 ? allImages : undefined, refImages.length > 0 ? refImages : undefined, skipGen, cadCtx);
        result.warning = result.warning
          ? `${result.warning} The Anthropic research provider was unavailable (credits) — generated on the fallback provider.`
          : "The Anthropic research provider was unavailable (credits) — generated on the fallback provider.";
      }
    }
    mergeLocalSourceNote(result, refImages, allImages.length > 0);

    if (result.codeLanguage === "python" && result.code) {
      try {
        const cqResult = await runCadQueryWithRetry(
          result.code, activeProvider, () => { /* no SSE on fallback path */ },
        );
        result.stepData = cqResult.stepData;
        if (cqResult.parts) result.parts = cqResult.parts;
        result.code = cqResult.finalCode;
      } catch (cqErr) {
        result.warning = `CadQuery execution failed: ${(cqErr as Error).message}`;
      }
    } else if ((result.codeLanguage === "dsl" || !result.codeLanguage) && result.code && !result.stepData) {
      try {
        const stepBuf = await compileDslSafe(result.code, "step");
        result.stepData = stepBuf.toString("base64");
      } catch (dslErr) {
        console.warn("[dsl] compile failed:", (dslErr as Error).message);
        // See the matching comment in the SSE branch above — pre-validated
        // deterministic-generator DSL isn't actually broken here, just using
        // an op the backend evaluator doesn't implement; frontend renders fine.
        if (result.provider !== "generator") {
          result.warning = `DSL geometry compilation failed: ${(dslErr as Error).message}`;
        }
      }
    }

    return res.json(result);
  } catch (err) {
    console.error("generate error:", err);
    return res.status(502).json({ error: (err as Error).message || "Generation failed." });
  }
});

/**
 * POST /api/generate-image
 * Body: { prompt: string, apiKey?: string }
 *
 * Generates a reference photo from a text description via the OpenAI Images
 * API, so the frontend's "Generate Image" mode can feed the result into the
 * same photo-to-3D pipeline an uploaded photo goes through. `apiKey` is the
 * user's OpenAI key from Settings (independent of whichever provider is
 * active for CAD generation) — falls back to the server's own env key.
 */
app.post("/api/generate-image", async (req, res) => {
  const { prompt, apiKey } = req.body as { prompt?: string; apiKey?: string };
  const p = String(prompt ?? "").trim();
  if (!p) return res.status(400).json({ error: "Missing 'prompt'." });

  const key = apiKey || process.env.OPENAI_API_KEY;
  if (!key) {
    return res.status(400).json({ error: "No OpenAI API key configured. Add one in Settings → OpenAI." });
  }

  try {
    const img = await generateReferenceImage(p, key);
    res.json(img);
  } catch (err) {
    res.status(502).json({ error: (err as Error).message || "Image generation failed." });
  }
});

/**
 * POST /api/cq-exec
 * Body: { code: string, params?: Record<string, number> }
 *
 * Re-execute CadQuery Python with overridden parameter values.
 * Returns { stepData: base64 } or { error: string }.
 */
app.post("/api/cq-exec", async (req, res) => {
  const { code, params } = req.body as { code?: string; params?: Record<string, number> };
  if (!code) return res.status(400).json({ error: "Missing 'code'." });

  // Substitute top-level parameter assignments before execution.
  const PARAM_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
  let patchedCode = code;
  if (params && Object.keys(params).length > 0) {
    for (const [name, value] of Object.entries(params)) {
      if (!PARAM_NAME_RE.test(name)) {
        return res.status(400).json({ error: `Invalid param name: "${name}"` });
      }
      patchedCode = patchedCode.replace(
        new RegExp(`^(${name}\\s*=\\s*)([^\\n#]+)`, "m"),
        `$1${value}`,
      );
    }
  }

  try {
    const cqOut = await executeCadQuery(patchedCode);
    return res.json({ stepData: cqOut.step.toString("base64"), parts: cqOut.parts });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});

/**
 * Turn a "modify" instruction issued against a real-parts model (which has no
 * editable source) into a standalone creation prompt so the AI engine can
 * regenerate the requested variant from scratch. Examples:
 *   "make this royal enfield classic into royal enfield thunderbird"
 *        → "create a royal enfield thunderbird"
 *   "turn this into a cafe racer" → "create a cafe racer"
 * Falls back to treating the whole instruction as the thing to create.
 */
function deriveCreationPrompt(instruction: string): string {
  const inst = instruction.trim();
  // "... into <target>": the noun phrase after "into" names the object to build.
  // Restricted to "into" (a whole-object morph) so partial edits like
  // "change the tank to red" don't get mangled into "create a red".
  const morph = inst.match(/\binto\s+(.+)$/i);
  if (morph && morph[1] && morph[1].trim().length >= 3) {
    const target = morph[1].trim().replace(/^(?:a|an|the)\s+/i, "");
    return `create a ${target}`;
  }
  // Already phrased imperatively as a creation instruction — pass through.
  if (/^(?:create|make|build|generate|design|model)\b/i.test(inst)) return inst;
  // Fallback: regenerate from the full instruction rather than dead-ending.
  return `create ${inst.replace(/^(?:a|an|the)\s+/i, "")}`;
}

/**
 * POST /api/modify
 * Body: { currentCode, instruction, provider?, apiKey?, model? }
 *
 * Applies a modification instruction to existing DSL code. Passes the current
 * code as context so the AI modifies rather than re-generates from scratch.
 * Streams SSE events identical to /api/generate.
 */
app.post("/api/modify", async (req, res) => {
  const { currentCode, instruction, codeLanguage: reqLang, provider: reqProvider, apiKey, model } = req.body as {
    currentCode?: string;
    instruction?: string;
    codeLanguage?: string;
    provider?: string;
    apiKey?: string;
    model?: string;
  };

  const inst = String(instruction ?? "").trim();
  const code = String(currentCode ?? "").trim();
  if (!inst) return res.status(400).json({ error: "Missing 'instruction'." });
  if (!code) return res.status(400).json({ error: "Missing 'currentCode'." });

  const isPython = reqLang === "python";

  // Real-parts assemblies (see applyPreviewPayload in App.tsx) leave only a
  // placeholder report comment in the code panel — the actual geometry is
  // real STEP files loaded client-side, not CadQuery source. There's nothing
  // to "modify". Rather than dead-ending (the old behavior burned 3 repair
  // attempts on a NameError, then told the user to rephrase), reroute the
  // instruction as a fresh creation prompt so the AI engine regenerates the
  // requested variant from scratch via online research — e.g. "make this
  // royal enfield classic into royal enfield thunderbird" becomes
  // "create a royal enfield thunderbird".
  const isRealPartsPlaceholder = /^# (Real reference part geometry|Verified reference geometry)\b/.test(code);
  const rerouteAsCreation = isRealPartsPlaceholder;
  const creationPrompt = deriveCreationPrompt(inst);

  const modifyPrompt = isPython
    ? `Existing CadQuery Python code:\n\`\`\`python\n${code}\n\`\`\`\n\nModification: ${inst}\n\nReturn ONLY the complete modified CadQuery Python code — no markdown fences, no prose, no import statements. Keep every part that doesn't need to change. Apply only the requested modification. The final solid must be assigned to \`result\`.`
    : `Existing DSL code:\n\`\`\`\n${code}\n\`\`\`\n\nModification: ${inst}\n\nReturn ONLY the complete modified DSL — no markdown fences, no prose. Keep every part that doesn't need to change. Apply only the requested modification.`;

  // What to actually send: a fresh creation prompt for real-parts models,
  // otherwise the edit-in-place prompt built from the current source.
  const genPrompt = rerouteAsCreation ? creationPrompt : modifyPrompt;
  // Pin python only for a genuine in-place edit of a python model. When
  // rerouting as a creation, respect whatever language the provider returns
  // (cloud → python) so the compile step matches — mirrors /api/generate.
  const forcePython = isPython && !rerouteAsCreation;

  const activeProvider = resolveProvider(reqProvider, apiKey, model);

  if (req.headers.accept?.includes("text/event-stream")) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const emit = (data: object) => res.write(`data: ${JSON.stringify(data)}\n\n`);

    try {
      if (rerouteAsCreation) {
        emit({ type: "status", message: "This model has no editable script — creating a fresh model from your request…" });
      }
      // Ground a rerouted creation on the local reference library (measured
      // proportions + notes) so the fresh model matches the real stored object.
      const rerouteCtx = rerouteAsCreation ? await matchCadContext(genPrompt) : undefined;
      let result: GenerateResult;
      try {
        result = await activeProvider.generate(genPrompt, (msg) => emit({ type: "status", message: msg }), undefined, undefined, true, rerouteCtx);
      } catch (genErr) {
        const base = resolveBaseProvider(reqProvider, apiKey, model);
        if (base === activeProvider || !isCreditOrBillingError(genErr)) throw genErr;
        noteProviderCreditFailure();
        emit({ type: "status", message: "Cloud research provider is out of credits — falling back to the selected provider…" });
        result = await base.generate(genPrompt, (msg) => emit({ type: "status", message: msg }), undefined, undefined, true, rerouteCtx);
      }
      if (forcePython) result.codeLanguage = "python";
      // Compile according to the result's language (python → CadQuery executor,
      // dsl → OCCT). forcePython pins python for genuine in-place python edits.
      if (result.codeLanguage === "python") {
        if (result.code) {
          try {
            emit({ type: "status", message: "Compiling CadQuery model…" });
            const cqResult = await runCadQueryWithRetry(
              result.code, activeProvider,
              (msg) => emit({ type: "status", message: msg }),
            );
            result.stepData = cqResult.stepData;
            if (cqResult.parts) result.parts = cqResult.parts;
            result.code = cqResult.finalCode;
          } catch (cqErr) {
            console.error("[cadquery] modify execution failed:", (cqErr as Error).message);
            result.warning = `CadQuery execution failed: ${(cqErr as Error).message}`;
          }
        }
      } else if ((result.codeLanguage === "dsl" || !result.codeLanguage) && result.code && !result.stepData) {
        try {
          emit({ type: "status", message: "Compiling DSL geometry (OCCT)…" });
          const stepBuf = await compileDslSafe(result.code, "step");
          result.stepData = stepBuf.toString("base64");
        } catch (dslErr) {
          console.warn("[dsl] compile failed:", (dslErr as Error).message);
          result.warning = `DSL geometry compilation failed: ${(dslErr as Error).message}`;
        }
      }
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
    let result: GenerateResult;
    try {
      result = await activeProvider.generate(genPrompt, undefined, undefined, undefined, true);
    } catch (genErr) {
      const base = resolveBaseProvider(reqProvider, apiKey, model);
      if (base === activeProvider || !isCreditOrBillingError(genErr)) throw genErr;
      noteProviderCreditFailure();
      result = await base.generate(genPrompt, undefined, undefined, undefined, true);
    }
    if (forcePython) result.codeLanguage = "python";
    if (result.codeLanguage === "python") {
      if (result.code) {
        try {
          const cqResult = await runCadQueryWithRetry(result.code, activeProvider, () => {});
          result.stepData = cqResult.stepData;
          if (cqResult.parts) result.parts = cqResult.parts;
          result.code = cqResult.finalCode;
        } catch (cqErr) {
          result.warning = `CadQuery execution failed: ${(cqErr as Error).message}`;
        }
      }
    } else if ((result.codeLanguage === "dsl" || !result.codeLanguage) && result.code && !result.stepData) {
      try {
        const stepBuf = await compileDslSafe(result.code, "step");
        result.stepData = stepBuf.toString("base64");
      } catch (dslErr) {
        console.warn("[dsl] compile failed:", (dslErr as Error).message);
        result.warning = `DSL geometry compilation failed: ${(dslErr as Error).message}`;
      }
    }
    return res.json(result);
  } catch (err) {
    console.error("modify error:", err);
    return res.status(502).json({ error: (err as Error).message || "Modification failed." });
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
    zhipu: {
      url: "https://open.bigmodel.cn/api/paas/v4/models",
      headers: { authorization: `Bearer ${apiKey}` },
    },
  };

  // Cloudflare: key is "accountId:apiToken" — verify token, return static model list
  if (prov === "cloudflare") {
    const colon = apiKey.indexOf(":");
    if (colon === -1) return res.status(400).json({ ok: false, error: "Format must be accountId:apiToken" });
    const token = apiKey.slice(colon + 1);
    try {
      const r = await fetch("https://api.cloudflare.com/client/v4/user/tokens/verify", {
        headers: { authorization: `Bearer ${token}` },
      });
      if (!r.ok) {
        const d = await r.text().catch(() => "");
        return res.json({ ok: false, error: `${r.status}: ${d.slice(0, 300)}` });
      }
      return res.json({
        ok: true,
        models: [
          "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
          "@cf/meta/llama-3.1-70b-instruct",
          "@cf/meta/llama-3.1-8b-instruct",
          "@cf/google/gemma-7b-it",
          "@cf/mistral/mistral-7b-instruct-v0.1",
          "@cf/qwen/qwen1.5-14b-chat-awq",
        ],
      });
    } catch (e) {
      return res.json({ ok: false, error: (e instanceof Error ? e.message : String(e)) });
    }
  }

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
      models = models.filter((id) =>
        !id.includes("whisper") && !id.includes("tts") && !id.includes("guard"),
      );
    }
    if (prov === "zhipu") {
      const glm = models.filter((id) => id.startsWith("glm-"));
      models = glm.length ? glm : models;
    }

    return res.json({ ok: true, models });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e ?? "Unknown error");
    return res.json({ ok: false, error: msg });
  }
});

// ── MCP live preview ──────────────────────────────────────────────────────────
// Keeps a set of SSE response objects — one per open browser tab.
const previewClients = new Set<express.Response>();
// Epoch ms of the last DSL pushed from the MCP server (null = none yet).
let lastPushAt: number | null = null;

type PreviewPayload = {
  dsl?: string; stepData?: string; partsRef?: string[]; exportRef?: string; partsCategory?: string;
  /** Worker request this push belonged to (stamped by POST /api/preview) — how the auto-save finds a run's model. */
  requestId?: string;
  /**
   * The dimension report of THIS model — every callout of its drawing against it. Sent with the
   * push, or taken from what the auto worker's 2D → 3D run wrote before pushing; the app's
   * Report button shows it beside what it measures on the built solid.
   */
  report?: DrawingCheck;
};

/**
 * What the reference says the model on screen should measure — overall size in
 * mm (w = X, d = Y, h = Z) and mass in grams — plus the part's `name`, read by
 * the ARC worker off a dimensioned drawing / PDF (or its research) and sent via
 * POST /api/preview/target. The app's Dimensions check shows the numbers next
 * to what the geometry actually measures; the name is the reference-library
 * folder an image-driven build is saved under. A target describes ONE model,
 * so every new push clears it (a push may also carry its own `target`).
 */
type PreviewTarget = { name?: string; w?: number; d?: number; h?: number; massG?: number; material?: string; source?: string; note?: string };
let previewTarget: PreviewTarget | null = null;
/** Worker request that was current when the target was set — the auto-save only trusts a name from its own run. */
let previewTargetOwner: string | null = null;

/** Validate a target body: numbers finite and ≥ 0, strings trimmed. `null` = clear, "invalid" = reject. */
function parsePreviewTarget(body: unknown): PreviewTarget | null | "invalid" {
  if (body === null || body === undefined) return null;
  if (typeof body !== "object" || Array.isArray(body)) return "invalid";
  const b = body as Record<string, unknown>;
  const out: PreviewTarget = {};
  for (const k of ["w", "d", "h", "massG"] as const) {
    if (b[k] === undefined || b[k] === null || b[k] === "") continue;
    const n = Number(b[k]);
    if (!Number.isFinite(n) || n < 0) return "invalid";
    out[k] = n;
  }
  for (const k of ["name", "material", "source", "note"] as const) {
    if (typeof b[k] === "string" && (b[k] as string).trim()) out[k] = (b[k] as string).trim().slice(0, k === "name" ? 80 : 200);
  }
  return Object.keys(out).length ? out : null;
}

function broadcastTarget() {
  const data = `data: ${JSON.stringify({ type: "target", target: previewTarget })}\n\n`;
  for (const client of previewClients) {
    try { client.write(data); } catch { previewClients.delete(client); }
  }
}

// In-memory undo history — every pushed preview is appended here, capped so
// it can't grow unbounded across a long session. All edits pushed through
// /api/preview are treated as temporary view state, never written back to
// the reference asset files, so "undo" just means "show the previous entry
// in this stack" — it has no effect on any file on disk.
const PREVIEW_HISTORY_LIMIT = 20;
const previewHistory: PreviewPayload[] = [];

// Monotonic push counter — the auto worker treats "did a push happen during my
// run?" as the ground truth that a model reached the browser.
let previewPushCount = 0;

function broadcastPreview(payload: PreviewPayload) {
  const data = `data: ${JSON.stringify({ type: "preview", ...payload })}\n\n`;
  for (const client of previewClients) {
    try { client.write(data); } catch { previewClients.delete(client); }
  }
  lastPushAt = Date.now();
  previewPushCount++;
}

// ── MCP request queue + auto worker ──────────────────────────────────────────
// Created here rather than in the "MCP request bridge" section further down
// because /api/preview/status (just below) reports the worker's heartbeat.
// The queue is persisted so a tsx-watch restart doesn't lose prompts; the
// worker runs Claude Code headlessly for each one (see mcp-worker.ts).
const MCP_UPLOAD_DIR = path.join(os.tmpdir(), "bnc-arc-mcp-uploads");
const mcpQueue = new McpQueue({ log: (m) => console.warn(`[MCP queue] ${m}`) });
const mcpAdoptable = mcpQueue.load();

const mcpWorker = createMcpWorker({
  queue: mcpQueue,
  cfg: loadWorkerConfig(process.env, { port: PORT, uploadDir: MCP_UPLOAD_DIR }),
  getPushCount: () => previewPushCount,
  log: (m) => console.log(`[ARC worker] ${m}`),
  // Image-driven builds are saved to assets/references/<name>/ once the run has
  // ended (reference-save.ts). The user's rule (2026-09-04): every model built
  // from an uploaded drawing / PDF / photo lands in the library under its name.
  // The team's own modelling standard, once one has been loaded (the default says nothing the
  // worker's standing instructions do not already say, and is not worth a Read on every run).
  getStandardsPath: () => {
    const s = activeStandards();
    return s.source === "loaded" ? s.path : null;
  },
  onFinished: (req, status) => {
    // A drawing check corrects the model on screen; it is not a new part for the library, and
    // filing it there would overwrite a stored part of the same name.
    if (req.kind === "drawing-check") return;
    if (status !== "done" || !req.imagePath) return;
    const entry = [...previewHistory].reverse().find((p) => p.requestId === req.id && (p.dsl || p.stepData));
    if (!entry) {
      console.log(`[ARC save] #${req.id}: no DSL/STEP push recorded for this run — nothing to save`);
      return;
    }
    const saved = saveDrawingModel({
      req,
      model: { dsl: entry.dsl, stepData: entry.stepData },
      // Only a name/target this run itself reported — never a stale one.
      target: previewTargetOwner === req.id ? previewTarget : null,
      // The run's own accounting of the drawing's callouts, kept beside the model.
      report: readDrawingCheck(req.reportPath),
      referencesRoot: REFERENCES_ROOT,
      register: (slug, name) => {
        mergeCategoryKeywords(slug, name);
        const manifest = readTrainingManifest();
        if (!manifest.some((m) => m.slug === slug)) {
          manifest.push({ slug, name, createdAt: Date.now() });
          writeTrainingManifest(manifest);
        }
        refreshCategories();
      },
      log: (m) => console.log(`[ARC save] ${m}`),
    });
    if (saved) mcpQueue.setSavedAs(req.id, saved.slug);
  },
});

/**
 * GET /api/preview/stream
 * Browser subscribes once on startup; stays open to receive pushed DSL.
 */
app.get("/api/preview/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  // Disable proxy/middleware buffering so the browser's EventSource opens
  // immediately (Vite dev proxy otherwise delays the "open" event).
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  // Emit a comment line right away so the connection is established instantly.
  res.write(": connected\n\n");
  previewClients.add(res);
  // A heartbeat the page can see (a comment line is invisible to EventSource): a tab whose
  // stream has gone quiet knows it is dead and connects again, instead of waiting for a model
  // that can no longer reach it.
  const beat = setInterval(() => {
    try { res.write('data: {"type":"ping"}\n\n'); } catch { /* closing */ }
  }, 15_000);
  req.on("close", () => { clearInterval(beat); previewClients.delete(res); });
});

/**
 * GET /api/preview/status
 * Lightweight poll for the web app's "MCP" badge — reports whether the bridge
 * is up, how many tabs are subscribed, and when the last model was pushed.
 * More reliable than the EventSource open/error events through a dev proxy.
 */
app.get("/api/preview/status", (_req, res) => {
  res.json({
    ok: true,
    clients: previewClients.size,
    lastPushAt,
    target: previewTarget,
    canUndo: previewHistory.length > 1,
    // Auto-worker heartbeat — lets the badge say "Live" only when something
    // will actually claim a prompt (see McpStatusBadge.tsx).
    worker: mcpWorker.status(),
  });
});

/**
 * GET /api/preview/latest
 * Returns the most recently pushed preview payload, so a browser tab that
 * opens (or reconnects) AFTER a push still catches up — the SSE stream only
 * delivers pushes to tabs that are actively subscribed at push time; without
 * this, a push with 0 connected clients was silently lost forever.
 */
app.get("/api/preview/latest", (_req, res) => {
  if (previewHistory.length === 0) return res.status(404).json({ error: "No preview yet." });
  return res.json({ ...previewHistory[previewHistory.length - 1], target: previewTarget });
});

/**
 * POST /api/preview/undo
 * Pops the current (most recent) entry off the in-memory preview history and
 * re-broadcasts whatever is now on top — the previous state. Purely a view
 * rollback: no reference asset file is ever touched by /api/preview, so this
 * never needs to restore anything from disk.
 */
app.post("/api/preview/undo", (_req, res) => {
  if (previewHistory.length <= 1) {
    return res.status(400).json({ ok: false, error: "Nothing to undo." });
  }
  previewHistory.pop();
  const previous = previewHistory[previewHistory.length - 1];
  broadcastPreview(previous);
  return res.json({ ok: true, clients: previewClients.size, canUndo: previewHistory.length > 1 });
});

/**
 * POST /api/preview
 * Body: { dsl: string }                 — DSL code, rendered by the evaluator
 *   or { stepData: string }             — base64 STEP (single real geometry)
 *   or { partsRef: string[] }           — filenames under the reference parts
 *        dir; the browser fetches each via GET /api/reference-parts/:file and
 *        renders them as separately named/editable parts. Filenames only —
 *        file CONTENT never travels through this JSON body (a single real
 *        wheel exports at ~95 MB, far beyond any sane body limit).
 *   optionally + { target: { w, d, h, massG, material, source, note } } — the
 *        reference's numbers for THIS model (see PreviewTarget); without it the
 *        previous target is cleared.
 *   optionally + { report: { summary, callouts: [...] } } — this model's dimension
 *        report (drawing-check.ts), e.g. a stored model's report.json. A push from
 *        the auto worker's own 2D → 3D run gets the report that run wrote, unasked.
 * Called by the MCP tool preview_in_browser — pushes to every connected tab.
 *
 * 409 when the auto worker's current run has already marked its request done
 * and refinement after done is off: the model the user saw at `done` is final
 * (mcpWorker.acceptsPush). The MCP tool relays the reason to the run.
 */
app.post("/api/preview", (req, res) => {
  const gate = mcpWorker.acceptsPush();
  if (!gate.ok) return res.status(409).json({ ok: false, error: gate.reason, clients: previewClients.size });
  const { dsl, stepData, partsRef, exportRef, partsCategory, target: rawTarget, report: rawReport } = req.body as Omit<PreviewPayload, "report"> & { target?: unknown; report?: unknown };
  if (!dsl && !stepData && !partsRef?.length) {
    return res.status(400).json({ error: "Missing 'dsl', 'stepData' or 'partsRef'." });
  }
  const target = parsePreviewTarget(rawTarget);
  if (target === "invalid") return res.status(400).json({ error: "Invalid 'target': w/d/h/massG must be finite numbers ≥ 0." });
  const ownerId = mcpWorker.attributableRequestId();
  const owner = ownerId ? mcpQueue.get(ownerId) : undefined;
  // (a drawing check writes its findings after its push: the browser reads those from the request)
  const report = parseDrawingCheck(rawReport) ?? (owner && !owner.kind ? readDrawingCheck(owner.reportPath) : null);
  // A 2D → 3D run shows its model only once it has accounted for every callout of the drawing,
  // and not while that account says one was left out (pushRefusal: the run is told what to do).
  if (owner && !owner.kind && owner.reportPath) {
    const refusal = pushRefusal(report, owner.reportPath);
    if (refusal) {
      console.log(`[ARC gate] #${owner.id}: ${refusal.slice(0, 160)}…`);
      return res.status(409).json({ ok: false, error: refusal, clients: previewClients.size });
    }
  }
  // The drawing a stored part was built from, for the report to be shown beside.
  if (report) {
    const { slug, files } = storedSheets(REFERENCES_ROOT, target?.name ?? report.part?.name);
    if (files.length) report.sheets = files.map((f) => ({ name: f, url: `/api/reference-sheet/${slug}/${encodeURIComponent(f)}` }));
  }
  const payload: PreviewPayload = { dsl, stepData, partsRef, exportRef, partsCategory, requestId: ownerId, ...(report ? { report } : {}) };
  previewHistory.push(payload);
  if (previewHistory.length > PREVIEW_HISTORY_LIMIT) previewHistory.shift();
  // A new model: whatever the last target described is gone with the old one. A report that
  // names its part gives the new one its numbers (a later POST /api/preview/target replaces them).
  previewTarget = target ?? report?.part ?? null;
  previewTargetOwner = mcpWorker.attributableRequestId() ?? null;
  broadcastPreview(payload);
  if (previewTarget) broadcastTarget();
  return res.json({ ok: true, clients: previewClients.size, canUndo: previewHistory.length > 1, target: previewTarget });
});

/**
 * POST /api/preview/target   Body: { w?, d?, h?, massG?, material?, source?, note? }
 * The reference's overall size (mm, w = X / d = Y / h = Z) and mass (g) for
 * the model just pushed — what the app's Dimensions check compares the
 * geometry against. Send it AFTER the push (a push clears the previous target).
 * An empty body clears it.
 */
app.post("/api/preview/target", (req, res) => {
  const target = parsePreviewTarget(req.body);
  if (target === "invalid") return res.status(400).json({ ok: false, error: "w/d/h/massG must be finite numbers ≥ 0." });
  previewTarget = target;
  previewTargetOwner = mcpWorker.attributableRequestId() ?? null;
  broadcastTarget();
  return res.json({ ok: true, target: previewTarget, clients: previewClients.size });
});

/** GET /api/preview/target — the current reference numbers, or null. */
app.get("/api/preview/target", (_req, res) => {
  res.json({ ok: true, target: previewTarget });
});

// ── Reference part files (real extracted geometry) ──────────────────────────
// Serves per-part STEP files extracted from the curated reference assemblies
// (assets/references/<category>/cad/parts/*.step) as raw binary, so the
// browser can import real part geometry without base64/JSON overhead.
const REFERENCE_PARTS_DIR = path.join(__dirname, "..", "assets", "references", "mountain cycle", "cad", "parts");

app.get("/api/reference-parts", (_req, res) => {
  try {
    const files = fs.readdirSync(REFERENCE_PARTS_DIR).filter((f: string) => /\.(step|stp)$/i.test(f));
    res.json({ files });
  } catch {
    res.json({ files: [] });
  }
});

const REFERENCES_ROOT = path.join(__dirname, "..", "assets", "references");
const SAFE_NAME = /^[\w\- .()]+$/;

/**
 * Session-only store for AI-Chat-driven "temporary edit" parts (e.g. a
 * resized wheel). Deliberately OUTSIDE assets/references — nothing pushed
 * through this path is ever meant to persist as, or be mistaken for, the
 * default reference model. Cleared on backend restart; never read by the
 * default-model rebuild scripts.
 */
const PREVIEW_TEMP_DIR = path.join(os.tmpdir(), "bnc-arc-preview-temp");

/**
 * GET /api/preview-temp/:file
 * Serves a part file written to PREVIEW_TEMP_DIR — the counterpart to
 * /api/reference-parts/:category/:file for edits that must stay temporary.
 * Frontend requests this via a partsRef entry prefixed "temp:".
 */
app.get("/api/preview-temp/:file", (req, res) => {
  const file = req.params.file;
  // .stl allowed too — large reference assemblies (e.g. BNC challenger) are
  // STL, and a re-oriented/edited copy staged here must serve the same formats
  // as the category route below.
  if (!/^[\w\- .]+\.(step|stp|stl)$/i.test(file) || file.includes("..")) {
    return res.status(400).json({ error: "Bad filename." });
  }
  return sendReferenceFile(res, path.join(PREVIEW_TEMP_DIR, file));
});

function sendReferenceFile(res: express.Response, full: string) {
  if (!fs.existsSync(full)) return res.status(404).json({ error: "Not found." });
  res.setHeader("Content-Type", "application/octet-stream");
  // Part files get re-extracted in place; a cached stale copy renders the
  // wrong geometry under the right part name (worst case: an invisible model).
  res.setHeader("Cache-Control", "no-store");
  return res.sendFile(full);
}

app.get("/api/reference-parts/:file", (req, res) => {
  const file = req.params.file;
  // Filenames only — no separators, no traversal.
  if (!/^[\w\- .]+\.(step|stp)$/i.test(file) || file.includes("..")) {
    return res.status(400).json({ error: "Bad filename." });
  }
  return sendReferenceFile(res, path.join(REFERENCE_PARTS_DIR, file));
});

/**
 * Category-scoped variant — serves part files for ANY reference category
 * (assets/references/<category>/cad/parts/<file>), so acquired references
 * beyond the seed "mountain cycle" work through the same preview channel.
 */
app.get("/api/reference-parts/:category/:file", (req, res) => {
  const { category, file } = req.params;
  // .stl is allowed here (not in the flat/legacy route): oversized reference
  // assemblies (e.g. the 193MB BNC challenger) are pre-tessellated server-side
  // into binary STL sections because a STEP that size can't be parsed in the
  // browser without freezing the tab.
  if (!SAFE_NAME.test(category) || category.includes("..") ||
      !/^[\w\- .()]+\.(step|stp|stl)$/i.test(file) || file.includes("..")) {
    return res.status(400).json({ error: "Bad path." });
  }
  return sendReferenceFile(res, path.join(REFERENCES_ROOT, category, "cad", "parts", file));
});

/**
 * POST /api/reference-parts/combine
 * Body: { files: string[], category?: string }
 * Merges the named part files into ONE STEP document and returns it — the
 * export path for parts-assembled models after the user deletes parts: the
 * pre-built combined document contains every part, so exports must be
 * rebuilt from only the SURVIVING files.
 */
app.post("/api/reference-parts/combine", async (req, res) => {
  const { files, category } = req.body as { files?: string[]; category?: string };
  if (!files?.length) return res.status(400).json({ error: "Missing 'files'." });
  if (category && (!SAFE_NAME.test(category) || category.includes(".."))) {
    return res.status(400).json({ error: "Bad category." });
  }
  for (const f of files) {
    if (!/^[\w\- .()]+\.(step|stp)$/i.test(f) || f.includes("..")) {
      return res.status(400).json({ error: `Bad filename: ${f}` });
    }
  }
  const dir = category
    ? path.join(REFERENCES_ROOT, category, "cad", "parts")
    : REFERENCE_PARTS_DIR;
  try {
    const { loadOcctNode } = await import("./kernel/load-node.js");
    const { OcctNodeOps } = await import("./kernel/occt-node-ops.js");
    const oc = await loadOcctNode();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const anyOc = oc as any;
    const ops = new OcctNodeOps(oc);
    try {
      const builder = new anyOc.BRep_Builder();
      const compound = new anyOc.TopoDS_Compound();
      builder.MakeCompound(compound);
      let added = 0;
      for (const f of files) {
        const full = path.join(dir, f);
        if (!fs.existsSync(full)) continue;
        builder.Add(compound, ops.readSTEP(fs.readFileSync(full)));
        added++;
      }
      if (added === 0) return res.status(404).json({ error: "No part files found." });
      const buf = ops.toSTEP(compound);
      res.setHeader("Content-Type", "application/octet-stream");
      return res.send(buf);
    } finally {
      ops.dispose();
    }
  } catch (e) {
    return res.status(500).json({ error: `Combine failed: ${(e as Error).message}` });
  }
});

// ── Training module ──────────────────────────────────────────────────────────
// "Training" here means: the user uploads several reference photos of an
// object under a name, they're stored on disk as a new reference-image
// category (the SAME folder shape the curated categories like "royal enfield"
// already use), and categories.json is updated so the existing
// matchReferenceImages/matchCadContext pipeline picks the object up on a
// future prompt — no server restart, no actual neural-net training involved.
const TRAINING_MANIFEST_PATH = path.join(REFERENCES_ROOT, "training-manifest.json");
const TRAINING_IMAGE_EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg",
  "image/webp": "webp", "image/gif": "gif",
};
const MAX_TRAINING_IMAGES = 30;

interface TrainingEntry { slug: string; name: string; createdAt: number; }

function readTrainingManifest(): TrainingEntry[] {
  try {
    return JSON.parse(fs.readFileSync(TRAINING_MANIFEST_PATH, "utf8")) as TrainingEntry[];
  } catch {
    return [];
  }
}
function writeTrainingManifest(entries: TrainingEntry[]): void {
  fs.mkdirSync(REFERENCES_ROOT, { recursive: true });
  fs.writeFileSync(TRAINING_MANIFEST_PATH, JSON.stringify(entries, null, 2));
}

const CATEGORIES_JSON_PATH = path.join(REFERENCES_ROOT, "categories.json");
function mergeCategoryKeywords(slug: string, name: string): void {
  let map: Record<string, string[]> = {};
  try {
    map = JSON.parse(fs.readFileSync(CATEGORIES_JSON_PATH, "utf8")) as Record<string, string[]>;
  } catch {
    // categories.json doesn't exist yet — start fresh
  }
  const words = name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const next = new Set([...(map[slug] ?? []), name.toLowerCase(), ...words]);
  map[slug] = Array.from(next);
  fs.mkdirSync(REFERENCES_ROOT, { recursive: true });
  fs.writeFileSync(CATEGORIES_JSON_PATH, JSON.stringify(map, null, 2));
}

/**
 * POST /api/training/upload   Body: { name: string, images: { base64, mimeType }[] }
 * Stores the photos under assets/references/<slug>/image/, registers the
 * object in categories.json + training-manifest.json, and refreshes the
 * in-memory category cache so it's matchable on the very next prompt.
 */
app.post("/api/training/upload", (req, res) => {
  const { name, images } = req.body as { name?: string; images?: { base64: string; mimeType: string }[] };
  const trimmed = String(name ?? "").trim();
  if (!trimmed) return res.status(400).json({ error: "Missing 'name'." });
  if (!images?.length) return res.status(400).json({ error: "Missing 'images' — attach at least one photo." });
  if (images.length > MAX_TRAINING_IMAGES) {
    return res.status(400).json({ error: `Too many images — max ${MAX_TRAINING_IMAGES} per upload.` });
  }

  const slug = slugifyObjectName(trimmed);
  const imageDir = path.join(REFERENCES_ROOT, slug, "image");
  fs.mkdirSync(imageDir, { recursive: true });

  let saved = 0;
  for (const img of images) {
    const ext = TRAINING_IMAGE_EXT[String(img.mimeType ?? "").toLowerCase()];
    if (!ext || !img.base64) continue; // skip unsupported/empty entries rather than fail the whole batch
    const b64 = img.base64.replace(/^data:[^;]+;base64,/, "");
    const file = path.join(imageDir, `train-${Date.now()}-${saved}.${ext}`);
    fs.writeFileSync(file, Buffer.from(b64, "base64"));
    saved++;
  }
  if (saved === 0) return res.status(400).json({ error: "No valid images (supported: png/jpeg/webp/gif)." });

  mergeCategoryKeywords(slug, trimmed);
  const manifest = readTrainingManifest();
  if (!manifest.some((e) => e.slug === slug)) {
    manifest.push({ slug, name: trimmed, createdAt: Date.now() });
    writeTrainingManifest(manifest);
  }
  refreshCategories();

  const totalImages = fs.readdirSync(imageDir).length;
  return res.json({ ok: true, slug, name: trimmed, imageCount: totalImages });
});

/** GET /api/training/objects — list every trained object + its photo counts. */
app.get("/api/training/objects", (_req, res) => {
  const countFiles = (dir: string): number => {
    try { return fs.readdirSync(dir).length; } catch { return 0; }
  };
  const manifest = readTrainingManifest();
  const objects = manifest.map((e) => ({
    slug: e.slug,
    name: e.name,
    createdAt: e.createdAt,
    imageCount: countFiles(path.join(REFERENCES_ROOT, e.slug, "image")),
    validateCount: countFiles(path.join(REFERENCES_ROOT, e.slug, "validate")),
  }));
  return res.json({ objects });
});

/**
 * GET /api/reference-sheet/:slug/:file — a drawing sheet kept with a stored part
 * (assets/references/<slug>/image/), for the dimension report. Only files that
 * are actually in that folder are served.
 */
app.get("/api/reference-sheet/:slug/:file", (req, res) => {
  const { slug, file } = req.params;
  if (!SAFE_NAME.test(slug) || slug.includes("..")) return res.status(400).end();
  const dir = path.join(REFERENCES_ROOT, slug, "image");
  let files: string[] = [];
  try { files = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f)); } catch { /* none */ }
  if (!files.includes(file)) return res.status(404).end();
  res.setHeader("Cache-Control", "no-store");
  return res.sendFile(path.join(dir, file));
});

/** GET /api/training/:slug/thumb — first training photo, for object cards. */
app.get("/api/training/:slug/thumb", (req, res) => {
  const { slug } = req.params;
  if (!SAFE_NAME.test(slug) || slug.includes("..")) return res.status(400).end();
  const dir = path.join(REFERENCES_ROOT, slug, "image");
  const imgExt = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
  let files: string[] = [];
  try { files = fs.readdirSync(dir).filter((f) => imgExt.has(path.extname(f).toLowerCase())); } catch { /* none */ }
  if (files.length === 0) return res.status(404).end();
  res.setHeader("Cache-Control", "no-store");
  return res.sendFile(path.join(dir, files[0]!));
});

/**
 * POST /api/training/:slug/validate   Body: { images: { base64, mimeType }[] }
 * Store VALIDATION photos for an already-trained object under
 * assets/references/<slug>/validate/. These are kept separate from the
 * training photos in image/ (which feed reference matching) — validation
 * photos are the ground truth the worker checks the generated model against
 * to make it exact, so they must NOT leak into the grounding set.
 */
app.post("/api/training/:slug/validate", (req, res) => {
  const { slug } = req.params;
  if (!SAFE_NAME.test(slug) || slug.includes("..")) return res.status(400).json({ error: "Bad slug." });
  const { images } = req.body as { images?: { base64: string; mimeType: string }[] };
  if (!images?.length) return res.status(400).json({ error: "Missing 'images'." });
  if (images.length > MAX_TRAINING_IMAGES) {
    return res.status(400).json({ error: `Too many images — max ${MAX_TRAINING_IMAGES} per upload.` });
  }
  // Only attach validation photos to an object that was actually trained — never
  // create a bare validate/ folder for a curated category or an unknown slug.
  const manifest = readTrainingManifest();
  if (!manifest.some((e) => e.slug === slug)) {
    return res.status(404).json({ error: "Train the object with photos first, then add validation images." });
  }

  const validateDir = path.join(REFERENCES_ROOT, slug, "validate");
  fs.mkdirSync(validateDir, { recursive: true });
  let saved = 0;
  for (const img of images) {
    const ext = TRAINING_IMAGE_EXT[String(img.mimeType ?? "").toLowerCase()];
    if (!ext || !img.base64) continue;
    const b64 = img.base64.replace(/^data:[^;]+;base64,/, "");
    fs.writeFileSync(path.join(validateDir, `val-${Date.now()}-${saved}.${ext}`), Buffer.from(b64, "base64"));
    saved++;
  }
  if (saved === 0) return res.status(400).json({ error: "No valid images (supported: png/jpeg/webp/gif)." });

  return res.json({ ok: true, slug, validateCount: fs.readdirSync(validateDir).length });
});

/**
 * DELETE /api/training/:slug — remove a trained object's photos + registry
 * entries. Only ever deletes slugs present in training-manifest.json, so this
 * can never touch a pre-seeded curated category (Royal Enfield, etc.) even if
 * a slug were to collide.
 */
app.delete("/api/training/:slug", (req, res) => {
  const { slug } = req.params;
  if (!SAFE_NAME.test(slug) || slug.includes("..")) return res.status(400).json({ error: "Bad slug." });

  const manifest = readTrainingManifest();
  const entry = manifest.find((e) => e.slug === slug);
  if (!entry) return res.status(404).json({ error: "Not a trained object." });

  fs.rmSync(path.join(REFERENCES_ROOT, slug), { recursive: true, force: true });
  writeTrainingManifest(manifest.filter((e) => e.slug !== slug));
  try {
    const map = JSON.parse(fs.readFileSync(CATEGORIES_JSON_PATH, "utf8")) as Record<string, string[]>;
    delete map[slug];
    fs.writeFileSync(CATEGORIES_JSON_PATH, JSON.stringify(map, null, 2));
  } catch { /* categories.json missing — nothing to clean up */ }
  refreshCategories();

  return res.json({ ok: true });
});

// Exposed so the Training UI can show what's already known (curated + trained)
// without needing a second source of truth for category matching.
app.get("/api/training/categories", (_req, res) => {
  return res.json({ categories: listCategories() });
});

// ── MCP request bridge ──────────────────────────────────────────────────────
// Lets the WEB APP drive the MCP path: a user types a prompt in the browser,
// it is queued here (mcp-queue.ts) and fulfilled by the in-process auto
// worker (mcp-worker.ts), which runs Claude Code headlessly with the
// bnc-arc-cad MCP tools and pushes the model back via /api/preview. A Claude
// Code session can still claim requests by hand through /next or /wait — the
// worker and manual sessions share one queue. The queue + worker objects are
// created next to the preview bridge above, because /api/preview/status
// reports the worker's heartbeat.

// Attached reference images are saved to disk (MCP_UPLOAD_DIR, above) so the
// worker can open them by path — the MCP text channel can't carry image bytes.
const MCP_IMAGE_EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg",
  "image/webp": "webp", "image/gif": "gif",
};

/** The browser-facing view of a request (no prompt echo, no file paths). */
function publicRequest(r: McpRequest) {
  return {
    id: r.id,
    status: r.status,
    effort: r.effort,
    error: r.error ?? null,
    attempts: r.attempts,
    position: mcpQueue.positionOf(r.id),
    createdAt: r.createdAt,
    claimedAt: r.claimedAt ?? null,
    doneAt: r.doneAt ?? null,
    claimedBy: r.claimedBy ?? null,
    run: r.run ?? null,
    // Reference-library folder an image-driven build was saved under, once the run ended.
    savedAs: r.savedAs ?? null,
    kind: r.kind ?? null,
    // A drawing check's findings, callout by callout, once the run has written them.
    check: r.kind === "drawing-check" ? readDrawingCheck(r.checkPath) : null,
    reportOnly: r.reportOnly === true,
    // A 2D → 3D build's own dimension report (it also travels with the push).
    report: r.kind ? null : readDrawingCheck(r.reportPath),
    // What the engine asked the user (a plastic or cast part's draft angle), and the answer once given.
    question: publicQuestion(r.question, Date.now()),
    // What the worker's Claude is doing right now — shown in the chat pill so a
    // long run reads as progress, not a stuck timer.
    activity: mcpWorker.activityFor(r.id),
  };
}

/**
 * POST /api/mcp-request   Body: { prompt, effort?, imageBase64?, imageMimeType? }
 * The web app submits a prompt (optionally with a reference image). Returns
 * { id, status, worker } — `worker.enabled` tells the browser whether the auto
 * worker will pick it up or it is waiting for a manual Claude Code session.
 */
app.post("/api/mcp-request", (req, res) => {
  const { prompt, effort, imageBase64, imageMimeType, images: rawImages, kind: rawKind, modelDsl, reportOnly: rawReportOnly } = req.body as {
    prompt?: string; effort?: string; imageBase64?: string; imageMimeType?: string;
    images?: Array<{ base64?: string; mimeType?: string; name?: string; text?: string }>;
    /** "drawing-check": compare `modelDsl` (the model on screen, as its script) with the attached drawing and correct it. */
    kind?: string; modelDsl?: string;
    /** With "drawing-check": compare only — report what differs, correct nothing, push nothing. */
    reportOnly?: boolean;
  };
  const p = String(prompt ?? "").trim();
  const kind = rawKind === "drawing-check" ? "drawing-check" as const : undefined;
  const reportOnly = kind === "drawing-check" && rawReportOnly === true;
  if (kind && (typeof modelDsl !== "string" || !modelDsl.trim())) {
    return res.status(400).json({ error: "A drawing check needs the model's script ('modelDsl')." });
  }
  if (kind && modelDsl!.length > MAX_CHECK_MODEL_CHARS) return res.status(400).json({ error: "The model's script is too large to check." });
  // Every attachment comes through (`images`: a PDF's pages, several views of
  // one object); the older single-image fields still work for anything not yet
  // sending the array.
  const images = (Array.isArray(rawImages) && rawImages.length
    ? rawImages
    : typeof imageBase64 === "string" && imageBase64.length > 0 ? [{ base64: imageBase64, mimeType: imageMimeType }] : [])
    .filter((i) => typeof i?.base64 === "string" && i.base64.length > 0)
    .slice(0, MAX_IMAGES_PER_REQUEST);
  const hasImage = images.length > 0;
  // A reference image alone is a valid request (model "like this photo"), so the
  // prompt is only required when no image was attached.
  if (!p && !hasImage) return res.status(400).json({ error: "Missing 'prompt' or image." });
  if (kind && !hasImage) return res.status(400).json({ error: "A drawing check needs the drawing (an image or a PDF page)." });

  let imagePath: string | undefined;
  let imageHash: string | undefined;
  const imagePaths: string[] = [];
  const textPaths: string[] = [];
  if (hasImage) {
    try {
      fs.mkdirSync(MCP_UPLOAD_DIR, { recursive: true });
      const stem = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const digest = crypto.createHash("sha1");
      images.forEach((img, i) => {
        const ext = MCP_IMAGE_EXT[String(img.mimeType ?? "").toLowerCase()] ?? "png";
        // Strip a data: URL prefix if the client sent one.
        const b64 = img.base64!.replace(/^data:[^;]+;base64,/, "");
        digest.update(b64);
        const file = path.join(MCP_UPLOAD_DIR, `${stem}-p${i + 1}.${ext}`);
        fs.writeFileSync(file, Buffer.from(b64, "base64"));
        imagePaths.push(file);
        // A PDF page's text layer — the exact dimension strings — saved beside
        // the page so the worker Reads numbers instead of squinting at pixels.
        const text = typeof img.text === "string" ? img.text.trim() : "";
        if (text) {
          const txt = path.join(MCP_UPLOAD_DIR, `${stem}-p${i + 1}.txt`);
          fs.writeFileSync(txt, `${img.name ? `# ${img.name}\n` : ""}${text.slice(0, 20_000)}\n`);
          textPaths.push(txt);
        }
      });
      // Digest the photos so re-sending the SAME ones is recognised as a repeat
      // of the same request rather than a new one that supersedes it.
      imageHash = digest.digest("hex");
      imagePath = imagePaths[0];
    } catch (e) {
      console.warn(`[MCP] failed to save attached image: ${(e as Error).message}`);
      imagePath = undefined;
    }
  }

  // Re-sending the same words while the first one is still running means "are
  // you still there?", not "build me a second one" — so the browser is attached
  // to the request already in flight. Queueing a duplicate instead would make
  // the newest-prompt-wins rule kill the build the user is waiting for.
  // The model a drawing check is about, and the place for what the check finds — beside the drawing.
  let modelPath: string | undefined;
  let checkPath: string | undefined;
  if (kind) {
    if (!imagePath) return res.status(500).json({ error: "The drawing could not be saved for the check." });
    try { ({ modelPath, checkPath } = saveCheckModel(imagePath, modelDsl!)); }
    catch (e) { return res.status(500).json({ error: `The model's script could not be saved for the check: ${(e as Error).message}` }); }
  }

  const duplicate = mcpQueue.findActiveDuplicate(p, imageHash, kind);
  if (duplicate) {
    console.log(`[MCP] duplicate of #${duplicate.id} (${duplicate.status}) — attaching instead of queueing: ${p.slice(0, 60)}`);
    return res.json({ id: duplicate.id, status: duplicate.status, duplicateOf: duplicate.id, worker: mcpWorker.status() });
  }

  const reqObj = mcpQueue.enqueue({
    prompt: p || (reportOnly ? "Compare the model with the attached drawing and report what differs."
      : kind ? "Check the model against the attached drawing and correct it." : "(reference image only — model the attached image)"),
    effort,
    imagePath,
    imageHash,
    imagePaths,
    textPaths,
    kind,
    modelPath,
    checkPath,
    reportOnly,
    // A 2D → 3D build accounts for every callout of its drawing before it pushes (the stem is this
    // request's own, so nothing of an earlier run can be lying there).
    reportPath: !kind && imagePath ? reportFile(imagePath) : undefined,
  });
  const attached = imagePath ? `, +${imagePaths.length} image${imagePaths.length === 1 ? "" : "s"}${textPaths.length ? ` +${textPaths.length} text layer${textPaths.length === 1 ? "" : "s"}` : ""}` : "";
  console.log(`[MCP] queued request #${reqObj.id} (effort=${reqObj.effort}${attached}): ${reqObj.prompt.slice(0, 60)}`);
  // Wake the auto worker right away (it also polls every 2 s as a safety net).
  // kick() claims and launches synchronously, so the status we return below is
  // already "claimed" when the worker was free — that is what lets the browser
  // say "ARC is creating…" immediately instead of after its first poll.
  mcpWorker.kick();
  return res.json({ id: reqObj.id, status: reqObj.status, worker: mcpWorker.status() });
});

/**
 * GET /api/mcp-request/next — manual claim for a Claude Code session (the MCP
 * tool get_pending_request). Atomically marks the oldest PENDING request
 * claimed so two pollers never grab the same one; returns { none: true } when
 * the queue is empty.
 */
app.get("/api/mcp-request/next", (_req, res) => {
  const next = mcpQueue.claimNext("external");
  if (!next) return res.json({ none: true });
  return res.json({ id: next.id, prompt: next.prompt, effort: next.effort, imagePath: next.imagePath });
});

/**
 * GET /api/mcp-request/wait
 * LONG-POLL variant of /next: holds the connection open until a request is
 * pending (responding instantly when one arrives) or ~50s elapse. Lets the
 * Claude Code worker block on a single curl with no client-side sleep, so a
 * prompt typed in the website is picked up within a fraction of a second.
 */
app.get("/api/mcp-request/wait", (_req, res) => {
  const started = Date.now();
  let settled = false;
  const finish = (body: object) => {
    if (settled) return;
    settled = true;
    clearInterval(timer);
    res.json(body);
  };
  const check = () => {
    const next = mcpQueue.claimNext("external");
    if (next) return finish({ id: next.id, prompt: next.prompt, effort: next.effort, imagePath: next.imagePath });
    if (Date.now() - started > 50000) finish({ none: true });
  };
  const timer = setInterval(check, 400);
  check();
  // Client gave up — stop checking.
  _req.on("close", () => { settled = true; clearInterval(timer); });
});

/**
 * POST /api/mcp-request/:id/ack
 * The worker confirming, out loud, which request it is working on. The backend
 * claims a request before the worker even starts, so without this there is no
 * visible claim step in the Claude Code window — only a `mark_request_done` at
 * the end. Returns the prompt so the acknowledgement names what is being built.
 */
app.post("/api/mcp-request/:id/ack", (req, res) => {
  const reqObj = mcpQueue.get(req.params.id);
  if (!reqObj) return res.status(404).json({ error: "Unknown request id." });
  console.log(`[MCP] request #${reqObj.id} acknowledged by the worker: ${reqObj.prompt.slice(0, 60)}`);
  return res.json({
    ok: true,
    id: reqObj.id,
    prompt: reqObj.prompt,
    effort: reqObj.effort,
    status: reqObj.status,
    imagePath: reqObj.imagePath ?? null,
  });
});

/**
 * POST /api/mcp-request/:id/done    Body: { error? }
 * Marks a request fulfilled (after pushing the model) or failed. Called by
 * the MCP tool mark_request_done — from the auto worker's Claude session or a
 * manual one.
 */
app.post("/api/mcp-request/:id/done", (req, res) => {
  const { error } = req.body as { error?: string };
  const reqObj = mcpQueue.complete(req.params.id, error ? String(error) : undefined);
  if (!reqObj) return res.status(404).json({ error: "Unknown request id." });
  return res.json({ ok: true, status: reqObj.status });
});

/**
 * POST /api/mcp-request/:id/question   Body: { text, suggestions?, unit? }
 * The engine asks the user something while its run waits (ask.ts — today: the draft angle of
 * a plastic or cast part whose drawing does not state it). The question shows in the chat of
 * the tab that sent the request. Asking the same text again changes nothing, so the engine
 * can re-run its command while it waits.
 */
app.post("/api/mcp-request/:id/question", (req, res) => {
  const reqObj = mcpQueue.get(req.params.id);
  if (!reqObj) return res.status(404).json({ ok: false, error: "Unknown request id." });
  if (reqObj.status === "done" || reqObj.status === "error") return res.status(409).json({ ok: false, error: "the request is over" });
  const q = cleanQuestion(req.body);
  if (!q) return res.status(400).json({ ok: false, error: "Missing 'text' — the question." });
  const asked = mcpQueue.ask(reqObj.id, q)!;
  if (asked.created) {
    console.log(`[MCP] request #${reqObj.id} asks the user: ${q.text.slice(0, 140)}`);
    // (a run that waits for an answer is not working: the wait does not count against its time limit)
    mcpWorker.extendRun(reqObj.id, ASK_GIVE_UP_MS);
  }
  return res.json({ ok: true, created: asked.created, askedAt: asked.req.question!.askedAt, giveUpMin: Math.round(ASK_GIVE_UP_MS / 60_000) });
});

/**
 * GET /api/mcp-request/:id/answer?wait=100
 * Held open until the question is answered, the request ends, the wait (seconds) is over, or
 * nobody has answered for ASK_GIVE_UP_MS. `state`: answered · waiting · gave-up · closed · none.
 */
app.get("/api/mcp-request/:id/answer", (req, res) => {
  const id = req.params.id;
  const giveUpMin = Math.round(ASK_GIVE_UP_MS / 60_000);
  const started = Date.now();
  holdOpen(res, {
    check: () => {
      const s = askState(mcpQueue.get(id), Date.now());
      if (s.state === "answered") return { ok: true, state: "answered", answer: s.answer };
      if (s.state === "closed" || s.state === "none") return { ok: true, state: s.state };
      if (s.state === "gave-up") return { ok: true, state: "gave-up", giveUpMin };
      return null;
    },
    timeoutMs: Math.min(ASK_MAX_WAIT_S, Math.max(0, Number(req.query.wait) || 0)) * 1000,
    onTimeout: () => ({ ok: true, state: "waiting", waitedS: Math.round((Date.now() - started) / 1000), giveUpMin }),
  });
});

/**
 * POST /api/mcp-request/:id/answer   Body: { answer }
 * The user's answer, from the chat (typed, or one of the suggested buttons).
 */
app.post("/api/mcp-request/:id/answer", (req, res) => {
  const reqObj = mcpQueue.get(req.params.id);
  if (!reqObj) return res.status(404).json({ ok: false, error: "Unknown request id." });
  const answer = cleanAnswer(req.body);
  if (!answer) return res.status(400).json({ ok: false, error: "Missing 'answer'." });
  if (!mcpQueue.answer(reqObj.id, answer)) {
    return res.status(409).json({ ok: false, error: reqObj.question ? "This question is already answered." : "Nothing was asked." });
  }
  console.log(`[MCP] request #${reqObj.id}: the user answered "${answer}"`);
  return res.json({ ok: true, question: publicQuestion(reqObj.question, Date.now()) });
});

/**
 * GET /api/mcp-request/:id
 * The web app polls its own request to know when it's been fulfilled
 * (pending → claimed → done | error). `position` is its place in the pending
 * line while the worker is busy with something else.
 */
app.get("/api/mcp-request/:id", (req, res) => {
  const reqObj = mcpQueue.get(req.params.id);
  if (!reqObj) return res.status(404).json({ error: "Unknown request id." });
  return res.json(publicRequest(reqObj));
});

/**
 * POST /api/mcp-requests/cancel
 * The browser refreshed. Everything in flight belonged to the page that just
 * went away, so it is all abandoned: pending requests are dropped and the
 * running build is ended. Without this a run keeps going and pushes its model
 * into a freshly-cleared page, which is exactly what "refresh to start clean"
 * is meant to avoid.
 */
app.post("/api/mcp-requests/cancel", (req, res) => {
  const reason = String((req.body as { reason?: string })?.reason ?? "Cancelled — the browser was refreshed.");
  const cancelled = mcpQueue.cancelAll(reason);
  if (cancelled.length) {
    console.log(`[MCP] cancelled ${cancelled.length} in-flight request(s): ${cancelled.map((r) => `#${r.id}`).join(", ")}`);
  }
  mcpWorker.cancelCurrent("cancelled — the browser was refreshed");
  res.json({ ok: true, cancelled: cancelled.map((r) => r.id) });
});

/** GET /api/mcp-requests/status — queue counts plus the worker heartbeat. */
app.get("/api/mcp-requests/status", (_req, res) => {
  res.json({ ok: true, ...mcpQueue.counts(), worker: mcpWorker.status() });
});

/** GET /api/worker/status — the auto worker's heartbeat on its own. */
app.get("/api/worker/status", (_req, res) => {
  res.json({ ok: true, ...mcpWorker.status() });
});

/**
 * POST /api/worker/enabled   Body: { enabled: boolean }
 * Pause / resume automatic claiming at runtime — e.g. to drive a request by
 * hand from Claude Code without racing the worker for it.
 */
app.post("/api/worker/enabled", (req, res) => {
  const { enabled } = req.body as { enabled?: boolean };
  if (typeof enabled !== "boolean") return res.status(400).json({ error: "Body must be { enabled: boolean }." });
  mcpWorker.setEnabled(enabled);
  res.json({ ok: true, ...mcpWorker.status() });
});

/**
 * GET /api/export/parametric/status — is a CAD kernel available for the Parametric export?
 */
app.get("/api/export/parametric/status", (_req, res) => {
  const kernel = findCadKernel();
  res.json({ ok: true, available: !!kernel, kernel });
});

/**
 * POST /api/export/parametric
 * Body: { name, bodies: [{name, color, node}] | null, raws: {id: base64 STEP}, step: base64 STEP | null,
 *         format?: "partdesign" (default) | "part" }
 *
 * Rebuilds the model in the BNC CAD / FreeCAD kernel as sketch-driven features — a
 * PartDesign Body of Pad / Pocket / Revolution / Groove / Fillet … per body — with
 * every sketch fully constrained (0 degrees of freedom, checked by the kernel's own
 * solver), verifies it against the model's STEP, and returns { fcstd: base64, report }.
 */
app.post("/api/export/parametric", async (req, res) => {
  try {
    const inForce = activeStandards();
    const { fcstd, report } = await runParametricExport({ ...(req.body as ParametricRequest), standards: standardsForJob(inForce) });
    // (whether it is the team's own file or the default: the app says so only for a loaded one)
    if (report.standards && typeof report.standards === "object") (report.standards as Record<string, unknown>).source = inForce.source;
    if (!fcstd) {
      return res.status(422).json({ ok: false, error: (report.error as string | undefined) ?? "The model could not be converted.", report });
    }
    res.json({ ok: true, fcstd: fcstd.toString("base64"), report });
  } catch (e) {
    res.status(500).json({ ok: false, error: (e as Error).message });
  }
});

/**
 * The modelling standard a parametric model is written to — a team's "skill file" (standards.ts).
 *
 * GET    /api/standards   → { ok, standards, text }: the one in force (name, version, where it
 *                           came from, its rules, and what was wrong with the file), and its text.
 * POST   /api/standards   Body: { fileName, text } → makes that file the standard in force.
 *                           The answer lists every rule that was not understood (`problems`).
 * DELETE /api/standards   → back to the default shipped with the app.
 *
 * The standard in force is applied to every conversion (/api/export/parametric,
 * /api/import/step-script), and a loaded one is handed to the ARC engine with each request.
 */
const standardsView = () => {
  const { path: _where, ...s } = activeStandards();
  return s;
};

app.get("/api/standards", (_req, res) => {
  res.json({ ok: true, standards: standardsView(), text: activeStandardsText() });
});

app.post("/api/standards", (req, res) => {
  const { fileName, text } = req.body as { fileName?: string; text?: string };
  if (typeof text !== "string" || !text.trim()) return res.status(400).json({ ok: false, error: "The file is empty." });
  if (text.length > MAX_STANDARDS_BYTES) return res.status(400).json({ ok: false, error: "The file is larger than 200 KB — a standard is a page of rules and some prose." });
  try {
    loadStandards(String(fileName ?? "SKILL.md"), text);
    res.json({ ok: true, standards: standardsView() });
  } catch (e) {
    res.status(400).json({ ok: false, error: (e as Error).message });
  }
});

app.delete("/api/standards", (_req, res) => {
  try {
    resetStandards();
    res.json({ ok: true, standards: standardsView() });
  } catch (e) {
    res.status(500).json({ ok: false, error: (e as Error).message });
  }
});

/**
 * POST /api/import/step-script
 * Body: { name, step: base64 STEP }
 *
 * An imported STEP has no history, so nothing in it can be edited. This reads its features
 * back out of the solid (the same reading the Parametric export makes) and returns them as
 * the app's own model script, with the part's dimensions — heights, lengths, hole diameters,
 * pattern counts — declared as parameters: { script, report }. report.script_complete says
 * whether the script says the whole part; report.script_left_out lists what it could not.
 *
 * The script is built once with the app's own kernel before it is returned (script-check.ts):
 * only one that rebuilds into the part is offered as its editable form. Where the kernel
 * rebuilt facets as true arcs and the app cannot build that, the script with the outlines as
 * they are in the file is tried next. report.script_built says what the build came to.
 *
 * EVERY part comes back editable. What no feature could be read for is neither dropped nor
 * approximated: the script names the piece - box(w, d, h, "imported:<key>") - and the piece's
 * own STEP is kept in assets/imported-solids (imported-solids.ts), where whoever builds the
 * script finds it. report.script_fixed lists those pieces, report.script_parametric_pct says
 * how much of the part its parameters reach; `solids` in the answer are the keys the script names.
 */
app.post("/api/import/step-script", async (req, res) => {
  try {
    const { name, step } = req.body as { name?: string; step?: string };
    if (!step) return res.status(400).json({ ok: false, error: "No STEP data sent." });
    const inForce = activeStandards();
    const { report: full } = await runParametricExport({ name, bodies: null, raws: {}, step, only: "script", standards: standardsForJob(inForce) });
    const { script_as_drawn: asDrawn, script_solids: pieces, script_kept: keptWhole, ...report } = full as Record<string, unknown>;
    // On disk before a script is built or offered: a script that names a piece is nothing without it.
    // (Only the pieces of the script in hand: the part kept whole is megabytes, and needed only as the last resort.)
    const handed = (pieces && typeof pieces === "object" ? pieces : {}) as Record<string, unknown>;
    const keep = (script: string) =>
      saveImportedSolids(Object.fromEntries(solidKeysIn(script).filter((k) => k in handed).map((k) => [k, handed[k]])));
    if (report.standards && typeof report.standards === "object") (report.standards as Record<string, unknown>).source = inForce.source;
    if (report.ok !== true || typeof report.script !== "string") {
      return res.status(422).json({ ok: false, error: (report.error as string | undefined) ?? "This part could not be read as features.", report });
    }
    const candidates: Array<{ script: string; outlines: "arcs" | "as drawn" }> = [{ script: report.script, outlines: "arcs" }];
    if (typeof asDrawn === "string") candidates.push({ script: asDrawn, outlines: "as drawn" });
    const whole = Number(report.reference_volume_mm3);
    const share = typeof report.script_volume_pct === "number" ? report.script_volume_pct / 100 : 1;
    const size = Array.isArray(report.reference_bbox_mm) ? (report.reference_bbox_mm as number[]) : null;
    // A script that says the whole part must build to its volume (true arcs for facets move it by
    // the facets' sag, 0.5 % at the very most); one that leaves pieces out, to what is left.
    const complete = report.script_complete === true;
    let why = "";
    for (const c of candidates) {
      keep(c.script);
      const lost = missingSolids(c.script);
      if (lost.length) { why = `the geometry of ${lost.length === 1 ? "a piece" : `${lost.length} pieces`} the model keeps as it is was not handed over`; continue; }
      const built = await exclusive(() => buildScript(c.script));
      if (built.kind === "unavailable") {
        return res.json({ ok: true, script: c.script, solids: solidKeysIn(c.script), report: { ...report, script_built: null } });
      }
      // (a script that keeps pieces of the file as they are is held against the part's volume only: the extent
      //  of a kept piece is the file's own, and two kernels measure a free-form face's extent a millimetre apart)
      const keepsPieces = solidKeysIn(c.script).length > 0;
      const no = Number.isFinite(whole) && whole > 0
        ? differs(built, whole * share, complete && !keepsPieces ? size : null, complete ? 0.005 : 0.02)
        : built.kind === "built" ? null : built.reason;
      if (!no && built.kind === "built") {
        return res.json({
          ok: true,
          script: c.script,
          solids: solidKeysIn(c.script),
          report: {
            ...report,
            script: c.script,
            script_outlines: candidates.length > 1 ? c.outlines : undefined,
            script_built: { volume_mm3: built.volume, deviation_pct: whole > 0 ? Math.round(1e5 * Math.abs(built.volume - whole * share) / (whole * share)) / 1e3 : null },
          },
        });
      }
      why = no ?? why;
    }
    // The features do not rebuild into the part here. EVERY imported part is editable all the same: it is kept
    // whole - every solid exactly as in the file, its size the one parameter - which this kernel builds as it
    // builds the import itself. (Holes, cuts and bosses can still be added to it.)
    const kept = keptWhole as { script?: unknown; fixed?: unknown; params?: unknown } | undefined;
    if (kept && typeof kept.script === "string") keep(kept.script);
    if (kept && typeof kept.script === "string" && missingSolids(kept.script).length === 0) {
      const built = await exclusive(() => buildScript(kept.script as string));
      if (built.kind !== "failed") {
        return res.json({
          ok: true,
          script: kept.script,
          solids: solidKeysIn(kept.script),
          report: {
            ...report,
            script: kept.script,
            script_fixed: kept.fixed, script_params: kept.params, script_parametric_pct: 0,
            script_left_out: [], script_volume_pct: 100, script_checked: true, script_complete: true,
            script_features_not_rebuilt: why,
            script_built: built.kind === "built"
              ? { volume_mm3: built.volume, deviation_pct: whole > 0 ? Math.round(1e5 * Math.abs(built.volume - whole) / whole) / 1e3 : null }
              : null,
          },
        });
      }
      why = `${why}; and the part kept whole does not build either (${built.reason})`;
    }
    res.status(422).json({
      ok: false,
      error: `its features were read, but the app's kernel does not rebuild the part from them (${why})`,
      report: { ...report, script_built: false },
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: (e as Error).message });
  }
});

/**
 * GET /api/imported-solid/:key
 * The STEP of a piece a model script keeps exactly as it was imported - the geometry behind a
 * box(w, d, h, "imported:<key>") line (imported-solids.ts). Named by its content, so it never changes.
 */
app.get("/api/imported-solid/:key", (req, res) => {
  const file = importedSolidFile(req.params.key);
  if (!file) return res.status(404).json({ ok: false, error: "No piece of that name is kept here." });
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.sendFile(file);
});

/* ─── Recent Projects: the objects the user has downloaded (recent-projects.ts) ─────────────
 * The files in the folders the user keeps downloads in, and every download the app records,
 * each file once and under its object's name. Nothing in those folders is ever changed. */

const pngOf = (dataUrl: unknown): Buffer | null => {
  const m = typeof dataUrl === "string" ? /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl) : null;
  return m ? Buffer.from(m[1]!, "base64") : null;
};

/** GET /api/recent-projects — the list, newest first, with the state of each watched folder. */
app.get("/api/recent-projects", async (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...(await listRecentProjects()) });
  } catch (e) {
    res.status(500).json({ ok: false, error: (e as Error).message });
  }
});

/**
 * POST /api/recent-projects   Body: { fileName, base64, name?, script?, thumb? (PNG data URL) }
 * A download the app has just made: the file, the object's name, its picture and the script it
 * was built from.
 */
app.post("/api/recent-projects", (req, res) => {
  const { fileName, base64, name, script, thumb } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof fileName !== "string" || typeof base64 !== "string" || !base64) {
    return res.status(400).json({ ok: false, error: "fileName and base64 are required." });
  }
  try {
    const id = recordDownload({
      fileName, data: Buffer.from(base64, "base64"),
      name: typeof name === "string" ? name : null,
      script: typeof script === "string" ? script : null,
      thumb: pngOf(thumb),
    });
    if (!id) return res.status(400).json({ ok: false, error: "Not a model file." });
    return res.json({ ok: true, id });
  } catch (e) {
    return res.status(500).json({ ok: false, error: (e as Error).message });
  }
});

/** POST /api/recent-projects/folders   Body: { path } — watch a folder downloads are kept in. */
app.post("/api/recent-projects/folders", async (req, res) => {
  const error = await addRecentFolder(String((req.body as { path?: unknown } | undefined)?.path ?? ""));
  if (error) return res.status(400).json({ ok: false, error });
  return res.json({ ok: true });
});

/** DELETE /api/recent-projects/folders   Body: { path } — stop watching it (its files stay as they are). */
app.delete("/api/recent-projects/folders", (req, res) => {
  removeRecentFolder(String((req.body as { path?: unknown } | undefined)?.path ?? ""));
  res.json({ ok: true });
});

/** POST /api/recent-projects/restore — show again what was taken off the list. */
app.post("/api/recent-projects/restore", (_req, res) => {
  res.json({ ok: true, restored: restoreHidden() });
});

/** GET /api/recent-projects/:id/file — the file itself (to open it here, or to download it again). */
app.get("/api/recent-projects/:id/file", (req, res) => {
  const found = recentFile(req.params.id);
  if (!found) return res.status(404).json({ ok: false, error: "This file is no longer where it was." });
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(found.fileName)}`);
  return res.sendFile(found.file, { dotfiles: "allow" });
});

/** GET /api/recent-projects/:id/thumb — its picture. */
app.get("/api/recent-projects/:id/thumb", (req, res) => {
  const file = thumbFile(req.params.id);
  if (!file) return res.status(404).end();
  // (asked for with ?v=<when it was made>, so a new picture is a new address)
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  return res.sendFile(file);
});

/** PUT /api/recent-projects/:id/thumb   Body: { dataUrl } — a picture the app rendered of it. */
app.put("/api/recent-projects/:id/thumb", (req, res) => {
  const png = pngOf((req.body as { dataUrl?: unknown } | undefined)?.dataUrl);
  if (!png || !saveThumb(req.params.id, png)) return res.status(400).json({ ok: false, error: "No such entry, or not a PNG picture." });
  return res.json({ ok: true });
});

/** GET /api/recent-projects/:id/script — the script a recorded download was built from. */
app.get("/api/recent-projects/:id/script", (req, res) => {
  const script = recentScript(req.params.id);
  if (script === null) return res.status(404).json({ ok: false, error: "No script is kept with this entry." });
  res.setHeader("Cache-Control", "no-store");
  return res.json({ ok: true, script });
});

/** PATCH /api/recent-projects/:id   Body: { name } — the object's name ("" = back to the file's own). */
app.patch("/api/recent-projects/:id", (req, res) => {
  const name = (req.body as { name?: unknown } | undefined)?.name;
  if (!isProjectId(req.params.id) || typeof name !== "string" || !renameProject(req.params.id, name)) {
    return res.status(404).json({ ok: false, error: "No such entry." });
  }
  return res.json({ ok: true });
});

/** DELETE /api/recent-projects/:id — off the list (a file in a watched folder stays where it is). */
app.delete("/api/recent-projects/:id", (req, res) => {
  if (!removeProject(req.params.id)) return res.status(404).json({ ok: false, error: "No such entry." });
  return res.json({ ok: true });
});

const server = app.listen(PORT, () => {
  console.log(`CAD-as-Code backend  :${PORT}  provider=${provider.name}`);
  // Start claiming browser prompts only once we can accept the worker's own
  // callbacks (its MCP server pushes to /api/preview on this port).
  mcpWorker.start(mcpAdoptable);
});
// Node's default headersTimeout (60s) kills any connection that hasn't sent
// response headers by then. SSE routes flush headers immediately so they're
// unaffected, but plain non-streaming calls (e.g. the Image Generate tab's
// /api/generate call) stay completely silent until the whole generation
// finishes — image-based generation with the critique loop routinely takes
// well over a minute, so the default was truncating the response mid-body,
// surfacing as "Unexpected end of JSON input" on the client. requestTimeout
// must be raised alongside headersTimeout — Node requires it to be 0 or
// strictly greater than headersTimeout.
server.headersTimeout = 10 * 60_000;
server.requestTimeout = 10 * 60_000 + 1000;
// Node's default keepAliveTimeout (5s) is SHORTER than the frontend's MCP
// status poll interval (8s, see McpStatusBadge) and the Vite proxy's
// keep-alive agent (vite.config.ts). That mismatch means the "reusable"
// connection the proxy holds open is always already dead by the time the
// next poll fires, so every single poll silently opens a brand-new TCP
// connection instead of reusing one — each close leaves a TIME_WAIT socket.
// Over a long-running dev session (a browser tab left open for hours/days)
// this exhausts the ephemeral port range and makes brand-new connections —
// even to unrelated endpoints — hang or fail with "Failed to fetch". Setting
// this above the poll interval lets the keep-alive agent's reuse actually
// work. Must stay below headersTimeout (Node enforces this).
server.keepAliveTimeout = 65_000;
server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `\n[ERROR] Port ${PORT} is already in use.\n` +
      `Run: npm run dev   (predev script kills the port automatically)\n` +
      `Or manually: npx kill-port ${PORT}\n`,
    );
    process.exit(1);
  }
  throw err;
});

// Graceful shutdown — the first in this backend. Without it, Ctrl+C would
// orphan the headless Claude Code process the auto worker may be running
// (it would keep building against a backend that is gone). SSE clients hold
// the server open, hence the 2 s hard exit after asking nicely.
let shuttingDown = false;
const shutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[${signal}] shutting down — stopping ARC worker…`);
  void mcpWorker.stop().finally(() => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
