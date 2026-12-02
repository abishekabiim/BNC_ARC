import { CQ_SPEC } from "../cadquery-spec";
import { DSL_SPEC } from "../dsl-spec";
import { validateDsl } from "../dsl-validator";
import { extractCode, extractPythonCode, type GenerateResult, type LlmProvider, type ReferenceImage } from "./provider";
import { sanitizeAiError } from "./ai-error";
import { callClaudeCli, type CliMessage } from "./claude-cli";
import { isSpecificRequest } from "../cad/generators/dispatch";
import { matchReferenceImages, findReferenceStepMatch } from "../reference-library";
import { analyzeReferenceGeometry, formatGeometrySummary } from "../step-geometry-analyzer";

/**
 * Anthropic Claude provider — primary production path.
 *
 * Extended thinking is enabled by default (budget_tokens = 10 000).
 * Temperature is omitted so the API uses its default (1), which is required
 * when thinking is active. MAX_ATTEMPTS is raised to 5 to give the model more
 * chances when geometry fails validation.
 *
 * Generation strategy:
 *   1. Visual research pre-call: asks Claude with web search to describe the
 *      real-world appearance, dimensions, and colors of the object. The result
 *      is injected into the generation prompt for accuracy. Non-fatal.
 *   2. Run a T=0 decomposition pre-call via decompose() to build a structured
 *      component manifest, then inject it into the user message via
 *      buildGenerationPrompt(). Falls back to the bare baseline prompt if
 *      decomposition is unavailable or returns null.
 *   3. Send the (possibly enriched) prompt to Claude with DSL_SPEC as the
 *      system prompt, extended thinking enabled.
 *   4. Validate the returned code through the DSL validator.
 *   5. If validation fails, feed the specific error back to Claude as a
 *      follow-up message and retry (up to MAX_ATTEMPTS total calls).
 *   6. If all attempts fail, throw with the last validation error so the
 *      caller (the Express route) can return a 502 with a helpful message.
 */

const MAX_ATTEMPTS = 5;
// Larger thinking + output budgets materially improve geometry quality on modern
// Claude models: more reasoning headroom for multi-part assemblies and enough
// output room that rich models (full internals + fillets) aren't truncated.
// With extended thinking, max_tokens covers thinking + output combined, so keep
// MAX_TOKENS well above THINKING_BUDGET to leave generous room for the DSL itself.
const THINKING_BUDGET = 20_000;
const MAX_TOKENS = 48_000;

// Extended thinking is only available on Claude 3.7+ and Claude 4 family.
// claude-3-7-*, claude-opus-4-*, claude-sonnet-4-*, claude-haiku-4-*, etc.
function supportsThinking(model: string): boolean {
  return /claude-(3-7|[4-9][\d-]|opus-4|sonnet-4|haiku-4)/.test(model);
}

// isSpecificRequest() moved to cad/generators/dispatch.ts so index.ts can gate
// the deterministic fast-path generators the same way for every LLM provider,
// not just Anthropic — see that module for the filler/category word lists.

type Role = "user" | "assistant";
type ContentPart =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };
interface Message {
  role: Role;
  content: string | ContentPart[];
}

/**
 * How the model is reached.
 *   "api" — POST api.anthropic.com on an ANTHROPIC_API_KEY (per-token billing)
 *   "cli" — spawn the Claude Code binary on the signed-in subscription
 * The model is the same either way; only what pays for it differs.
 */
export type Transport = "api" | "cli";

/** Shape both transports answer with. Only what the call sites below read. */
type ApiResponse = {
  content?: Array<{
    type: string;
    text?: string;
    content?: Array<{ type?: string; url?: string }>;
  }>;
};

export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic" as const;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly transport: Transport;

  constructor(apiKey: string, model?: string, transport: Transport = "api") {
    this.apiKey = apiKey;
    this.transport = transport;
    // The two transports do NOT share a model catalogue. The CLI resolves its
    // own, and an API-style id the subscription doesn't carry kills the whole
    // call ("It may not exist or you may not have access to it") — which is
    // what `claude-sonnet-4-5` does there today. So the CLI gets an alias,
    // which tracks whatever that tier currently is, and the API gets an id.
    this.model =
      model ||
      (transport === "cli"
        ? process.env.CLAUDE_CLI_MODEL || "sonnet"
        : process.env.LLM_MODEL || "claude-sonnet-4-6");
  }

  /**
   * One auxiliary model call, by whichever transport is active.
   *
   * Never throws: all four callers treat a failure as "skip this enrichment"
   * and carry on, so the failure is logged and reported as null rather than
   * taking down a generation that can still succeed without it.
   */
  private async post(
    body: Record<string, unknown>,
    opts: { beta?: string; webSearch?: boolean; maxTurns?: number } = {},
  ): Promise<ApiResponse | null> {
    if (this.transport === "cli") {
      try {
        return await callClaudeCli({
          system: typeof body.system === "string" ? body.system : undefined,
          messages: body.messages as CliMessage[],
          model: this.model,
          webSearch: opts.webSearch,
          maxTurns: opts.maxTurns,
        });
      } catch (err) {
        console.error(`[llm] CLI auxiliary call failed: ${(err as Error).message}`);
        return null;
      }
    }

    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-api-key": this.apiKey,
      "anthropic-version": "2023-06-01",
    };
    if (opts.beta) headers["anthropic-beta"] = opts.beta;

    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        console.error(`[llm] ${res.status} from the model API: ${detail.slice(0, 500)}`);
        return null;
      }
      return (await res.json()) as ApiResponse;
    } catch (err) {
      console.error(`[llm] model API call failed: ${(err as Error).message}`);
      return null;
    }
  }

  /** Text of every text block in a response. */
  private static textOf(data: ApiResponse | null): string {
    return (data?.content ?? [])
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("\n")
      .trim();
  }

  /**
   * Pre-generation visual research: asks Claude (with web search) to describe
   * the real-world appearance, dimensions, and structure of the requested object.
   * The description is injected into the generation prompt for accuracy.
   * Also returns which web sources the search actually cited, so the caller can
   * surface "which platform this came from" back to the user instead of the
   * research being an invisible black box. Non-fatal — returns empty on error.
   */
  private async visualResearch(prompt: string): Promise<{ description: string; sources: string[] }> {
    try {
      const data = await this.post(
        {
          model: this.model,
          max_tokens: 500,
          temperature: 0,
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }],
          system:
            "You are a research assistant for 3D CAD modeling. " +
            "Search the web for accurate real-world information about the requested object — check more than " +
            "one source when the first result looks thin, generic, or is a marketplace listing rather than an " +
            "authoritative one (manufacturer site, Wikipedia, a spec sheet) — and prefer the source that best " +
            "matches the specific object named, not just the general category. " +
            "Describe its shape, proportions, key structural parts, typical dimensions (mm), and colors/materials. " +
            "Be concise. Plain text only — no markdown, no bullet symbols, no headers.",
          messages: [
            {
              role: "user",
              content:
                `Search and describe the real-world appearance of: "${prompt}"\n\n` +
                "Include: overall shape and proportions, key structural parts and their arrangement, " +
                "typical real-world dimensions in millimetres, colors and materials of each major part, " +
                "and any distinctive geometric features. Concise plain text.",
            },
          ],
        },
        // The beta header is API-only; the CLI reaches search through its own
        // WebSearch tool, which `webSearch` turns on.
        { beta: "web-search-2025-03-05", webSearch: true, maxTurns: 6 },
      );

      if (!data) return { description: "", sources: [] };

      const description = AnthropicProvider.textOf(data);

      // web_search_tool_result blocks carry the actual pages the search visited
      // (see https://docs.anthropic.com/en/docs/build-with-claude/tool-use/web-search-tool)
      // — pull hostnames out so we can tell the user which site(s) actually
      // informed the dimensions/appearance, not just that "research happened".
      const sources = Array.from(new Set(
        (data.content ?? [])
          .filter((b) => b.type === "web_search_tool_result")
          .flatMap((b) => b.content ?? [])
          .map((r) => { try { return r.url ? new URL(r.url).hostname.replace(/^www\./, "") : ""; } catch { return ""; } })
          .filter(Boolean),
      )).slice(0, 3);

      return { description, sources };
    } catch {
      return { description: "", sources: [] };
    }
  }

  /**
   * Analyse ALL uploaded images (direct uploads and/or rasterized PDF pages) in a
   * SINGLE Claude vision call: identify the object, cross-reference every image/page,
   * and produce one consolidated part-by-part breakdown. Non-fatal — returns "" on error.
   */
  private async visionAnalysis(images: import("./provider").UploadedImage[], hint: string): Promise<{ description: string; objectName: string }> {
    try {
      const labelList = images.map((img, i) => img.label || `image ${i + 1}`).join(", ");
      const multi = images.length > 1;
      // Text (the task/rules) FIRST, images LAST — Claude reads what it needs
      // to look for before seeing the reference, rather than forming an
      // impression of the image with no task context yet.
      const analysisPrompt =
          (hint ? `Context: "${hint}"\n\n` : "") +
          (multi
            ? `You are given ${images.length} images, in this order: ${labelList}. They may be multiple photos of ` +
              "the same object from different angles, and/or pages from a scanned technical drawing/document — use " +
              "the labels only as hints about source order/grouping, not as ground truth measurements.\n\n" +
              "You are a CAD geometry expert. Cross-reference ALL images together and produce ONE CONSOLIDATED " +
              "PART-BY-PART breakdown for 3D modeling, resolving any conflicts between images by preferring the " +
              "clearest/most-dimensioned view. Do not repeat the same part twice just because it appears in multiple " +
              "images — merge duplicate observations into a single PART line with the best available data.\n\n"
            : "You are a CAD geometry expert. Analyze this image and produce a PART-BY-PART breakdown for 3D modeling.\n\n") +
          "IF this single image is an engineering drawing SHEET laid out with multiple panels — e.g. a front " +
          "view, a side/section view, a circular view with dimension leaders, AND a 3D isometric render, arranged " +
          "together on one sheet with a title block — those panels are DIFFERENT VIEWS OF THE SAME SINGLE PART, " +
          "not separate objects. Cross-reference all panels exactly as you would multiple separate uploaded " +
          "images (resolve conflicts by preferring the most-dimensioned view) and produce ONE consolidated part " +
          "list describing that ONE part. NEVER position, duplicate, or union multiple panels' shapes side by " +
          "side as if they were distinct physical objects — e.g. do not turn a front-view circle and an " +
          "isometric-render circle of the same wheel into two separate wheel discs.\n\n" +
          "IF the image is a technical/engineering drawing (dimension lines, section views, hatching, a title " +
          "block, or callouts like a datasheet) rather than a photo of an assembled object: treat every labeled " +
          "dimension and callout as a REQUIRED feature. List each distinct feature separately with its exact " +
          "value from the drawing — through-holes, bores, counterbores/recesses, protruding bosses, bolt-hole " +
          "patterns (with count and radius from center), fillets, chamfers. Do NOT collapse a dimensioned part " +
          "into one generic shape — e.g. a wheel with a hub recess, a center mounting boss, an axle bore, and " +
          "4 bolt holes must produce 5+ PART/FEATURE lines, not just one 'wheel: cylinder' line.\n\n" +
          "For each visible part or feature, write one line:\n" +
          "PART <name> | SHAPE <box|cylinder|sphere|revolve> | SIZE <w×d×h mm or h×r mm> | COLOR <#hex> | POSITION <description relative to ground or to the part's own center>\n\n" +
          "Rules:\n" +
          "- Start with the largest/most dominant shapes, then list nested/child features (recesses, bosses, holes) that cut or add to them\n" +
          "- Use box for rectangular/plate-like parts (frame tubes, battery, seat, body panels)\n" +
          "- Use cylinder for wheels, bosses, bores, headlights, circular elements\n" +
          "- Estimate real-world mm dimensions carefully — wheelbase, wheel diameter, seat length, etc. — but " +
          "prefer an exact labeled dimension from the drawing over an estimate whenever one is given\n" +
          "- Include the dominant accent color as #hex (e.g. frame color, body color)\n" +
          "- A wheel that is itself the subject of a dimensioned drawing (not a vehicle's peripheral wheel): " +
          "specify diameter and width for the main disc, PLUS a separate line for every recess, boss, bore, and " +
          "bolt hole shown in the drawing\n" +
          "- Frame: if tubular, describe as individual box members forming the outline\n\n" +
          "After the PART list, add one line:\n" +
          "OVERALL: wheelbase Xmm, total height Ymm, total width Zmm\n\n" +
          "Plain text only. No markdown.";

      const content: ContentPart[] = [
        { type: "text", text: analysisPrompt },
        ...images.map((img) => ({
          type: "image" as const,
          source: { type: "base64" as const, media_type: img.mimeType, data: img.base64 },
        })),
      ];

      const data = await this.post(
        {
          model: this.model,
          max_tokens: 1200,
          temperature: 0,
          messages: [{ role: "user", content }],
        },
        // Each image is a file the CLI has to Read before it can answer, so
        // allow a turn per image plus one to write the breakdown.
        { maxTurns: images.length + 3 },
      );
      if (!data) return { description: "", objectName: hint };
      const text = AnthropicProvider.textOf(data);
      // First line is typically "1. Object name: ..."
      const nameLine = text.split("\n")[0] ?? "";
      const objectName = nameLine.replace(/^1\.\s*(object\s*name\s*:?\s*)?/i, "").trim() || hint;
      return { description: text, objectName };
    } catch {
      return { description: "", objectName: hint };
    }
  }

  /**
   * Classify the reference photo as a toothed timing/synchronous belt pulley
   * (vs. a smooth flat pulley, V-belt sheave, or meshing gear) and pull out
   * its numeric dimensions. Vision-grounded — re-sends the actual image(s)
   * rather than reasoning from visionAnalysis()'s prose summary, because a
   * flange is easy for that summary to compress into "a pulley with a rim"
   * with no diameter of its own, silently losing the one feature this fast
   * path exists to get right (see buildTimingPulleyParams doc comment: a
   * missing flangeDiameter renders as no flange at all). The part list is
   * still passed as supporting context, not as the sole source of truth.
   * Returns null when this isn't a timing pulley or dimensions can't be
   * determined, so the caller falls through to normal freehand generation.
   */
  private async detectTimingPulley(
    partList: string,
    images: import("./provider").UploadedImage[],
  ): Promise<{
    outerDiameter: number; width: number; teethCount: number; boreDiameter: number;
    flangeDiameter?: number; flangeThickness?: number;
  } | null> {
    try {
      const content: ContentPart[] = [
        {
          type: "text",
          text:
            "You are a CAD metrologist. Look directly at the image(s) — do not rely only on the summary below — " +
            "and determine whether this object is a TOOTHED TIMING/SYNCHRONOUS BELT PULLEY (a cylinder with " +
            "evenly-spaced teeth around its circumference for meeting a toothed belt) — NOT a smooth flat pulley, " +
            "NOT a V-belt/grooved sheave, NOT a gear meshing with another gear.\n\n" +
            `Supporting part-list summary (may be incomplete, verify against the image):\n${partList}\n\n` +
            "If it IS a timing pulley, measure it by comparing proportions visible in the image (e.g. \"the flange " +
            "looks about 1.4x the tooth-tip diameter\", \"the flange thickness looks about half the toothed " +
            "width\") rather than guessing absolute millimeters out of context, then scale those ratios onto a " +
            "reasonable real-world size for the object shown.\n\n" +
            "CRITICAL — flange check: look at BOTH ends of the pulley along its axis. Many timing pulleys have a " +
            "wider circular flange (a disc that sticks out past the tooth tips, to keep the belt from sliding " +
            "off) on one or both ends. If ANY flange is visible, you MUST set flangeDiameter/flangeThickness — " +
            "do not omit or null them just because the summary above didn't call it out separately.\n\n" +
            "Respond with ONLY a JSON object:\n" +
            '{"isTimingPulley": boolean, "outerDiameter": number, "width": number, "teethCount": number, ' +
            '"boreDiameter": number, "flangeDiameter": number|null, "flangeThickness": number|null}\n' +
            "width = the AXIAL width of the toothed section only (exclude any flange). If a dimension isn't " +
            "explicitly given, make a reasonable estimate from the image rather than omitting it. " +
            "flangeDiameter/flangeThickness are null ONLY if you're confident no flange is visible on either end.",
        },
        ...images.map((img) => ({
          type: "image" as const,
          source: { type: "base64" as const, media_type: img.mimeType, data: img.base64 },
        })),
      ];

      const data = await this.post(
        {
          model: this.model,
          max_tokens: 400,
          temperature: 0,
          messages: [{ role: "user", content }],
        },
        { maxTurns: images.length + 3 },
      );
      if (!data) return null;
      const text = AnthropicProvider.textOf(data);
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;
      const parsed = JSON.parse(jsonMatch[0]) as {
        isTimingPulley?: boolean; outerDiameter?: number; width?: number; teethCount?: number;
        boreDiameter?: number; flangeDiameter?: number | null; flangeThickness?: number | null;
      };
      if (!parsed.isTimingPulley || !parsed.outerDiameter || !parsed.width || !parsed.teethCount || !parsed.boreDiameter) {
        return null;
      }
      return {
        outerDiameter: parsed.outerDiameter,
        width: parsed.width,
        teethCount: parsed.teethCount,
        boreDiameter: parsed.boreDiameter,
        flangeDiameter: parsed.flangeDiameter ?? undefined,
        flangeThickness: parsed.flangeThickness ?? undefined,
      };
    } catch {
      return null;
    }
  }

  async generate(
    prompt: string,
    onProgress?: (msg: string) => void,
    images?: import("./provider").UploadedImage[],
    referenceImages?: import("./provider").ReferenceImage[],
    skipGenerators?: boolean,
    cadContext?: string,
    isRepairCall?: boolean,
    language: "dsl" | "python" = "dsl",
  ): Promise<GenerateResult> {
    // Only an in-place edit of a pre-existing CadQuery model asks for python
    // (see the interface doc). Everything else — every new model — is DSL.
    const isPy = language === "python";
    const hasImages = (images?.length ?? 0) > 0;
    // Mutable — the image branch below appends local assets/references/ matches
    // once the object is identified from the photo (see "local reference-folder
    // check" below). Text-only prompts already get folder matches from index.ts
    // via the `referenceImages` param itself, keyed on the typed prompt text.
    let allRefImages: ReferenceImage[] = referenceImages ? [...referenceImages] : [];
    let textContent = `Create a 3D model: ${prompt}`;
    let searchSubject = prompt;
    // Populated by the local assets/references/ match (image branch) and by
    // visualResearch()'s cited web sources — surfaced in the final result so
    // the caller can tell the user what actually informed this generation.
    let localMatchNote = "";
    const webSources: string[] = [];

    // Step 0: Vision analysis — extract one consolidated part list from all images/pages
    let visionPartList = "";
    if (hasImages) {
      onProgress?.(images!.length > 1 ? `Analyzing ${images!.length} images…` : "Analyzing image…");
      const { description, objectName } = await this.visionAnalysis(images!, prompt);
      if (description) {
        visionPartList = description;
        searchSubject = objectName || prompt;
      }
    }

    // Fast path: known-object generators — deterministic, always correct silhouette.
    // These fire ONLY for a bare, generic, text-only request ("a drone", "a chair").
    // Skipped when:
    //   • skipGenerators — modify requests embed the old DSL (keywords would re-trigger)
    //   • hasImages — the user uploaded specific reference(s) to model, not a canned one
    //   • isSpecificRequest — a brand/model/descriptor ("DJI Avata 2 drone", "racing
    //     drone", "gaming laptop") must be web-researched, not replaced by a generic model
    const combinedText = `${prompt} ${searchSubject}`;
    const useGenerators = !skipGenerators && !hasImages && !isSpecificRequest(prompt);
    if (useGenerators) {
    const { isBNCChallenger, generateBNCChallengerDsl } = await import("../cad/generators/bnc-challenger-generator.js");
    if (isBNCChallenger(combinedText)) {
      onProgress?.("Generating BNC Challenger…");
      const dsl = generateBNCChallengerDsl();
      if (validateDsl(dsl).ok) {
        return { code: dsl, model: this.model, provider: "anthropic", attempts: 0, codeLanguage: "dsl" };
      }
    }

    // Fast path: deterministic quadcopter — the LLM mismodels drones (giant
    // disc props, hollow empty shell), so a correctly-proportioned procedural
    // model with real internals is a strict improvement.
    const { isDrone, generateDroneDsl } = await import("../cad/generators/drone-generator.js");
    if (isDrone(combinedText)) {
      onProgress?.("Generating drone…");
      const dsl = generateDroneDsl();
      if (validateDsl(dsl).ok) {
        return { code: dsl, provider: "generator", model: "procedural-drone", attempts: 0, codeLanguage: "dsl" };
      }
    }

    // Fast path: deterministic laptop — the LLM models the keyboard as a flat
    // black rectangle with no keys. The procedural model has a real key grid.
    const { isLaptop, generateLaptopDsl } = await import("../cad/generators/laptop-generator.js");
    if (isLaptop(combinedText)) {
      onProgress?.("Generating laptop…");
      const dsl = generateLaptopDsl();
      if (validateDsl(dsl).ok) {
        return { code: dsl, provider: "generator", model: "procedural-laptop", attempts: 0, codeLanguage: "dsl" };
      }
    }

    // More deterministic generators — each a strict improvement over the LLM's
    // attempt for that object. Order: most specific keyword wins first.
    const procedural: Array<{
      detect: (t: string) => boolean;
      gen: () => string;
      label: string;
      model: string;
    }> = [
      {
        detect: (await import("../cad/generators/phone-generator.js")).isPhone,
        gen: (await import("../cad/generators/phone-generator.js")).generatePhoneDsl,
        label: "phone", model: "procedural-phone",
      },
      {
        detect: (await import("../cad/generators/chair-generator.js")).isChair,
        gen: (await import("../cad/generators/chair-generator.js")).generateChairDsl,
        label: "chair", model: "procedural-chair",
      },
      {
        detect: (await import("../cad/generators/table-generator.js")).isTable,
        gen: (await import("../cad/generators/table-generator.js")).generateTableDsl,
        label: "table", model: "procedural-table",
      },
      {
        detect: (await import("../cad/generators/bottle-generator.js")).isBottle,
        gen: (await import("../cad/generators/bottle-generator.js")).generateBottleDsl,
        label: "bottle", model: "procedural-bottle",
      },
      {
        detect: (await import("../cad/generators/car-generator.js")).isCar,
        gen: (await import("../cad/generators/car-generator.js")).generateCarDsl,
        label: "car", model: "procedural-car",
      },
      {
        detect: (await import("../cad/generators/wrench-generator.js")).isWrench,
        gen: (await import("../cad/generators/wrench-generator.js")).generateWrenchDsl,
        label: "wrench", model: "procedural-wrench",
      },
      {
        detect: (await import("../cad/generators/mug-generator.js")).isMug,
        gen: (await import("../cad/generators/mug-generator.js")).generateMugDsl,
        label: "mug", model: "procedural-mug",
      },
    ];
    for (const { detect, gen, label, model } of procedural) {
      if (detect(combinedText)) {
        onProgress?.(`Generating ${label}…`);
        const dsl = gen();
        if (validateDsl(dsl).ok) {
          return { code: dsl, provider: "generator", model, attempts: 0, codeLanguage: "dsl" };
        }
      }
    }
    } // end if (useGenerators)

    // Step 1+2: Visual research (web lookup) and decomposition.
    // Text-only mode: both are independent — run them in parallel to save round-trip time.
    // Image mode: only visual research is needed (no decompose).
    onProgress?.("Researching reference…");

    if (!hasImages) {
      let visualRef = "";
      try {
        const { decompose: decomposeFn, buildGenerationPrompt } = await import("../cad/decomposition/index.js");

        // Kick off both concurrently
        const [research, manifest] = await Promise.all([
          this.visualResearch(searchSubject),
          decomposeFn(prompt).catch(() => null),
        ]);
        visualRef = research.description;
        webSources.push(...research.sources);

        onProgress?.("Thinking…");

        if (manifest?.generatorRequired && manifest.objectType === "gear") {
          const { extractGearParams, generateGearDsl } = await import("../cad/generators/gear-generator.js");
          const dsl = generateGearDsl(extractGearParams(manifest, prompt));
          if (validateDsl(dsl).ok) return { code: dsl, provider: "generator", model: "procedural-gear", attempts: 0, codeLanguage: "dsl" };
        }
        if (manifest?.generatorRequired && manifest.objectType === "bearing") {
          const { extractBearingParams, generateBearingDsl } = await import("../cad/generators/bearing-generator.js");
          const dsl = generateBearingDsl(extractBearingParams(manifest, prompt));
          if (validateDsl(dsl).ok) return { code: dsl, provider: "generator", model: "procedural-bearing", attempts: 0, codeLanguage: "dsl" };
        }
        if (manifest?.generatorRequired && manifest.objectType === "pulley") {
          const { extractPulleyParams, generatePulleyDsl } = await import("../cad/generators/pulley-generator.js");
          const dsl = generatePulleyDsl(extractPulleyParams(manifest, prompt));
          if (validateDsl(dsl).ok) return { code: dsl, provider: "generator", model: "procedural-pulley", attempts: 0, codeLanguage: "dsl" };
        }

        textContent = buildGenerationPrompt(prompt, manifest);
      } catch {
        // Non-fatal
      }

      if (visualRef) {
        textContent +=
          "\n\n--- Real-World Reference ---\n" + visualRef +
          "\n--- End Reference ---\n\nUse the above reference to ensure accurate proportions, part colors, and structural details.";
      }
    } else {
      // Local reference-folder check — same assets/references/ folder-first
      // grounding already used for text prompts (see reference-library.ts),
      // now keyed on the vision-identified object name (searchSubject) rather
      // than the raw instruction text, which never names the object for image
      // uploads. Runs first; visualResearch() below (Claude's own web search)
      // is the "online" fallback and still runs regardless as a supplement —
      // it's cheap and having both a real curated reference AND fresh web
      // context never hurts.
      const localRefImages = await matchReferenceImages(searchSubject);
      if (localRefImages.length > 0) {
        onProgress?.(`Found local reference: ${localRefImages[0]!.category}`);
        localMatchNote = `local reference: ${localRefImages[0]!.category}`;
        allRefImages = [...allRefImages, ...localRefImages];
      }
      const localStepMatch = await findReferenceStepMatch(searchSubject);
      if (localStepMatch) {
        const geom = await analyzeReferenceGeometry(localStepMatch.filePath);
        if (geom) {
          const geomText = formatGeometrySummary(localStepMatch.category, geom);
          cadContext = cadContext ? `${cadContext}\n\n${geomText}` : geomText;
        }
      }

      // Deterministic fast-path: a toothed timing-belt pulley is common enough,
      // and freehand LLM generation unreliable enough for it (teeth collapsing to
      // rods, duplicated flanges across repeat attempts on the identical photo
      // — see pulley-generator.ts's generateTimingPulleyDsl doc comment), that
      // it's worth checking for before falling through to freehand generation.
      // Restricted to a SINGLE reference image: the Image Generate tab's
      // "verify and correct" flow sends 7 images (1 real photo + 6 rendered
      // views of the model already built from it) — re-running this fast path
      // there just re-extracts fresh (still approximate) dimensions from a
      // more confusing mixed-image set and regenerates from scratch, silently
      // discarding whatever the previous attempt got right instead of
      // actually comparing and correcting it. Multi-image requests fall
      // through to real LLM reasoning below, which can actually look at the
      // reference vs. the renders and fix specific mismatches.
      if (visionPartList && images?.length === 1) {
        const timingParams = await this.detectTimingPulley(visionPartList, images!);
        if (timingParams) {
          onProgress?.("Generating timing pulley…");
          const { buildTimingPulleyParams, generatePulleyDsl } = await import("../cad/generators/pulley-generator.js");
          const dsl = generatePulleyDsl(buildTimingPulleyParams(timingParams));
          if (validateDsl(dsl).ok) {
            return { code: dsl, provider: "generator", model: "procedural-timing-pulley", attempts: 0, codeLanguage: "dsl" };
          }
        }
      }
      // Image-based generation: visual research only (decompose not used for image prompts)
      const research = await this.visualResearch(searchSubject);
      const visualRef = research.description;
      webSources.push(...research.sources);
      onProgress?.("Thinking…");
      textContent =
        `Create a 3D CAD model: ${prompt || searchSubject}\n\n` +
        (visionPartList
          ? `--- Extracted Part List (from reference image) ---\n${visionPartList}\n--- End Part List ---\n\n`
          : "") +
        (visualRef
          ? `--- Real-World Dimensions (web research) ---\n${visualRef}\n--- End Dimensions ---\n\n`
          : "") +
        `STRICT GENERATION RULES (image-based):\n` +
        `1. You can see the reference image(s) — match them exactly using the CAD DSL, using the most ` +
        `detailed/clearest view for parts that appear in more than one image. If a single image is a drawing ` +
        `SHEET with multiple panels (front view, section view, isometric render, etc.), those panels are ` +
        `different views of ONE part — model exactly ONE object reconciling all panels, never one object per panel.\n` +
        (allRefImages.length > 0
          ? `1b. The FIRST image(s) above (labelled "uploaded photo") are what the user actually wants modeled — ` +
            `they are the target. Any images AFTER a "supplementary library reference" marker are just example ` +
            `photos of the same general category, included only to help you judge realistic proportions/details. ` +
            `Do NOT model the supplementary reference images instead of, or blended with, the uploaded photo — ` +
            `build the object the user actually uploaded, using the supplementary images only as a sanity check ` +
            `on scale and typical construction.\n`
          : "") +
        `2. Reproduce EVERY line from the part list above as its own feature — every recess as a .cut(), every ` +
        `boss/protrusion as a .union() or extrude from an offset workplane, every bolt-hole pattern as a loop of ` +
        `.cut() operations at the given count/radius/angle. Never collapse several listed features into one ` +
        `primitive shape — if the part list has 5 lines, your code must have 5 corresponding operations.\n` +
        `3. Use the SIZE and dimension values from the part list above exactly — they were read directly off the ` +
        `drawing/image. Use loft(), revolve() and sweep() for realistic curved shapes — never a stack of boxes.\n` +
        `4. IF this is a WHEELED VEHICLE, first decide which construction below actually matches what's visible ` +
        `— an open tube frame you can see through, or a solid sheet-metal shell — and follow ONLY that one. ` +
        `Using the wrong one is the single most common failure mode (a car rendered as a plain box).\n` +
        `   4a. OPEN-FRAME (bicycle, motorcycle, drone, scooter — a visible tube/strut frame with a separate ` +
        `seat/battery/body sitting on/in it):\n` +
        `       - Generate every visible part: both wheels, frame, body/battery, seat, headlight, handlebar, forks, mirrors.\n` +
        `       - WHEELS: NEVER a plain flat cylinder disc — a real wheel has a hub, spokes, a rim, and a tire, all ` +
        `visible as distinct radial structure, not a solid disc. Build it as tire (torus: circle revolve 360° at ` +
        `radius-from-axis = rim radius) + rim (thin ring: two concentric circles extruded, larger cut smaller) + ` +
        `hub (small cylinder at the axle) + spokes (a circular pattern of thin cylinders/bars from hub to rim, ` +
        `6-32 of them depending on how many are visible) — union them all into one wheel, then rotate/translate ` +
        `into place. A drone's wheel-less rotors are the only exception to "every wheel needs spokes".\n` +
        `       - FRAME: for a BICYCLE specifically, first check whether the reference shows a rigid diamond ` +
        `frame (chainstay/seatstay welded straight to the frame, no visible pivot) or a FULL-SUSPENSION frame ` +
        `(a visible pivot bolt/linkage where the rear triangle meets the front triangle, plus a rear shock ` +
        `absorber tube running diagonally between them). For full-suspension: build the FRONT triangle (head ` +
        `tube, top tube, down tube, seat tube) as one union, the REAR triangle (chainstay + seatstay) as a ` +
        `SEPARATE union, and connect them with a short pivot cylinder AND a visible shock tube — do not weld ` +
        `the rear triangle directly onto the seat tube as if it were a rigid hardtail when the photo shows a ` +
        `shock and linkage. For other open-frame vehicles: individual tubes (thin boxes or cylinders) forming ` +
        `a structural loop in XZ plane, centered at Y=0, no left/right pairs — frame is a 2D loop extruded along Y.\n` +
        `       - BODY: one solid box/lofted body at Y=0 filling the frame interior (motorcycle/scooter/drone only — a bicycle has no body panel).\n` +
        `       - Frame members must REACH the wheels: if wheel is at X=550, the frame bottom rail must span to at least X=±480.\n` +
        `       - Side view silhouette check for a bicycle: two full wheels each showing visible spokes, a ` +
        `triangulated frame (not a flat rectangle), a fork connecting the front wheel to the head tube, a ` +
        `saddle, and handlebars — every one of those five must be independently identifiable in the render, ` +
        `not merged into an abstract stick figure.\n` +
        `   4b. UNIBODY (car, SUV, van, truck, bus — a continuous painted shell, NO external tube frame visible):\n` +
        `       - NEVER build the body as a plain box, or a box with only edge fillets/chamfers — a real car body ` +
        `has continuously curved surfaces (sloped hood, raked windshield, tapering roofline, flared rear haunches) ` +
        `that one extruded rectangle cannot represent no matter how it's filleted. If your code's tallest, ` +
        `widest shape is a single box/extrude for the whole body, you have built the wrong thing — restart the body.\n` +
        `       - Build the body by drawing its SIDE SILHOUETTE as one closed xz sketch (nose, hood, raked ` +
        `windscreen, roofline, rear haunch, tail — read off the reference image) and LOFTING it across the ` +
        `vehicle width. extrude() must NOT be used: it builds side walls with no end caps, so the body comes ` +
        `out a see-through trough:\n` +
        "```\n" +
        "sk = sketch(\"xz\", -W / 2)\n" +
        "sk.line(-2050, 120, 1850, 120)        // ONE closed loop: every segment's end point must be\n" +
        "sk.arc(1650, 300, 200, 0, 90)         // exactly the next one's start, and the last returns\n" +
        "sk.line(1650, 500, 650, 560)          // to the first. Use cardinal arc angles (0/90/180/270)\n" +
        "// … the rest of the silhouette …     // so arc endpoints land on the adjoining line endpoints.\n" +
        "sk2 = sketch(\"xz\", W / 2)             // the SAME profile on the far side\n" +
        "// … repeat the identical segments …\n" +
        "body = loft(sk, sk2)\n" +
        "body = fillet(body, 60)\n" +
        "```\n" +
        `       For a body that genuinely tapers in plan (a boat hull, a wing), loft through 3+ parallel ` +
        `profiles instead — loft(sk1, sk2, sk3) — each sketch() given its own plane offset. The point either ` +
        `way is a SINGLE smooth shell, not a box and not a stack of boxes.\n` +
        `       - GREENHOUSE (windshield + side windows + roof): subtract() a second, smaller loft (the cabin ` +
        `volume, tapered inward above the beltline) from the TOP of the body. Windows are a real subtract() ` +
        `that removes material down to the glass plane — never leave them as flat uncut 2D sketch lines drawn ` +
        `on the surface; that reads as scratches, not glazing.\n` +
        `       - WHEEL ARCHES: BEFORE placing each wheel, subtract() a partial cylinder (radius = wheel radius + ` +
        `30-50mm clearance) into the lower body at that wheel's position, so the body has a visible curved recess ` +
        `— a flat-sided body with wheels merely touching its bottom face is wrong.\n` +
        `       - WHEELS: a tire cylinder plus a smaller inset rim cylinder (different color), one at each of the ` +
        `4 corners, positioned to sit inside the wheel-arch cuts above.\n` +
        `       - FRONT/REAR DETAIL: grille, headlights, taillights and bumper are distinct smaller shapes ` +
        `cut/unioned onto the front and rear faces — do not fold them into the main body silhouette or skip them.\n` +
        `       - Side view silhouette check: a continuously curved outline (not a rectangle), a greenhouse that ` +
        `narrows above the beltline, and visible wheel-arch cutouts at all 4 corners.\n` +
        `5. IF this is a single mechanical part or engineering drawing (not a vehicle assembly): build the main ` +
        `body first, then apply every recess/bore/boss/hole feature from the part list on top of it in the order ` +
        `they'd be machined — do not stop after the outer silhouette.\n` +
        `   - PREFER placing a recess and a protruding boss/hub on OPPOSITE faces of the part (recess cut from ` +
        `one face, boss extruded from the other) when the drawing shows them on a shaft/hub-style part — this ` +
        `makes them geometrically independent so neither can accidentally hide inside the other.\n` +
        `   - If a boss/protrusion MUST sit inside a recess on the same face (drawing clearly shows this), it is ` +
        `only visible when its extrude height, measured from the recess floor, is GREATER than the recess depth ` +
        `— i.e. (boss extrude height) > (recess depth), so the boss top clears the recess opening. Before ` +
        `finalizing, check this arithmetic explicitly; if the drawing's numbers don't clear it, the boss is ` +
        `meant to protrude further than the recess is deep — re-read the section view rather than guessing.\n` +
        `6. IF this is a gear, pulley, sprocket, or timing-belt wheel with teeth around its circumference: ` +
        `build the teeth as an explicit circular pattern of individual tooth shapes — NEVER approximate teeth ` +
        `as a ring of thin rods, dots, or holes with visible gaps of bare cylinder between them (that reads as ` +
        `a bobbin/birdcage, not a toothed wheel — a real timing/gear tooth ring has almost no flat cylinder ` +
        `showing between teeth). Use this pattern:\n` +
        "```\n" +
        "base = cylinder(width, pitchRadius)\n" +
        "// CRITICAL: toothWidth must be wide enough that adjacent teeth's bases touch/overlap — a tooth\n" +
        "// narrower than this leaves a visible gap of bare `base` cylinder between every tooth. Compute\n" +
        "// the minimum here rather than guessing a width; only go WIDER than this if the part list\n" +
        "// explicitly gives a larger tooth width.\n" +
        "minToothWidth = 2 * pitchRadius * Math.tan(Math.PI / numTeeth) * 1.15  // 15% overlap margin\n" +
        "toothWidth = Math.max(toothWidth, minToothWidth)\n" +
        "tooth = box(toothHeight, toothWidth, width)   // X = radial, Y = tangential, Z = along the axis\n" +
        "tooth = translate(tooth, pitchRadius + toothHeight / 2, 0, 0)   // radially out BEFORE patterning\n" +
        "teeth = circularPattern(tooth, numTeeth)\n" +
        "gear = union(base, teeth)\n" +
        "```\n" +
        `   circularPattern copies the shape around Z, so the tooth MUST be translated radially away from ` +
        `the origin first — without that every copy lands on top of the others at the centre.\n` +
        `   Take numTeeth from an explicit count in the part list if given; otherwise pick a count (commonly ` +
        `16-30 for small timing pulleys) that matches the described tooth spacing. The minToothWidth line ` +
        `above is not optional — skipping it is exactly what produces the wrong "rods on a drum" look. The ` +
        `smooth (non-toothed) flange section, if any, is a separate plain cylinder unioned on — do not put ` +
        `teeth across the whole width if the part list says only part of it is toothed.\n` +
        `7. color() every major part with the exact #hex from the part list.\n` +
        `8. IF this is a glass-front cabinet/appliance (vending machine, refrigerator, ATM, arcade cabinet, ` +
        `display kiosk, showcase) with a large transparent window: the transparent/glazing part is a THIN PANEL ` +
        `(2-5mm thick) inset INSIDE the window opening on the front face only — its width and height must be ` +
        `STRICTLY SMALLER than the main cabinet's outer width and height (a real margin of cabinet frame must ` +
        `remain visible on all 4 sides of the glazing, not flush with the cabinet edges). NEVER make the glazing ` +
        `the same width/height/depth as the outer cabinet shell, and never let it span the cabinet's full depth — ` +
        `that produces a see-through box with no solid body, which is wrong. Model the solid cabinet body FIRST ` +
        `(with real wall thickness), THEN cut the window opening into its front face, THEN add the glazing panel ` +
        `sized to just that opening. Behind the glazing, add the visible interior: shelves/rows as thin horizontal ` +
        `plates and product mockups as small boxes/cylinders in a grid — an empty cabinet behind glass is wrong ` +
        `for any product-display machine. Coin/card slots, keypad, and dispenser tray are small shapes protruding ` +
        `from or recessed into the lower cabinet face, not floating separately from the body.`;
    }

    // Append STEP/STL reference geometry context when available — gives the AI
    // verified component names and proportions from real downloaded CAD files.
    if (cadContext) {
      textContent +=
        "\n\n--- CAD Reference Geometry (STEP/STL) ---\n" + cadContext +
        "\n--- End CAD Reference ---\n" +
        "Match these component names, part counts, and approximate proportions in your DSL output.";
    }

    // Build first user message — embed user images + reference images for visual context
    let firstContent: string | ContentPart[];
    if (hasImages || allRefImages.length > 0) {
      // Text (the instructions/part-list/rules) FIRST, images LAST — Claude
      // reads what it needs to do before looking at the reference, rather
      // than forming an impression of the image with no task context yet.
      const parts: ContentPart[] = [{ type: "text", text: textContent }];
      if (hasImages) {
        parts.push({ type: "text", text: "uploaded photo(s) — the object to model:" });
        for (const img of images!) {
          parts.push({ type: "image", source: { type: "base64", media_type: img.mimeType, data: img.base64 } });
        }
      }
      if (allRefImages.length > 0) {
        parts.push({
          type: "text",
          text: hasImages
            // See rule 1b above — these must read as "for scale/detail sanity-check
            // only", never as additional target objects to model or blend in.
            ? "supplementary library reference — same general category, for proportion/detail guidance ONLY, not the object to model:"
            : "reference image(s) for this category:",
        });
        for (const ref of allRefImages) {
          parts.push({ type: "image", source: { type: "base64", media_type: ref.mimeType, data: ref.base64 } });
        }
      }
      firstContent = parts;
    } else {
      firstContent = textContent;
    }

    const messages: Message[] = [
      { role: "user", content: firstContent },
    ];

    let lastError = "";
    let lastCode = "";
    let critiqueCount = 0;
    // Every real generation gets reviewed now, text or image — text prompts no
    // longer have a reliable canned-generator fallback to lean on (see
    // ALWAYS_RESEARCH_TEXT_PROMPTS in index.ts: even a plain "coffee mug" now
    // goes through freehand LLM generation), so the same fidelity check images
    // always got is just as needed for a 2-word text prompt. shouldCritique()'s
    // keyword list is deliberately NOT consulted anymore — it missed "mug"/
    // "cup"/"wrench"/"bearing"/"pulley" entirely, which is exactly how a mug
    // with a handle floating off in a disconnected spiral shipped uncaught.
    // Repair calls opt out via the dedicated isRepairCall flag (reviewing
    // "does this look like a mug" makes no sense for "does this fix compile").
    const wantsCritique = !isRepairCall;
    // Images get more critique rounds than text: geometric-fidelity defects (an
    // oversized glazing panel, a mispositioned boss) only surface once the model
    // is checked against the reference, so a single pass under-corrects them.
    const maxCritiques = hasImages ? 3 : 1;

    // What actually informed this generation — shown back to the user so
    // "research happened" isn't an invisible black box.
    const sourceNote = [
      localMatchNote,
      webSources.length > 0 ? `web research: ${webSources.join(", ")}` : "",
    ].filter(Boolean).join(" · ") || undefined;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (attempt === 1) {
        onProgress?.("Generating…");
      } else {
        onProgress?.(`Fixing error… (attempt ${attempt} / ${MAX_ATTEMPTS})`);
      }

      const raw = await this.callApi(messages, undefined, language);
      lastCode = isPy ? extractPythonCode(raw) : extractCode(raw);

      // Validate before the critique, not after: a critique round on code that
      // cannot compile spends a call reviewing geometry that does not exist,
      // and its "issues" then compete with the real syntax error for the one
      // retry slot. The validator's message is specific enough to fix from
      // (undefined variable at line N, unclosed wire, last line not a shape),
      // which is exactly what the retry below feeds back.
      // A python edit is not DSL, so the DSL validator must not judge it — its
      // compile check is the CadQuery executor, back in the route.
      const validation = isPy
        ? { ok: !!lastCode, error: "" }
        : lastCode ? validateDsl(lastCode) : { ok: false, error: "" };

      if (lastCode && validation.ok) {
        // Self-critique pass: catch incomplete output. For image uploads, checked
        // against the extracted part list so missing features are caught by name.
        if (wantsCritique && critiqueCount < maxCritiques && attempt < MAX_ATTEMPTS) {
          critiqueCount++;
          onProgress?.("Reviewing quality…");
          const verdict = await this.critiqueDsl(lastCode, prompt, hasImages ? visionPartList : undefined, language);
          if (verdict.needsWork && verdict.issues) {
            console.log(`[generate] "${prompt.slice(0, 60)}" — critique requested rework: ${verdict.issues}`);
            messages.push({ role: "assistant", content: raw });
            messages.push({
              role: "user",
              content:
                `A quality review of your model found these issues:\n${verdict.issues}\n\n` +
                `Regenerate the COMPLETE improved DSL that fixes every issue. ` +
                `Keep all the parts that were already correct. Add any missing parts. ` +
                `Make shapes realistic with fillets and proper geometry. ` +
                `Return ONLY the corrected DSL, nothing else.`,
            });
            continue;
          }
        }
        if (attempt > 1) {
          console.log(`[generate] "${prompt.slice(0, 60)}" — succeeded on attempt ${attempt}/${MAX_ATTEMPTS}`);
        }
        return {
          code: lastCode,
          model: this.model,
          provider: "anthropic",
          attempts: attempt,
          codeLanguage: language,
          sourceNote,
        };
      }

      lastError = lastCode
        ? validation.error ?? "the DSL failed validation"
        : isPy ? "no CadQuery Python found in the response" : "no DSL found in the response";

      if (attempt < MAX_ATTEMPTS) {
        messages.push({ role: "assistant", content: raw });
        messages.push({
          role: "user",
          content: isPy
            ? "Your response did not contain valid CadQuery Python code. " +
              "Return ONLY Python code that assigns a CadQuery solid to `result`. No prose, no markdown."
            : lastCode
            // The specific fault, fed back verbatim. A generic "try again" here
            // reliably produced the same error a second time.
            ? `That DSL did not validate:\n${lastError}\n\n` +
              `Fix exactly that and return the COMPLETE corrected DSL. No prose, no markdown.`
            : "Your response did not contain any DSL. " +
              "Return ONLY CAD DSL, ending in a shape expression or assignment. No prose, no markdown.",
        });
      }
    }

    throw new Error(
      `${isPy ? "CadQuery" : "DSL"} generation failed after ${MAX_ATTEMPTS} attempts for prompt "${prompt}". ` +
        `Last error: ${lastError}`,
    );
  }

  /**
   * Quality self-critique: ask the model to review the generated DSL for completeness.
   * When partList is provided (image-based generation), the review is a strict
   * checklist match against every extracted PART/FEATURE line rather than a
   * generic "does this look reasonable" judgment — reference-image fidelity
   * depends on catching a silently-dropped recess/boss/hole, not just gross errors.
   */
  private async critiqueDsl(
    code: string,
    prompt: string,
    partList?: string,
    language: "dsl" | "python" = "dsl",
  ): Promise<{ needsWork: boolean; issues: string }> {
    // The reviewer is told which language it is reading, so it does not report
    // the other one's operations as missing.
    const langName = language === "python" ? "CadQuery Python code" : "CAD DSL";
    // No helper-function note is needed here, unlike the CadQuery path this
    // replaced: the DSL has no injected preamble, so every name the reviewer
    // sees either resolves to a documented DSL operation or is genuinely
    // undefined — and the validator has already rejected the latter before any
    // review runs.
    const system = partList
      ? `You are a strict CAD model reviewer verifying fidelity to a reference image. You are given the ` +
        `part/feature list extracted from that image and the ${langName} generated from it. ` +
        `Go through the part list LINE BY LINE and check the code contains a corresponding geometry operation ` +
        `(box, cylinder, loft, revolve, subtract, union, circularPattern, etc.) for it:\n` +
        `- Every PART line must be represented (its own shape/operation, not merged away into another part)\n` +
        `- Every FEATURE line (recess, bore, boss, bolt-hole pattern, fillet, chamfer) must appear as its own ` +
        `operation with a dimension matching the SIZE given\n` +
        `- A protruding boss/hub nested inside a recess must actually clear the recess opening (its height, ` +
        `measured from the recess floor, must exceed the recess depth) — flag it if the arithmetic doesn't work out\n` +
        `- If the reference showed multiple drawing panels/views of ONE object, the code must build exactly ONE ` +
        `object — flag it if the code appears to duplicate the object (e.g. two unioned copies of the same shape)\n` +
        `- If the part list describes a unibody vehicle (car, SUV, van, truck, bus — a painted shell, not a ` +
        `visible tube frame), its body MUST be built from a loft() through profile sketches, not a ` +
        `single box (even if filleted/chamfered) — flag this as a critical issue if found, ` +
        `since it means the whole shape is wrong, not just one missing feature. Also flag a body built with ` +
        `extrude() (that yields a hollow shell with no end caps, not a solid), windows represented as flat ` +
        `uncut 2D sketch lines instead of an actual subtract() into the body, and missing wheel-arch cutouts.\n` +
        `- If the part list describes a BICYCLE/MOTORCYCLE, any wheel built as a plain flat cylinder/disc with ` +
        `no visible hub/spoke/rim structure is a critical issue (real wheels are open, not solid discs), as is a ` +
        `frame reduced to a sparse set of disconnected floating tubes instead of a closed triangulated structure ` +
        `— both mean the model reads as an abstract stick-figure rather than a recognizable bicycle. For a ` +
        `full-suspension bike, also flag a rear triangle welded rigidly to the seat tube with no pivot/shock ` +
        `tube when the reference photo clearly shows a linkage and shock absorber.\n` +
        `- If any part is described as transparent/glass/glazing/window (a display case, vending machine, ` +
        `refrigerator, ATM, cabinet, or vehicle window): read the actual box()/cylinder()/sketch dimensions used ` +
        `for that part in the code and compare them to the main body/cabinet part's dimensions. Flag it as a ` +
        `CRITICAL issue if the glazing's width, height, or depth is equal to or larger than the body's — a real ` +
        `glazing panel must be strictly smaller than the body it's set into (visible frame margin on all sides), ` +
        `never flush with or larger than the outer shell. A glazing part sized to the whole body/cabinet produces ` +
        `a fully see-through model with no visible solid cabinet, which is one of the most common and most visible ` +
        `defects — treat it as equivalent in severity to a missing major part.\n` +
        `List every part-list line that has NO matching operation in the code as a concrete issue.\n` +
        `Do NOT nitpick colors, exact dimensions (small estimation drift is fine), or stylistic choices.\n` +
        `Respond with ONLY a JSON object: {"needsWork": boolean, "issues": "short bullet list of the missing/wrong features, or empty string"}\n\n` +
        `--- Extracted Part List ---\n${partList}\n--- End Part List ---`
      : `You are a strict CAD model reviewer. You are given a user request and the ${langName} a generator produced. ` +
        `Judge ONLY real quality problems that would make the 3D result look wrong or incomplete:\n` +
        `- Missing major parts the object obviously needs (e.g. a car with no wheels)\n` +
        `- An object modelled as a plain box with no detail\n` +
        `- Badly wrong proportions (a part 10x too big/small relative to the body)\n` +
        `- Floating disconnected parts\n` +
        `- A smooth/organic object built as a crude stack of plain boxes\n` +
        `Do NOT nitpick colors, exact dimensions, or stylistic choices. If the model is reasonable, approve it.\n` +
        `Respond with ONLY a JSON object: {"needsWork": boolean, "issues": "short bullet list of concrete fixes, or empty string"}`;
    try {
      const data = await this.post({
        model: this.model,
        max_tokens: 1024,
        temperature: 0,
        system,
        messages: [
          { role: "user", content: `User request: "${prompt}"\n\nGenerated ${langName}:\n${code}` },
        ],
      });
      if (!data) return { needsWork: false, issues: "" };
      const text = AnthropicProvider.textOf(data);
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return { needsWork: false, issues: "" };
      const parsed = JSON.parse(jsonMatch[0]) as { needsWork?: boolean; issues?: string };
      return { needsWork: !!parsed.needsWork, issues: String(parsed.issues ?? "") };
    } catch {
      return { needsWork: false, issues: "" };
    }
  }

  private async callApi(
    messages: Message[],
    useThinking = supportsThinking(this.model),
    language: "dsl" | "python" = "dsl",
  ): Promise<string> {
    // The system prompt IS the language choice: DSL_SPEC teaches the DSL the
    // OCCT kernel compiles, CQ_SPEC the CadQuery an existing python model must
    // stay in. Sending the wrong one produces code the compile step rejects.
    const spec = language === "python" ? CQ_SPEC : DSL_SPEC;
    // The CLI path: no streaming to reassemble (the binary buffers the run and
    // prints one JSON document) and no thinking budget to set — the CLI owns
    // its own reasoning via --effort. Failures THROW here, unlike post(),
    // because this is the generation itself: there is nothing to degrade to.
    if (this.transport === "cli") {
      const res = await callClaudeCli({
        system: spec,
        messages: messages as CliMessage[],
        model: this.model,
        // Geometry is the long call. Generous, and still bounded.
        timeoutMs: Number(process.env.CLAUDE_CLI_TIMEOUT_MS) || 15 * 60_000,
      });
      const text = (res.content ?? [])
        .filter((b) => b.type === "text")
        .map((b) => b.text ?? "")
        .join("\n")
        .trim();
      if (!text) throw sanitizeAiError(502, "the model returned nothing");
      return text;
    }

    const body: Record<string, unknown> = {
      model: this.model,
      max_tokens: MAX_TOKENS,
      system: spec,
      messages,
      // Streamed, and not optional at this size. A MAX_TOKENS-sized reply can
      // hold one socket silent for many minutes; Anthropic warns against a
      // large max_tokens without streaming, and because this is a plain fetch
      // rather than the SDK there is no client-side 10-minute guard to catch
      // it. Deployed, any proxy or load balancer in front cuts that silent
      // connection long before the model finishes, so the request fails with
      // nothing to show for the tokens already spent. Streaming keeps bytes
      // moving; the deltas are reassembled below and the caller still gets one
      // finished string.
      stream: true,
    };
    if (useThinking) {
      body.thinking = { type: "enabled", budget_tokens: THINKING_BUDGET };
    }

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      // What the user is shown is deliberately generic (sanitizeAiError keeps
      // provider names out of the UI), so without this line the real cause is
      // lost — a deployment then shows "check your settings" for every fault.
      console.error(`[llm] ${res.status} from the model API: ${detail.slice(0, 500)}`);
      // Thinking not supported by this model/tier — retry without it. Only when
      // the error says so: retrying on any 400 at all hid genuine request
      // faults behind a second, identical failure.
      if (useThinking && detail.toLowerCase().includes("thinking")) {
        return this.callApi(messages, false, language);
      }
      throw sanitizeAiError(res.status, detail);
    }

    return this.readStream(res);
  }

  /**
   * Reassembles a streamed Messages response into the finished text.
   *
   * Only text deltas are kept, which is what the non-streaming path did when it
   * filtered the response's content blocks down to `type: "text"` — thinking
   * deltas are dropped the same way.
   */
  private async readStream(res: Response): Promise<string> {
    const reader = res.body?.getReader();
    if (!reader) throw new Error("BNC AI returned an empty response. Please try again.");

    const decoder = new TextDecoder();
    let buffer = "";
    let out = "";

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // Frames arrive line by line; whatever follows the last newline is a
      // partial frame and has to wait for the next chunk.
      let nl: number;
      while ((nl = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line.startsWith("data:")) continue;          // event:/comment/blank
        const payload = line.slice(5).trim();
        if (!payload) continue;

        let evt: {
          type?: string;
          delta?: { type?: string; text?: string };
          error?: { message?: string };
        };
        try {
          evt = JSON.parse(payload);
        } catch {
          continue;                                        // not a frame we need
        }

        if (evt.type === "content_block_delta" && evt.delta?.type === "text_delta") {
          out += evt.delta.text ?? "";
        } else if (evt.type === "error") {
          // An error AFTER the 200 — the HTTP status can no longer report it.
          const detail = evt.error?.message ?? "the model stopped mid-response";
          console.error(`[llm] error mid-stream: ${detail}`);
          throw sanitizeAiError(503, detail);
        }
      }
    }

    return out.trim();
  }
}
