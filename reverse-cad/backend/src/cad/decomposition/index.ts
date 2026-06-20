/**
 * Public barrel for the Component Decomposition Engine.
 *
 * All downstream consumers (STEP 8 and beyond) should import exclusively
 * from this file rather than from individual sub-modules.
 *
 * No new business logic. No re-ordering of execution. Pure re-exports only.
 */

// ── STEP 1: Core types ───────────────────────────────────────────────────────
export { CANONICAL_TYPES, ASSEMBLY_HINT_TYPES } from "./types";
export type {
  CanonicalType,
  AssemblyHintType,
  SizeHint,
  ComponentSpec,
  AssemblyHint,
  DecompositionResult,
} from "./types";

// ── STEP 2: Validation and normalisation ─────────────────────────────────────
export {
  OBJECT_TYPE_ALIASES,
  normalizeObjectType,
  findParentDisc,
  validateManifest,
} from "./validate";

// ── STEP 3: Canonical few-shot examples ──────────────────────────────────────
export {
  EXAMPLE_SPUR_GEAR,
  EXAMPLE_BEVEL_GEAR,
  EXAMPLE_DEEP_GROOVE_BEARING,
  EXAMPLE_THRUST_BEARING,
  EXAMPLE_MOUNTAIN_BICYCLE,
  EXAMPLE_ROBOT_ARM,
  EXAMPLE_LAPTOP,
  EXAMPLE_VBELT_PULLEY,
  EXAMPLE_FLAT_BELT_PULLEY,
  CANONICAL_EXAMPLES,
} from "./examples";

// ── STEP 4: Decomposition system prompt ──────────────────────────────────────
export { DECOMP_SPEC } from "./spec";

// ── STEP 5: Async decomposition engine ───────────────────────────────────────
export type { DecomposeOptions } from "./decompose";
export { decompose } from "./decompose";

// ── STEP 6: Generation prompt builder ────────────────────────────────────────
export { buildGenerationPrompt } from "./prompt-builder";
