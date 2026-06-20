import { DSL_SPEC } from "../dsl-spec";
import { validateDsl } from "../dsl-validator";
import { extractCode, type GenerateResult, type LlmProvider } from "./provider";
import { sanitizeAiError } from "./ai-error";
import { clarifyAnthropic, type ClarifyResult } from "./clarify";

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

// Words that carry no product-identity (articles, verbs, sizes) plus the generic
// category nouns the fast-path generators trigger on. If a prompt contains tokens
// OUTSIDE these sets, the user named something SPECIFIC (a brand, model number, or
// distinctive descriptor) — e.g. "DJI Avata 2 drone", "racing drone", "gaming
// laptop" — and we should research that exact product instead of returning a canned
// generic model. A bare "a drone" leaves nothing extra and keeps the safety-net generator.
const FILLER_WORDS = new Set([
  "a", "an", "the", "create", "make", "build", "model", "design", "generate", "draw",
  "render", "give", "me", "please", "want", "need", "some", "simple", "basic", "plain",
  "standard", "generic", "typical", "normal", "small", "big", "large", "tiny", "of",
  "for", "with", "and", "to", "my", "this", "that", "just", "like", "kind", "type",
  "nice", "cool", "new", "cad", "3d", "show", "it", "is", "please", "can", "you",
  "in", "on", "as", "or", "single", "one",
]);
const GENERIC_CATEGORY_WORDS = new Set([
  "drone", "drones", "quadcopter", "quad", "copter", "quadrotor", "multirotor", "cinewhoop", "fpv", "uav",
  "laptop", "notebook", "computer",
  "phone", "smartphone", "mobile", "cellphone",
  "chair", "seat", "stool",
  "table", "desk",
  "bottle", "flask",
  "car", "automobile", "vehicle",
  "wrench", "spanner",
  "mug", "cup", "coffee", "tea", "teacup",
  "scooter",
  "mouse",
]);

/**
 * True when the prompt names a SPECIFIC product (brand/model/distinctive descriptor)
 * rather than a bare category. Used to bypass the canned fast-path generators so the
 * web-research + reference-image pipeline runs for things like "DJI Avata 2 drone".
 */
function isSpecificRequest(prompt: string): boolean {
  const tokens = (prompt.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const meaningful = tokens.filter(
    (t) => !FILLER_WORDS.has(t) && !GENERIC_CATEGORY_WORDS.has(t),
  );
  return meaningful.length > 0;
}

// Self-critique is worth its latency only for multi-part / structured objects
// where "valid but incomplete" is common. Skip it for trivial single primitives.
function shouldCritique(prompt: string): boolean {
  const p = prompt.toLowerCase();
  const complex = /(drone|car|truck|vehicle|scooter|motorcycle|bike|robot|phone|laptop|camera|engine|machine|assembly|chair|table|desk|bottle|appliance|router|speaker|controller|tool|bracket|mount|gear|pump|valve|housing|enclosure|device|printer|fan|turbine|gearbox|chassis|frame)/.test(p);
  // Also treat any longish descriptive prompt as worth reviewing.
  return complex || p.split(/\s+/).length >= 6;
}

type Role = "user" | "assistant";
type ContentPart =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };
interface Message {
  role: Role;
  content: string | ContentPart[];
}

export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic" as const;
  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model = process.env.LLM_MODEL || "claude-sonnet-4-6") {
    this.apiKey = apiKey;
    this.model = model;
  }

  clarify(prompt: string): Promise<ClarifyResult> {
    return clarifyAnthropic(this.apiKey, this.model, prompt);
  }

  /**
   * Pre-generation visual research: asks Claude (with web search) to describe
   * the real-world appearance, dimensions, and structure of the requested object.
   * The description is injected into the generation prompt for accuracy.
   * Non-fatal — returns "" on any error.
   */
  private async visualResearch(prompt: string): Promise<string> {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-beta": "web-search-2025-03-05",
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 500,
          temperature: 0,
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 1 }],
          system:
            "You are a research assistant for 3D CAD modeling. " +
            "Search the web once for accurate real-world information about the requested object. " +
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
        }),
      });

      if (!res.ok) return "";

      const data = (await res.json()) as {
        content?: Array<{ type: string; text?: string }>;
      };

      return (data.content ?? [])
        .filter((b) => b.type === "text")
        .map((b) => b.text ?? "")
        .join("\n")
        .trim();
    } catch {
      return "";
    }
  }

  /**
   * Analyse an image with Claude vision: identify the object, describe its
   * 3D structure, parts, and estimated dimensions. Non-fatal — returns "" on error.
   */
  private async visionAnalysis(imageBase64: string, imageMimeType: string, hint: string): Promise<{ description: string; objectName: string }> {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 1200,
          messages: [{
            role: "user",
            content: [
              {
                type: "image",
                source: { type: "base64", media_type: imageMimeType, data: imageBase64 },
              },
              {
                type: "text",
                text:
                  (hint ? `Context: "${hint}"\n\n` : "") +
                  "You are a CAD geometry expert. Analyze this image and produce a PART-BY-PART breakdown for 3D modeling.\n\n" +
                  "For each visible part, write one line:\n" +
                  "PART <name> | SHAPE <box|cylinder|sphere|revolve> | SIZE <w×d×h mm or h×r mm> | COLOR <#hex> | POSITION <description relative to ground>\n\n" +
                  "Rules:\n" +
                  "- Start with the largest/most dominant shapes\n" +
                  "- Use box for rectangular/plate-like parts (frame tubes, battery, seat, body panels)\n" +
                  "- Use cylinder for wheels, headlights, circular elements\n" +
                  "- Estimate real-world mm dimensions carefully — wheelbase, wheel diameter, seat length, etc.\n" +
                  "- Include the dominant accent color as #hex (e.g. frame color, body color)\n" +
                  "- Wheels: specify diameter and width\n" +
                  "- Frame: if tubular, describe as individual box members forming the outline\n\n" +
                  "After the PART list, add one line:\n" +
                  "OVERALL: wheelbase Xmm, total height Ymm, total width Zmm\n\n" +
                  "Plain text only. No markdown.",
              },
            ],
          }],
        }),
      });
      if (!res.ok) return { description: "", objectName: hint };
      const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
      const text = (data.content ?? [])
        .filter((b) => b.type === "text")
        .map((b) => b.text ?? "")
        .join("\n")
        .trim();
      // First line is typically "1. Object name: ..."
      const nameLine = text.split("\n")[0] ?? "";
      const objectName = nameLine.replace(/^1\.\s*(object\s*name\s*:?\s*)?/i, "").trim() || hint;
      return { description: text, objectName };
    } catch {
      return { description: "", objectName: hint };
    }
  }

  async generate(
    prompt: string,
    onProgress?: (msg: string) => void,
    imageBase64?: string,
    imageMimeType?: string,
    referenceImages?: import("./provider").ReferenceImage[],
    skipGenerators?: boolean,
  ): Promise<GenerateResult> {
    const hasImage = !!(imageBase64 && imageMimeType);
    const hasRefs = (referenceImages?.length ?? 0) > 0;
    let textContent = `Create a 3D model: ${prompt}`;
    let searchSubject = prompt;

    // Step 0: Vision analysis — extract structured part list from image
    let visionPartList = "";
    if (hasImage) {
      onProgress?.("Analyzing image…");
      const { description, objectName } = await this.visionAnalysis(imageBase64!, imageMimeType!, prompt);
      if (description) {
        visionPartList = description;
        searchSubject = objectName || prompt;
      }
    }

    // Fast path: known-object generators — deterministic, always correct silhouette.
    // These fire ONLY for a bare, generic, text-only request ("a drone", "a chair").
    // Skipped when:
    //   • skipGenerators — modify requests embed the old DSL (keywords would re-trigger)
    //   • hasImage — the user uploaded a specific reference to model, not a canned one
    //   • isSpecificRequest — a brand/model/descriptor ("DJI Avata 2 drone", "racing
    //     drone", "gaming laptop") must be web-researched, not replaced by a generic model
    const combinedText = `${prompt} ${searchSubject}`;
    const useGenerators = !skipGenerators && !hasImage && !isSpecificRequest(prompt);
    if (useGenerators) {
    const { isBNCChallenger, generateBNCChallengerDsl } = await import("../cad/generators/bnc-challenger-generator");
    if (isBNCChallenger(combinedText)) {
      onProgress?.("Generating BNC Challenger…");
      const dsl = generateBNCChallengerDsl();
      if (validateDsl(dsl).ok) {
        return { code: dsl, model: this.model, provider: "anthropic", attempts: 0 };
      }
    }

    // Fast path: deterministic quadcopter — the LLM mismodels drones (giant
    // disc props, hollow empty shell), so a correctly-proportioned procedural
    // model with real internals is a strict improvement.
    const { isDrone, generateDroneDsl } = await import("../cad/generators/drone-generator");
    if (isDrone(combinedText)) {
      onProgress?.("Generating drone…");
      const dsl = generateDroneDsl();
      if (validateDsl(dsl).ok) {
        return { code: dsl, provider: "generator", model: "procedural-drone", attempts: 0 };
      }
    }

    // Fast path: deterministic laptop — the LLM models the keyboard as a flat
    // black rectangle with no keys. The procedural model has a real key grid.
    const { isLaptop, generateLaptopDsl } = await import("../cad/generators/laptop-generator");
    if (isLaptop(combinedText)) {
      onProgress?.("Generating laptop…");
      const dsl = generateLaptopDsl();
      if (validateDsl(dsl).ok) {
        return { code: dsl, provider: "generator", model: "procedural-laptop", attempts: 0 };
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
        detect: (await import("../cad/generators/phone-generator")).isPhone,
        gen: (await import("../cad/generators/phone-generator")).generatePhoneDsl,
        label: "phone", model: "procedural-phone",
      },
      {
        detect: (await import("../cad/generators/chair-generator")).isChair,
        gen: (await import("../cad/generators/chair-generator")).generateChairDsl,
        label: "chair", model: "procedural-chair",
      },
      {
        detect: (await import("../cad/generators/table-generator")).isTable,
        gen: (await import("../cad/generators/table-generator")).generateTableDsl,
        label: "table", model: "procedural-table",
      },
      {
        detect: (await import("../cad/generators/bottle-generator")).isBottle,
        gen: (await import("../cad/generators/bottle-generator")).generateBottleDsl,
        label: "bottle", model: "procedural-bottle",
      },
      {
        detect: (await import("../cad/generators/car-generator")).isCar,
        gen: (await import("../cad/generators/car-generator")).generateCarDsl,
        label: "car", model: "procedural-car",
      },
      {
        detect: (await import("../cad/generators/wrench-generator")).isWrench,
        gen: (await import("../cad/generators/wrench-generator")).generateWrenchDsl,
        label: "wrench", model: "procedural-wrench",
      },
      {
        detect: (await import("../cad/generators/mug-generator")).isMug,
        gen: (await import("../cad/generators/mug-generator")).generateMugDsl,
        label: "mug", model: "procedural-mug",
      },
    ];
    for (const { detect, gen, label, model } of procedural) {
      if (detect(combinedText)) {
        onProgress?.(`Generating ${label}…`);
        const dsl = gen();
        if (validateDsl(dsl).ok) {
          return { code: dsl, provider: "generator", model, attempts: 0 };
        }
      }
    }
    } // end if (useGenerators)

    // Step 1+2: Visual research (web lookup) and decomposition.
    // Text-only mode: both are independent — run them in parallel to save round-trip time.
    // Image mode: only visual research is needed (no decompose).
    onProgress?.("Researching reference…");

    if (!hasImage) {
      let visualRef = "";
      try {
        const { decompose: decomposeFn, buildGenerationPrompt } = await import("../cad/decomposition");

        // Kick off both concurrently
        const [ref, manifest] = await Promise.all([
          this.visualResearch(searchSubject),
          decomposeFn(prompt).catch(() => null),
        ]);
        visualRef = ref;

        onProgress?.("Thinking…");

        if (manifest?.generatorRequired && manifest.objectType === "gear") {
          const { extractGearParams, generateGearDsl } = await import("../cad/generators/gear-generator");
          const dsl = generateGearDsl(extractGearParams(manifest, prompt));
          if (validateDsl(dsl).ok) return { code: dsl, provider: "generator", model: "procedural-gear", attempts: 0 };
        }
        if (manifest?.generatorRequired && manifest.objectType === "bearing") {
          const { extractBearingParams, generateBearingDsl } = await import("../cad/generators/bearing-generator");
          const dsl = generateBearingDsl(extractBearingParams(manifest, prompt));
          if (validateDsl(dsl).ok) return { code: dsl, provider: "generator", model: "procedural-bearing", attempts: 0 };
        }
        if (manifest?.generatorRequired && manifest.objectType === "pulley") {
          const { extractPulleyParams, generatePulleyDsl } = await import("../cad/generators/pulley-generator");
          const dsl = generatePulleyDsl(extractPulleyParams(manifest, prompt));
          if (validateDsl(dsl).ok) return { code: dsl, provider: "generator", model: "procedural-pulley", attempts: 0 };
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
      // Image-based generation: visual research only (decompose not used for image prompts)
      const visualRef = await this.visualResearch(searchSubject);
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
        `1. You can SEE the reference image — match it exactly.\n` +
        `2. Generate every visible part: both wheels, frame, body/battery, seat, headlight, handlebar, forks, mirrors.\n` +
        `3. Use the SIZE and COLOR values from the part list above.\n` +
        `4. WHEELS: cylinder(width, radius) then rotateX(wheel, 90) — wheel center Z = radius.\n` +
        `5. FRAME RULE — THIS IS CRITICAL:\n` +
        `   The frame is a SINGLE rectangular loop in the side plane (XZ plane).\n` +
        `   ALL frame box members are centered at Y=0.\n` +
        `   DO NOT create frameBotL/frameBotR or any left/right frame pairs.\n` +
        `   Correct: frameBot = box(1000,38,38); frameBot = translate(frameBot,0,0,110)\n` +
        `   Wrong:   frameBotL = box(900,40,40); frameBotL = translate(frameBotL,0,155,150)\n` +
        `   Horizontal rails: box(LENGTH, 38, 38) — length along X, depth only 38mm\n` +
        `   Vertical posts:   box(38, 38, HEIGHT) — height along Z, depth only 38mm\n` +
        `6. BATTERY/BODY: ONE box(750, 140, 460) at Y=0 filling the frame interior — this is the dominant dark mass.\n` +
        `7. Frame members must REACH the wheels: if wheel is at X=550, the frame bottom rail must span to at least X=±480.\n` +
        `8. Side view silhouette check: rectangular blue frame outline + dark body inside + round headlight at front + seat on top.\n` +
        `9. color() every major part with the exact #hex from the part list.`;
    }

    // Build first user message — embed user image + reference images for visual context
    let firstContent: string | ContentPart[];
    if (hasImage || hasRefs) {
      const parts: ContentPart[] = [];
      if (hasImage) {
        parts.push({ type: "image", source: { type: "base64", media_type: imageMimeType!, data: imageBase64! } });
      }
      if (hasRefs && referenceImages) {
        for (const ref of referenceImages) {
          parts.push({ type: "image", source: { type: "base64", media_type: ref.mimeType, data: ref.base64 } });
        }
      }
      parts.push({ type: "text", text: textContent });
      firstContent = parts;
    } else {
      firstContent = textContent;
    }

    const messages: Message[] = [
      { role: "user", content: firstContent },
    ];

    let lastError = "";
    let lastCode = "";
    let critiqued = false;
    const wantsCritique = shouldCritique(prompt) && !skipGenerators;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (attempt === 1) {
        onProgress?.("Generating…");
      } else {
        onProgress?.(`Fixing error… (attempt ${attempt} / ${MAX_ATTEMPTS})`);
      }

      const raw = await this.callApi(messages);
      lastCode = extractCode(raw);

      const validation = validateDsl(lastCode);

      if (validation.ok) {
        // Self-critique pass (once): catch valid-but-incomplete output —
        // hollow shells with no internals, missing wheels/parts, bad proportions.
        if (wantsCritique && !critiqued && attempt < MAX_ATTEMPTS) {
          critiqued = true;
          onProgress?.("Reviewing quality…");
          const verdict = await this.critiqueDsl(lastCode, prompt);
          if (verdict.needsWork && verdict.issues) {
            console.log(`[generate] "${prompt.slice(0, 60)}" — critique requested rework: ${verdict.issues}`);
            messages.push({ role: "assistant", content: raw });
            messages.push({
              role: "user",
              content:
                `A quality review of your model found these issues:\n${verdict.issues}\n\n` +
                `Regenerate the COMPLETE improved DSL that fixes every issue above. ` +
                `Keep all the parts that were already correct. Add any missing parts. ` +
                `Ensure realistic proportions and that every distinct part is wrapped in color(). ` +
                `Return ONLY the corrected DSL code, nothing else.`,
            });
            continue; // re-run with the critique feedback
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
        };
      }

      lastError = validation.error!;

      // Per-attempt diagnostics: the exact rule that failed + a code preview.
      // Without this, a part that fails all attempts leaves no trace of WHAT
      // the model generated or WHY it was rejected.
      console.warn(
        `[generate] "${prompt.slice(0, 60)}" — attempt ${attempt}/${MAX_ATTEMPTS} rejected: ${lastError}\n` +
        `--- rejected code ---\n${lastCode.slice(0, 600)}\n---------------------`,
      );

      if (attempt < MAX_ATTEMPTS) {
        const repairHint =
          lastError.includes("Union failed")
            ? "Fix: replace any rotateX/Y/Z(cylinder(...)) used in union with an equivalent box(); " +
              "ensure both shapes overlap by at least 10mm.\n\n"
            : lastError.includes("Subtract failed")
              ? "Fix: make the cutting tool at least 4mm taller than the feature it cuts; " +
                "tool height must not equal target height.\n\n"
              : lastError.includes("Fillet failed")
                ? "Fix: reduce the fillet radius — it must not exceed half the thinnest wall thickness.\n\n"
                : "";
        messages.push({ role: "assistant", content: raw });
        messages.push({
          role: "user",
          content:
            `Your code has this error: ${lastError}\n\n` +
            repairHint +
            `Fix it. You may use any of the supported DSL operations: ` +
            `box, cylinder, sphere, color, union, subtract, translate, rotateX, rotateY, rotateZ, ` +
            `fillet, chamfer, extrude, revolve, loft, sweep, sketch, circularPattern, linearPattern, mirror, Param.number. ` +
            `No loops, no functions, no arrow functions, no other identifiers. ` +
            `Return ONLY the corrected DSL code, nothing else.`,
        });
      }
    }

    // All attempts exhausted. If the model produced *something* shaped like DSL,
    // return it as a best-effort draft (with a warning) so the user can fix the
    // one bad line in the editor instead of getting a blank screen. Only throw
    // when there is no usable code at all.
    const hasUsableDraft = /\b(box|cylinder|sphere|extrude|revolve)\s*\(/.test(lastCode);
    if (hasUsableDraft) {
      console.warn(
        `[generate] "${prompt.slice(0, 60)}" — all ${MAX_ATTEMPTS} attempts failed; ` +
        `returning best-effort draft for manual fixing. Last error: ${lastError}`,
      );
      return {
        code: lastCode,
        model: this.model,
        provider: "anthropic",
        attempts: MAX_ATTEMPTS,
        warning:
          `The model couldn't fully validate this part after ${MAX_ATTEMPTS} attempts. ` +
          `Showing its best attempt — review and fix in the Code tab. Issue: ${lastError}`,
      };
    }

    throw new Error(
      `DSL generation failed after ${MAX_ATTEMPTS} attempts for prompt "${prompt}". ` +
        `Last validation error: ${lastError}`,
    );
  }

  /**
   * Quality self-critique: ask the model to review its own DSL for completeness
   * and realism. Returns { needsWork, issues }. Fail-open (needsWork=false) on any
   * error so a critique failure never blocks a valid generation.
   */
  private async critiqueDsl(code: string, prompt: string): Promise<{ needsWork: boolean; issues: string }> {
    const system =
      `You are a strict CAD model reviewer. You are given a user request and the DSL code a generator produced. ` +
      `Judge ONLY real quality problems that would make the 3D result look wrong or incomplete:\n` +
      `- Missing major parts the object obviously needs (e.g. a car with no wheels, a chair with <4 legs)\n` +
      `- An electronic/powered device modelled as a solid or empty block with no internal components\n` +
      `- Badly wrong proportions (a part 10x too big/small relative to the body)\n` +
      `- Floating disconnected parts that don't touch the body\n` +
      `- A smooth/organic object built as a crude stack of plain boxes\n` +
      `Do NOT nitpick colors, exact dimensions, or stylistic choices. If the model is reasonable and complete, approve it.\n` +
      `Respond with ONLY a JSON object: {"needsWork": boolean, "issues": "short bullet list of concrete fixes, or empty string"}`;
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 1024,
          temperature: 0,
          system,
          messages: [
            { role: "user", content: `User request: "${prompt}"\n\nGenerated DSL:\n${code}` },
          ],
        }),
      });
      if (!res.ok) return { needsWork: false, issues: "" };
      const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
      const text = (data.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return { needsWork: false, issues: "" };
      const parsed = JSON.parse(jsonMatch[0]) as { needsWork?: boolean; issues?: string };
      return { needsWork: !!parsed.needsWork, issues: String(parsed.issues ?? "") };
    } catch {
      return { needsWork: false, issues: "" };
    }
  }

  private async callApi(messages: Message[], useThinking = supportsThinking(this.model)): Promise<string> {
    const body: Record<string, unknown> = {
      model: this.model,
      max_tokens: MAX_TOKENS,
      system: DSL_SPEC,
      messages,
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
      // Thinking not supported by this model/tier — retry without it
      if (useThinking && (detail.includes("thinking") || res.status === 400)) {
        return this.callApi(messages, false);
      }
      throw sanitizeAiError(res.status, detail);
    }

    const data = (await res.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };

    // Filter out thinking blocks — only keep text output.
    return (data.content ?? [])
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("\n")
      .trim();
  }
}
