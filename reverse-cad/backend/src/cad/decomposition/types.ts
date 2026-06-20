/**
 * All TypeScript interfaces, union types, and runtime-iterable const arrays
 * for the Component Decomposition Engine.
 *
 * No runtime logic. No imports. Zero side effects.
 * Every other file in this module imports from here.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Canonical component type vocabulary
// ─────────────────────────────────────────────────────────────────────────────

/**
 * All 44 canonical component type values as a runtime-iterable const array.
 * Used by validate.ts for membership checks: (CANONICAL_TYPES as readonly string[]).includes(x)
 * Used by tests to assert vocabulary completeness.
 */
export const CANONICAL_TYPES = [
  // ── Generic structural ────────────────────────────────────────────────────
  "wheel",          // disc rotated to horizontal — fixed topology, scale only
  "frame_tube",     // cylindrical structural member — any orientation
  "shaft",          // rotating cylindrical rod
  "hub",            // central cylinder connecting shaft to disc
  "bore",           // cylindrical void — always subtracted from parent
  "disc",           // flat cylinder (height << radius)
  "plate",          // flat rectangular solid
  "box_body",       // generic rectangular enclosure

  // ── Gear ─────────────────────────────────────────────────────────────────
  "gear_disc",      // toothed rim — generatorTrigger ALWAYS true
  "gear_hub",       // gear center cylinder
  "gear_tooth",     // single tooth instance — generatorTrigger ALWAYS true

  // ── Bearing ───────────────────────────────────────────────────────────────
  "bearing_outer_race", // outer ring
  "bearing_inner_race", // inner ring
  "bearing_ball",       // rolling element sphere — generatorTrigger ALWAYS true
  "bearing_cage",       // optional ball separator ring

  // ── Bicycle ───────────────────────────────────────────────────────────────
  "fork_blade",     // solid fork arm — rigid (non-suspension) forks only
  "fork_crown",     // arch connecting fork legs to steerer tube (suspension fork)
  "fork_stanchion", // inner sliding tube of suspension fork — upper portion
  "fork_lower",     // outer fixed leg of suspension fork — lower portion
  "handlebar",      // horizontal steering bar
  "seat",           // saddle body
  "crank_arm",      // pedal crank
  "pedal",          // foot contact platform

  // ── Robot arm ─────────────────────────────────────────────────────────────
  "base_plate",     // fixed mounting base
  "joint_body",     // rotation joint housing (shoulder, elbow, wrist axes)
  "link_segment",   // rigid arm link between joints
  "gripper_jaw",    // single end-effector finger
  "wrist_body",     // wrist joint housing — combined multi-axis wrist unit
  "tool_flange",    // end effector mounting plate — industrial robot terminus

  // ── Laptop ────────────────────────────────────────────────────────────────
  "laptop_chassis", // main body / base enclosure
  "keyboard_deck",  // recessed keyboard platform
  "lid_body",       // screen enclosure panel
  "screen_panel",   // inner display surface
  "trackpad",       // touch input surface
  "hinge_barrel",   // cylindrical pivot connecting chassis to lid

  // ── Pulley ────────────────────────────────────────────────────────────────
  "pulley_disc",    // main wheel body
  "pulley_flange",  // belt retention rim — flat-belt pulleys
  "spoke",          // structural arm from hub to rim
  "belt_groove",    // generic circumferential groove (flat or round belt)
  "v_groove_element", // V-shaped circumferential groove — V-belt pulleys only

  // ── Fallback ──────────────────────────────────────────────────────────────
  "cylinder_generic", // unclassified cylinder
  "box_generic",      // unclassified box
  "sphere_generic",   // unclassified sphere
  "cone_frustum",     // tapered cylinder — also used as subtractive groove element
] as const;

/** Union of all 44 canonical component type string literals. */
export type CanonicalType = (typeof CANONICAL_TYPES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// Assembly hint type vocabulary
// ─────────────────────────────────────────────────────────────────────────────

/**
 * All 8 assembly hint type values as a runtime-iterable const array.
 */
export const ASSEMBLY_HINT_TYPES = [
  "ground_contact", // primary component base sits at z=0
  "axis_alignment", // primary and secondary share the specified axis
  "stacked",        // secondary.base = primary.base + primary.height
  "connects",       // secondary attaches to the end of primary (chain link)
  "symmetric",      // secondary mirrors primary across the Y=0 plane
  "radial_pattern", // value=N instances at 360/N degree intervals around Z
  "clearance",      // value=mm gap maintained between primary and secondary
  "spacing",        // value=mm fixed center-to-center distance
] as const;

/** Union of all 8 assembly hint type string literals. */
export type AssemblyHintType = (typeof ASSEMBLY_HINT_TYPES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// Core interfaces
// ─────────────────────────────────────────────────────────────────────────────

/** Approximate physical dimensions in millimetres. All fields optional. */
export interface SizeHint {
  width?: number;   // mm — X dimension for box-like components
  depth?: number;   // mm — Y dimension for box-like components
  height?: number;  // mm — Z dimension / cylinder height
  radius?: number;  // mm — cylinder or sphere radius
}

/** A single component in the decomposition manifest. */
export interface ComponentSpec {
  /** Unique identifier within the manifest: "rear_wheel", "down_tube" */
  id: string;
  /** Controlled vocabulary type. Must be a member of CANONICAL_TYPES. */
  canonicalType: CanonicalType;
  /** Number of identical instances. Always >= 1. */
  quantity: number;
  /** If false, the LLM may omit this component when the prompt doesn't imply it. */
  required: boolean;
  /** Approximate dimensions used to guide the generation LLM. */
  sizeHint: SizeHint;
  /**
   * If true, Phase 3 procedural generator will produce this component's geometry
   * instead of the LLM. Forced to true by validate.ts for gear_disc, gear_tooth,
   * and bearing_ball regardless of what the decomposition LLM returns.
   */
  generatorTrigger: boolean;
}

/** A spatial or structural relationship between two components. */
export interface AssemblyHint {
  type: AssemblyHintType;
  /** Component id of the primary (source) participant. */
  primary: string;
  /** Component id of the secondary (target) participant. Omitted for self-referential hints. */
  secondary?: string;
  /** Axis for axis_alignment hints. */
  axis?: "x" | "y" | "z";
  /** Numeric constraint: mm distance for clearance/spacing, count for radial_pattern. */
  value?: number;
}

/** The full structured output of the Component Decomposition Engine. */
export interface DecompositionResult {
  /**
   * Normalised object category: "gear", "bearing", "bicycle", "robot_arm",
   * "laptop", "pulley", or an arbitrary string for unknown objects.
   * Always normalised by validate.ts before returning (e.g. "spur_gear" → "gear").
   */
  objectType: string;
  /** Ordered list of components — structural members first, detail last. */
  components: ComponentSpec[];
  assemblyHints: AssemblyHint[];
  /**
   * True if any component has generatorTrigger === true.
   * Always recomputed by validate.ts — never trusted from the decomposition LLM.
   */
  generatorRequired: boolean;
}
