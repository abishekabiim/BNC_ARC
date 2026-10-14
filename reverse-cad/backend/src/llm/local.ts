import type { GenerateResult, LlmProvider, ReferenceImage, UploadedImage } from "./provider";
import { tryGenerators, KEYLESS_OBJECTS } from "../cad/generators/dispatch";
import { OllamaProvider, pickOllamaModel } from "./ollama";
import { MockProvider } from "./mock";
import { compileAndRender } from "../kernel/index";

/**
 * Local engine — KEYLESS provider. Needs NO API key and never incurs a charge.
 *
 * Resolution order:
 *   1. Procedural generators — instant, deterministic, for known objects
 *      (mug, drone, laptop, phone, chair, table, bottle, car, wrench, scooter).
 *   2. Local LLM via Ollama (if running) — generates ANY prompt on the user's
 *      own machine. This is what makes "create everything locally" possible.
 *   3. Built-in template + a note to install/run a local LLM (or use Cloud).
 *
 * All three paths are free; no outbound paid API call ever happens here.
 */
export class LocalProvider implements LlmProvider {
  readonly name = "local" as const;
  private readonly mock = new MockProvider();
  private ollama: OllamaProvider | null = null;

  /**
   * Lazily detect a usable local LLM. Caches only a SUCCESSFUL detection — a
   * transient probe failure is retried next time (never permanently disables
   * the local LLM for the session).
   */
  private async getOllama(): Promise<OllamaProvider | null> {
    if (this.ollama) return this.ollama;
    const model = await pickOllamaModel();
    if (model) this.ollama = new OllamaProvider(model);
    return this.ollama;
  }

  async generate(
    prompt: string,
    onProgress?: (msg: string) => void,
    images?: UploadedImage[],
    referenceImages?: ReferenceImage[],
    skipGenerators?: boolean,
    cadContext?: string,
  ): Promise<GenerateResult> {
    // 1. Fast deterministic generators (skip for /api/modify — it embeds old DSL).
    if (!skipGenerators) {
      const hit = await tryGenerators(prompt, onProgress);
      if (hit) {
        const result: GenerateResult = { code: hit.code, provider: "generator", model: hit.model, attempts: 0, codeLanguage: "dsl" };
        try {
          onProgress?.("Building geometry (OCCT)…");
          const buf = await compileAndRender(hit.code, "step");
          result.stepData = buf.toString("base64");
        } catch (err) {
          console.warn("[LocalProvider] geometry render failed:", (err as Error).message);
        }
        return result;
      }
    }

    // 2. Local LLM (Ollama) — handles arbitrary prompts, fully offline, no key.
    const ollama = await this.getOllama();
    if (ollama) {
      try {
        const result = await ollama.generate(prompt, onProgress, images, referenceImages, skipGenerators, cadContext);
        if (!result.stepData && result.code) {
          try {
            onProgress?.("Building geometry (OCCT)…");
            const buf = await compileAndRender(result.code, "step");
            result.stepData = buf.toString("base64");
          } catch (dslErr) {
            console.warn("[LocalProvider/ollama] geometry render failed:", (dslErr as Error).message);
          }
        }
        return result;
      } catch (err) {
        onProgress?.("Local LLM unavailable — using a template…");
        // fall through to template
      }
    }

    // 3. Template fallback (no local LLM running).
    onProgress?.("Local engine: using a template (no exact match)…");
    const fallback = await this.mock.generate(prompt, onProgress, undefined, undefined, skipGenerators, cadContext);
    const templateResult: GenerateResult = {
      ...fallback,
      provider: "local",
      model: "local-template",
      warning:
        "No generator matched and no local LLM is running. " +
        `Keyless generators cover: ${KEYLESS_OBJECTS.join(", ")}. ` +
        "To create ANY object locally with no key, run a local LLM " +
        "(install Ollama + 'ollama pull qwen2.5-coder'), or switch to Cloud in the engine badge.",
    };
    if (!templateResult.stepData && templateResult.code) {
      try {
        onProgress?.("Building geometry (OCCT)…");
        const buf = await compileAndRender(templateResult.code, "step");
        templateResult.stepData = buf.toString("base64");
      } catch (dslErr) {
        console.warn("[LocalProvider/template] geometry render failed:", (dslErr as Error).message);
      }
    }
    return templateResult;
  }
}
