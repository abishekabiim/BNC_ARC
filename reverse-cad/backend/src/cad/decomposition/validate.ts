import {
  CANONICAL_TYPES,
  ASSEMBLY_HINT_TYPES,
  type CanonicalType,
  type AssemblyHintType,
  type SizeHint,
  type ComponentSpec,
  type AssemblyHint,
  type DecompositionResult,
} from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Object type normalisation table
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Maps underscore-normalised prompt variants to their canonical object class.
 * Keys use underscores only — normalizeObjectType converts spaces and hyphens
 * to underscores before the first lookup, so each variant needs only one entry.
 */
export const OBJECT_TYPE_ALIASES: Record<string, string> = {
  // ── Gear ────────────────────────────────────────────────────────────────────
  spur_gear:                      "gear",
  helical_gear:                   "gear",
  bevel_gear:                     "gear",
  spiral_bevel_gear:              "gear",
  worm_gear:                      "gear",
  planetary_gear:                 "gear",
  rack_gear:                      "gear",
  pinion:                         "gear",
  sprocket:                       "gear",
  gear_wheel:                     "gear",

  // ── Bearing ─────────────────────────────────────────────────────────────────
  ball_bearing:                   "bearing",
  deep_groove_ball_bearing:       "bearing",
  angular_contact_bearing:        "bearing",
  roller_bearing:                 "bearing",
  cylindrical_roller_bearing:     "bearing",
  needle_bearing:                 "bearing",
  thrust_bearing:                 "bearing",
  tapered_roller_bearing:         "bearing",
  miniature_bearing:              "bearing",

  // ── Bicycle ─────────────────────────────────────────────────────────────────
  cycle:                          "bicycle",
  mountain_cycle:                 "bicycle",
  mountain_bicycle:               "bicycle",
  mountain_bike:                  "bicycle",
  mtb:                            "bicycle",
  road_bicycle:                   "bicycle",
  road_bike:                      "bicycle",
  road_cycle:                     "bicycle",
  gravel_bike:                    "bicycle",
  city_bike:                      "bicycle",
  hybrid_bike:                    "bicycle",
  bmx:                            "bicycle",
  bmx_bike:                       "bicycle",
  bike:                           "bicycle",
  e_bike:                         "bicycle",
  ebike:                          "bicycle",
  electric_bike:                  "bicycle",
  electric_cycle:                 "bicycle",

  // ── Robot arm ───────────────────────────────────────────────────────────────
  robotic_arm:                    "robot_arm",
  "6_axis_robot_arm":             "robot_arm",
  "6_axis_industrial_robot_arm":  "robot_arm",
  "6_dof_robot_arm":              "robot_arm",
  industrial_robot_arm:           "robot_arm",
  robotic_manipulator:            "robot_arm",
  mechanical_arm:                 "robot_arm",
  articulated_arm:                "robot_arm",
  cobot:                          "robot_arm",
  collaborative_robot:            "robot_arm",

  // ── Laptop ──────────────────────────────────────────────────────────────────
  gaming_laptop:                  "laptop",
  notebook:                       "laptop",
  notebook_computer:              "laptop",
  ultrabook:                      "laptop",
  macbook:                        "laptop",
  chromebook:                     "laptop",
  "2_in_1_laptop":                "laptop",
  convertible_laptop:             "laptop",

  // ── Pulley ──────────────────────────────────────────────────────────────────
  v_belt_pulley:                  "pulley",
  v_pulley:                       "pulley",
  flat_belt_pulley:               "pulley",
  timing_pulley:                  "pulley",
  synchronous_pulley:             "pulley",
  rope_pulley:                    "pulley",
  idler_pulley:                   "pulley",
  sheave:                         "pulley",
  block_pulley:                   "pulley",

  // ── Hand-tool stub (P0 — prevents G7 null-cascade; replaced by PR-B2 family) ─
  wrench:                         "generic_tool",
  spanner:                        "generic_tool",
  socket_wrench:                  "generic_tool",
  combination_wrench:             "generic_tool",

  // ── Aircraft stub (P0 — prevents G7 null-cascade; replaced by PR-B2 family) ──
  airplane:                       "aircraft_stub",
  jet:                            "aircraft_stub",
  aircraft:                       "aircraft_stub",
  plane:                          "aircraft_stub",
  airliner:                       "aircraft_stub",
  fighter_jet:                    "aircraft_stub",
};

/**
 * Converts a raw prompt string to a canonical object class.
 * Spaces and hyphens become underscores before the alias lookup.
 * Returns the trimmed, lowercased input unchanged if no alias is found.
 */
export function normalizeObjectType(raw: string): string {
  const key = raw.toLowerCase().trim().replace(/[\s-]+/g, "_");
  return (
    OBJECT_TYPE_ALIASES[key] ??
    OBJECT_TYPE_ALIASES[raw.toLowerCase().trim()] ??
    raw.toLowerCase().trim()
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Parent disc lookup (Rule G5)
// ─────────────────────────────────────────────────────────────────────────────

const PARENT_DISC_TYPES: ReadonlyArray<CanonicalType> = [
  "pulley_disc",
  "bearing_outer_race",
  "gear_disc",
  "disc",
];

/**
 * Finds the structural disc component that a bore passes through.
 * When multiple disc-type candidates exist the one with the largest radius
 * (outermost = structural parent) is returned.
 * Returns null when no disc-type component is present.
 */
export function findParentDisc(
  components: ComponentSpec[],
  bore: ComponentSpec
): ComponentSpec | null {
  const candidates = components.filter(
    (c) =>
      c !== bore &&
      (PARENT_DISC_TYPES as readonly string[]).includes(c.canonicalType)
  );
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];
  return candidates.reduce((best, c) =>
    (c.sizeHint.radius ?? 0) > (best.sizeHint.radius ?? 0) ? c : best
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Domain mismatch gate (Rule G7)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The 8 object families exempt from the G7 domain mismatch gate.
 * The original 6 are trained families; generic_tool and aircraft_stub are
 * P0 stubs that prevent G7 null-cascades until PR-B2 proper families land.
 */
const KNOWN_FAMILIES: ReadonlySet<string> = new Set([
  "gear", "bearing", "bicycle", "robot_arm", "laptop", "pulley",
  "generic_tool", "aircraft_stub",
]);

/**
 * The 32 canonical types that are exclusive to a specific trained family.
 * Presence of any of these in a manifest for an unknown-family object
 * indicates cross-domain contamination from the decomposition LLM.
 *
 * Generic structural types (wheel, frame_tube, shaft, hub, bore, disc,
 * plate, box_body) and fallback types (cylinder_generic, box_generic,
 * sphere_generic, cone_frustum) are intentionally excluded — they are
 * valid geometry hints for any object.
 */
const FAMILY_SPECIFIC_TYPES: ReadonlySet<CanonicalType> = new Set<CanonicalType>([
  // Gear
  "gear_disc", "gear_hub", "gear_tooth",
  // Bearing
  "bearing_outer_race", "bearing_inner_race", "bearing_ball", "bearing_cage",
  // Bicycle
  "fork_blade", "fork_crown", "fork_stanchion", "fork_lower",
  "handlebar", "seat", "crank_arm", "pedal",
  // Robot arm
  "base_plate", "joint_body", "link_segment", "gripper_jaw", "wrist_body", "tool_flange",
  // Laptop
  "laptop_chassis", "keyboard_deck", "lid_body", "screen_panel", "trackpad", "hinge_barrel",
  // Pulley
  "pulley_disc", "pulley_flange", "spoke", "belt_groove", "v_groove_element",
]);

// ─────────────────────────────────────────────────────────────────────────────
// Internal type guards
// ─────────────────────────────────────────────────────────────────────────────

function isCanonicalType(v: unknown): v is CanonicalType {
  return typeof v === "string" && (CANONICAL_TYPES as readonly string[]).includes(v);
}

function isAssemblyHintType(v: unknown): v is AssemblyHintType {
  return typeof v === "string" && (ASSEMBLY_HINT_TYPES as readonly string[]).includes(v);
}

// ─────────────────────────────────────────────────────────────────────────────
// Internal field validators
// ─────────────────────────────────────────────────────────────────────────────

function parseSizeHint(raw: Record<string, unknown>): SizeHint | null {
  const result: SizeHint = {};
  const fields: (keyof SizeHint)[] = ["width", "depth", "height", "radius"];
  for (const field of fields) {
    const val = raw[field];
    if (val !== undefined) {
      if (typeof val !== "number") return null;
      result[field] = val;
    }
  }
  return result;
}

function parseComponent(raw: unknown): ComponentSpec | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj["id"] !== "string" || obj["id"].length === 0) return null;
  if (!isCanonicalType(obj["canonicalType"])) return null;
  if (typeof obj["quantity"] !== "number" || obj["quantity"] < 1) return null;
  if (typeof obj["required"] !== "boolean") return null;
  if (obj["sizeHint"] === null || typeof obj["sizeHint"] !== "object" || Array.isArray(obj["sizeHint"])) return null;
  if (typeof obj["generatorTrigger"] !== "boolean") return null;

  const sizeHint = parseSizeHint(obj["sizeHint"] as Record<string, unknown>);
  if (sizeHint === null) return null;

  return {
    id: obj["id"],
    canonicalType: obj["canonicalType"],
    quantity: obj["quantity"],
    required: obj["required"],
    sizeHint,
    generatorTrigger: obj["generatorTrigger"],
  };
}

function parseHint(raw: unknown): AssemblyHint | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (!isAssemblyHintType(obj["type"])) return null;
  if (typeof obj["primary"] !== "string" || obj["primary"].length === 0) return null;

  const hint: AssemblyHint = { type: obj["type"], primary: obj["primary"] };

  if (obj["secondary"] !== undefined) {
    if (typeof obj["secondary"] !== "string") return null;
    hint.secondary = obj["secondary"];
  }
  if (obj["axis"] !== undefined) {
    if (obj["axis"] !== "x" && obj["axis"] !== "y" && obj["axis"] !== "z") return null;
    hint.axis = obj["axis"] as "x" | "y" | "z";
  }
  if (obj["value"] !== undefined) {
    if (typeof obj["value"] !== "number") return null;
    hint.value = obj["value"];
  }

  return hint;
}

// ─────────────────────────────────────────────────────────────────────────────
// validateManifest — main entry point
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Validates and normalises a raw unknown value into a DecompositionResult.
 *
 * Returns null when:
 *   - Input is not a non-null object
 *   - Any required top-level field is missing or wrong type
 *   - Any component has an invalid canonicalType or missing field
 *   - Any assembly hint has an invalid type or axis
 *   - components array is empty (Rule G6)
 *   - objectType is outside the 6 trained families AND any component uses a
 *     family-specific canonicalType — cross-domain contamination (Rule G7)
 *
 * Enforcement rules applied to fresh copies of validated input:
 *   G1: gear_disc.generatorTrigger  → forced true
 *   G2: gear_tooth.generatorTrigger → forced true
 *   G3: bearing_ball.generatorTrigger → forced true
 *   G4: generatorRequired recomputed from components (LLM value never trusted)
 *   G5: bore.height clamped to parentDisc.height+3 when bore.height > parentDisc.height+5
 *   G6: components.length === 0 → return null
 *   G7: objectType not in KNOWN_FAMILIES (8 entries) + any family-specific component → return null
 */
export function validateManifest(raw: unknown): DecompositionResult | null {
  // Structural guard
  if (raw === null || raw === undefined || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;

  if (typeof obj["objectType"] !== "string") return null;
  const normalizedObjectType = normalizeObjectType(obj["objectType"]);
  if (!Array.isArray(obj["components"])) return null;
  if (!Array.isArray(obj["assemblyHints"])) return null;
  if (typeof obj["generatorRequired"] !== "boolean") return null;

  // G6: empty manifest
  if ((obj["components"] as unknown[]).length === 0) return null;

  // Validate and copy components
  const components: ComponentSpec[] = [];
  for (const rawComp of obj["components"] as unknown[]) {
    const comp = parseComponent(rawComp);
    if (comp === null) return null;
    components.push(comp);
  }

  // Validate and copy assembly hints
  const assemblyHints: AssemblyHint[] = [];
  for (const rawHint of obj["assemblyHints"] as unknown[]) {
    const hint = parseHint(rawHint);
    if (hint === null) return null;
    assemblyHints.push(hint);
  }

  // G7: domain mismatch gate — reject manifests where an out-of-family object
  // has components typed with vocabulary exclusive to a known domain.
  if (
    !KNOWN_FAMILIES.has(normalizedObjectType) &&
    components.some((c) => FAMILY_SPECIFIC_TYPES.has(c.canonicalType))
  ) {
    return null;
  }

  // G1, G2, G3: force generatorTrigger for procedural types
  for (const comp of components) {
    if (
      comp.canonicalType === "gear_disc" ||
      comp.canonicalType === "gear_tooth" ||
      comp.canonicalType === "bearing_ball"
    ) {
      comp.generatorTrigger = true;
    }
  }

  // G5: clamp bore height relative to its parent disc
  for (const comp of components) {
    if (comp.canonicalType === "bore") {
      const parent = findParentDisc(components, comp);
      if (
        parent !== null &&
        comp.sizeHint.height !== undefined &&
        parent.sizeHint.height !== undefined &&
        comp.sizeHint.height > parent.sizeHint.height + 5
      ) {
        comp.sizeHint.height = parent.sizeHint.height + 3;
      }
    }
  }

  // G4: recompute generatorRequired — never trust the decomposition LLM's value
  const generatorRequired = components.some((c) => c.generatorTrigger);

  return {
    objectType: normalizedObjectType,
    components,
    assemblyHints,
    generatorRequired,
  };
}
