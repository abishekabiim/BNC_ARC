import type { DecompositionResult, DesignIntent, SizeHint } from "./types";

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

  // ── Engineering brief (injected only when design intent was inferred) ────────
  if (manifest.engineeringIntent !== undefined) {
    lines.push(...buildEngineeringBrief(manifest.engineeringIntent));
  }

  return lines.join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// Engineering brief builder — converts DesignIntent to prompt lines
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Converts a DesignIntent into a block of prompt lines that instruct the
 * CadQuery generation LLM on manufacturing rules, required features,
 * feature build order, internal architecture, and quality constraints.
 *
 * Returns an array of lines (no trailing newline).
 * The block is appended after the Parts / Assembly sections.
 */
function buildEngineeringBrief(intent: DesignIntent): string[] {
  const lines: string[] = [""];

  // ── Header ──────────────────────────────────────────────────────────────────
  lines.push("## Engineering Brief");

  const mfg =
    intent.manufacturingProcess !== "unknown"
      ? intent.manufacturingProcess.replace(/_/g, " ")
      : "unknown";
  const mat =
    intent.materialFamily !== "unknown"
      ? ` (${intent.materialFamily})`
      : "";

  lines.push(
    `Category: ${intent.productCategory.replace(/_/g, " ")} | Manufacturing: ${mfg}${mat}`,
  );

  // Wall thickness + draft line (only when applicable)
  const wallLine: string[] = [];
  if (intent.wallThicknessMm > 0) {
    wallLine.push(
      `Wall: ${intent.wallThicknessMm}mm — build outer form first, then .shell(-${intent.wallThicknessMm})`,
    );
  }
  if (intent.draftAngleDeg > 0) {
    wallLine.push(`Draft: ${intent.draftAngleDeg}° on vertical faces perpendicular to mold pull`);
  }
  if (intent.primaryFilletRadiusMm > 0) {
    wallLine.push(
      `Fillet: ${intent.primaryFilletRadiusMm}mm external / ${intent.minFilletRadiusMm}mm functional slots`,
    );
  }
  if (wallLine.length > 0) {
    lines.push(wallLine.join(" | "));
  }

  // ── Required engineering features ───────────────────────────────────────────
  if (intent.requiredFeatures.length > 0) {
    lines.push("");
    lines.push("### Required Engineering Features — ALL must appear in generated code");
    intent.requiredFeatures.forEach((feat, i) => {
      lines.push(`${i + 1}. ${feat}`);
    });
  }

  // ── Feature build order ─────────────────────────────────────────────────────
  if (intent.featureBuildOrder.length > 0) {
    lines.push("");
    lines.push("### Feature Build Order");
    lines.push(intent.featureBuildOrder.join(" → "));
  }

  // ── Internal architecture ───────────────────────────────────────────────────
  if (intent.internalModules.length > 0) {
    lines.push("");
    lines.push("### Internal Architecture — model cavities / bores to accommodate these");
    for (const mod of intent.internalModules) {
      lines.push(`- ${mod}`);
    }
  }

  // ── Assembly strategy ───────────────────────────────────────────────────────
  const asmMethod = intent.assemblyMethod.replace(/_/g, " ");
  const fastening = intent.fasteningStrategy.replace(/_/g, " ");
  const sym = intent.symmetryPlane !== "none"
    ? `Symmetry: mirror across ${intent.symmetryPlane} plane`
    : "";
  const asmParts = [
    `Method: ${asmMethod}`,
    `Fastening: ${fastening}`,
    ...(sym ? [sym] : []),
  ];
  lines.push("");
  lines.push("### Assembly Strategy");
  lines.push(asmParts.join(" | "));

  // ── Quality constraints ──────────────────────────────────────────────────────
  lines.push("");
  lines.push("### Quality Constraints");
  lines.push(`- Minimum ${intent.minPartCount} entries in PARTS dict`);
  lines.push("- No solid bounding boxes — every outer surface must have visible feature detail");
  if (intent.wallThicknessMm > 0) {
    lines.push(
      `- Shell required: .shell(-${intent.wallThicknessMm}) on outer housing before adding internal features`,
    );
  }
  if (intent.manufacturingNote) {
    lines.push(`- ${intent.manufacturingNote}`);
  }

  // ── Ergonomic requirements ───────────────────────────────────────────────────
  if (intent.ergonomicNote) {
    lines.push("");
    lines.push("### Ergonomic / Dimensional Requirements");
    lines.push(intent.ergonomicNote);
  }

  return lines;
}
