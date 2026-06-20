import type { DecompositionResult, SizeHint } from "./types";

const BASELINE_PREFIX = "Create a 3D model: ";

/**
 * Formats the defined fields of a SizeHint as a compact inline string.
 * Returns an empty string when no fields are defined.
 *
 * Field order: width → depth → height → radius
 * Format: w=Xmm  d=Xmm  h=Xmm  r=Xmm  (space-separated, undefined fields omitted)
 */
function formatSizeHint(hint: SizeHint): string {
  const parts: string[] = [];
  if (hint.width  !== undefined) parts.push(`w=${hint.width}mm`);
  if (hint.depth  !== undefined) parts.push(`d=${hint.depth}mm`);
  if (hint.height !== undefined) parts.push(`h=${hint.height}mm`);
  if (hint.radius !== undefined) parts.push(`r=${hint.radius}mm`);
  return parts.join(" ");
}

/**
 * Builds the user-message string for the generation LLM.
 *
 * When manifest is null, returns the bare baseline prompt:
 *   "Create a 3D model: {prompt}"
 *
 * When manifest is provided, injects a structured component manifest
 * section below the baseline prompt so the generation LLM has full
 * structural context before producing DSL code.
 *
 * Pure and synchronous. No API calls. No validation. No side effects.
 */
export function buildGenerationPrompt(
  prompt: string,
  manifest: DecompositionResult | null,
): string {
  const baseline = `${BASELINE_PREFIX}${prompt}`;
  if (manifest === null) return baseline;

  const lines: string[] = [baseline, ""];

  // ── Header ──────────────────────────────────────────────────────────────
  lines.push("## Component Manifest");
  lines.push(`Object type: ${manifest.objectType}`);
  if (manifest.generatorRequired) {
    lines.push("Generator: procedural");
  }

  // ── Parts ────────────────────────────────────────────────────────────────
  lines.push("");
  lines.push("### Parts");
  for (const comp of manifest.components) {
    const tags: string[] = [];
    if (comp.generatorTrigger) tags.push("[generator]");
    if (!comp.required)        tags.push("[optional]");
    const tagStr = tags.length > 0 ? `  ${tags.join(" ")}` : "";
    lines.push(`- ${comp.id} (${comp.canonicalType}) ×${comp.quantity}${tagStr}`);
    const sizeStr = formatSizeHint(comp.sizeHint);
    if (sizeStr) {
      lines.push(`  size: ${sizeStr}`);
    }
  }

  // ── Assembly hints ───────────────────────────────────────────────────────
  if (manifest.assemblyHints.length > 0) {
    lines.push("");
    lines.push("### Assembly");
    for (const hint of manifest.assemblyHints) {
      let line = `- ${hint.type}: ${hint.primary}`;
      if (hint.secondary !== undefined) line += ` → ${hint.secondary}`;
      if (hint.axis      !== undefined) line += `  [${hint.axis}]`;
      if (hint.value     !== undefined) {
        if      (hint.type === "radial_pattern") line += `  n=${hint.value}`;
        else if (hint.type === "clearance")      line += `  ${hint.value}mm gap`;
        else if (hint.type === "spacing")        line += `  ${hint.value}mm c-to-c`;
        else                                     line += `  value=${hint.value}`;
      }
      lines.push(line);
    }
  }

  return lines.join("\n");
}
