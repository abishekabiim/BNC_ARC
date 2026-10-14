/**
 * Keyless generator dispatch.
 *
 * Tries every deterministic procedural generator (the same ones the LLM
 * providers use as their fast-path) and returns DSL for the first match — with
 * NO LLM call, so it works with no API key. Used by the local engine
 * (LocalProvider) and reusable anywhere a keyless path is wanted.
 *
 * Returns null when no generator recognises the request (caller decides the
 * fallback — e.g. a template, or asking the user to connect an API key).
 */

import { validateDsl } from "../../dsl-validator";

export interface GeneratorHit {
  code: string;
  /** Object label, e.g. "mug" — handy for progress messages. */
  label: string;
  /** Internal model id, e.g. "procedural-mug". */
  model: string;
}

// Words that carry no product-identity (articles, verbs, sizes) plus the generic
// category nouns the fast-path generators trigger on. If a prompt contains tokens
// OUTSIDE these sets, the user named something SPECIFIC (a brand, model number, or
// distinctive descriptor) — e.g. "DJI Avata 2 drone", "racing drone", "gaming
// laptop" — and the deterministic generator would be wrong to override that intent.
// NOTE: material/style adjectives (vintage, glass, ceramic, wooden, metal, plastic,
// modern, classic) are deliberately treated as filler too — they describe *how* to
// render a generic category, not a specific product identity, so "vintage glass
// mug" should still get the verified procedural mug, not a raw ungrounded LLM call.
const FILLER_WORDS = new Set([
  "a", "an", "the", "create", "make", "build", "model", "design", "generate", "draw",
  "render", "give", "me", "please", "want", "need", "some", "simple", "basic", "plain",
  "standard", "generic", "typical", "normal", "small", "big", "large", "tiny", "of",
  "for", "with", "and", "to", "my", "this", "that", "just", "like", "kind", "type",
  "nice", "cool", "new", "cad", "3d", "show", "it", "is", "can", "you",
  "in", "on", "as", "or", "single", "one",
  // Material / style adjectives — describe the category's finish, not its identity.
  "vintage", "modern", "classic", "retro", "antique", "glass", "ceramic", "porcelain",
  "wooden", "wood", "metal", "metallic", "plastic", "steel", "glossy", "matte",
  "colorful", "colored", "white", "black", "red", "blue", "green", "yellow",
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
 * rather than a bare category — even with material/style/size adjectives attached.
 * Used to gate the deterministic fast-path generators: they should fire for "a
 * vintage glass coffee mug" but not for "DJI Avata 2 drone", which needs real
 * research rather than a canned procedural shape.
 */
export function isSpecificRequest(prompt: string): boolean {
  const tokens = (prompt.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const meaningful = tokens.filter(
    (t) => !FILLER_WORDS.has(t) && !GENERIC_CATEGORY_WORDS.has(t),
  );
  return meaningful.length > 0;
}

/** Objects the keyless engine builds with full procedural generators (no key). */
export const KEYLESS_OBJECTS = [
  "BNC Challenger scooter", "drone", "laptop", "phone", "chair",
  "table", "bottle", "car", "wrench", "mug",
] as const;

/**
 * Try the deterministic generators against `text` (the prompt, optionally with
 * a vision subject appended). Returns the first valid hit or null.
 */
export async function tryGenerators(
  text: string,
  onProgress?: (msg: string) => void,
): Promise<GeneratorHit | null> {
  const ok = (dsl: string) => validateDsl(dsl).ok;

  // Most specific first.
  const { isBNCChallenger, generateBNCChallengerDsl } = await import("./bnc-challenger-generator.js");
  if (isBNCChallenger(text)) {
    onProgress?.("Generating BNC Challenger…");
    const dsl = generateBNCChallengerDsl();
    if (ok(dsl)) return { code: dsl, label: "BNC Challenger", model: "procedural-bnc-challenger" };
  }

  const { isDrone, generateDroneDsl } = await import("./drone-generator.js");
  if (isDrone(text)) {
    onProgress?.("Generating drone…");
    const dsl = generateDroneDsl();
    if (ok(dsl)) return { code: dsl, label: "drone", model: "procedural-drone" };
  }

  const { isLaptop, generateLaptopDsl } = await import("./laptop-generator.js");
  if (isLaptop(text)) {
    onProgress?.("Generating laptop…");
    const dsl = generateLaptopDsl();
    if (ok(dsl)) return { code: dsl, label: "laptop", model: "procedural-laptop" };
  }

  const simple: Array<{ detect: (t: string) => boolean; gen: () => string; label: string; model: string }> = [
    {
      detect: (await import("./phone-generator.js")).isPhone,
      gen: (await import("./phone-generator.js")).generatePhoneDsl,
      label: "phone", model: "procedural-phone",
    },
    {
      detect: (await import("./chair-generator.js")).isChair,
      gen: (await import("./chair-generator.js")).generateChairDsl,
      label: "chair", model: "procedural-chair",
    },
    {
      detect: (await import("./table-generator.js")).isTable,
      gen: (await import("./table-generator.js")).generateTableDsl,
      label: "table", model: "procedural-table",
    },
    {
      detect: (await import("./bottle-generator.js")).isBottle,
      gen: (await import("./bottle-generator.js")).generateBottleDsl,
      label: "bottle", model: "procedural-bottle",
    },
    {
      detect: (await import("./car-generator.js")).isCar,
      gen: (await import("./car-generator.js")).generateCarDsl,
      label: "car", model: "procedural-car",
    },
    {
      detect: (await import("./wrench-generator.js")).isWrench,
      gen: (await import("./wrench-generator.js")).generateWrenchDsl,
      label: "wrench", model: "procedural-wrench",
    },
    {
      detect: (await import("./mug-generator.js")).isMug,
      gen: (await import("./mug-generator.js")).generateMugDsl,
      label: "mug", model: "procedural-mug",
    },
  ];
  for (const { detect, gen, label, model } of simple) {
    if (detect(text)) {
      onProgress?.(`Generating ${label}…`);
      const dsl = gen();
      if (ok(dsl)) return { code: dsl, label, model };
    }
  }

  // gear / bearing / pulley need a decomposition manifest (LLM path) for proper
  // dimensions, so they are not in the keyless generator set — LocalProvider
  // falls back to a template for those.
  return null;
}
