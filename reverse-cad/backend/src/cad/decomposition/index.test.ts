/**
 * STEP 7 — barrel re-export tests.
 *
 * Verifies that every public API from STEPs 1–6 is accessible through the
 * index.ts barrel, and that each export is the exact same reference as the
 * one exported from its source module (no wrapping, proxying, or mutation).
 *
 * The Anthropic SDK mock is required because decompose.ts (STEP 5) instantiates
 * `new Anthropic()` at module level — without ANTHROPIC_API_KEY the constructor
 * throws. The same pattern is used in decompose.test.ts.
 */

import { vi } from "vitest";

const mockCreate = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", () => ({
  // Must use a regular function (not arrow) so it can be invoked with `new`.
  default: vi.fn(function () {
    return { messages: { create: mockCreate } };
  }),
}));

import { describe, it, expect } from "vitest";

// ── Barrel imports (the thing under test) ────────────────────────────────────
import {
  CANONICAL_TYPES,
  ASSEMBLY_HINT_TYPES,
  OBJECT_TYPE_ALIASES,
  normalizeObjectType,
  findParentDisc,
  validateManifest,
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
  DECOMP_SPEC,
  decompose,
  buildGenerationPrompt,
} from "./index";

// ── Source imports for identity assertions ───────────────────────────────────
import {
  CANONICAL_TYPES as CANONICAL_TYPES_SRC,
  ASSEMBLY_HINT_TYPES as ASSEMBLY_HINT_TYPES_SRC,
} from "./types";
import {
  OBJECT_TYPE_ALIASES as OBJECT_TYPE_ALIASES_SRC,
  normalizeObjectType as normalizeObjectType_SRC,
  findParentDisc as findParentDisc_SRC,
  validateManifest as validateManifest_SRC,
} from "./validate";
import {
  EXAMPLE_SPUR_GEAR as EXAMPLE_SPUR_GEAR_SRC,
  EXAMPLE_BEVEL_GEAR as EXAMPLE_BEVEL_GEAR_SRC,
  EXAMPLE_DEEP_GROOVE_BEARING as EXAMPLE_DEEP_GROOVE_BEARING_SRC,
  EXAMPLE_THRUST_BEARING as EXAMPLE_THRUST_BEARING_SRC,
  EXAMPLE_MOUNTAIN_BICYCLE as EXAMPLE_MOUNTAIN_BICYCLE_SRC,
  EXAMPLE_ROBOT_ARM as EXAMPLE_ROBOT_ARM_SRC,
  EXAMPLE_LAPTOP as EXAMPLE_LAPTOP_SRC,
  EXAMPLE_VBELT_PULLEY as EXAMPLE_VBELT_PULLEY_SRC,
  EXAMPLE_FLAT_BELT_PULLEY as EXAMPLE_FLAT_BELT_PULLEY_SRC,
  CANONICAL_EXAMPLES as CANONICAL_EXAMPLES_SRC,
} from "./examples";
import { DECOMP_SPEC as DECOMP_SPEC_SRC } from "./spec";
import { decompose as decompose_SRC } from "./decompose";
import { buildGenerationPrompt as buildGenerationPrompt_SRC } from "./prompt-builder";

// ─────────────────────────────────────────────────────────────────────────────
// STEP 1 — core types (types.ts)
// ─────────────────────────────────────────────────────────────────────────────

describe("index barrel — STEP 1: types", () => {
  it("CANONICAL_TYPES is the same reference as types.ts", () => {
    expect(CANONICAL_TYPES).toBe(CANONICAL_TYPES_SRC);
  });

  it("CANONICAL_TYPES has exactly 44 entries", () => {
    expect(CANONICAL_TYPES).toHaveLength(44);
  });

  it("ASSEMBLY_HINT_TYPES is the same reference as types.ts", () => {
    expect(ASSEMBLY_HINT_TYPES).toBe(ASSEMBLY_HINT_TYPES_SRC);
  });

  it("ASSEMBLY_HINT_TYPES has exactly 8 entries", () => {
    expect(ASSEMBLY_HINT_TYPES).toHaveLength(8);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// STEP 2 — validation and normalisation (validate.ts)
// ─────────────────────────────────────────────────────────────────────────────

describe("index barrel — STEP 2: validate", () => {
  it("validateManifest is the same reference as validate.ts", () => {
    expect(validateManifest).toBe(validateManifest_SRC);
  });

  it("validateManifest returns null for invalid input via the barrel", () => {
    expect(validateManifest(null)).toBeNull();
    expect(validateManifest("not-an-object")).toBeNull();
  });

  it("normalizeObjectType is the same reference as validate.ts", () => {
    expect(normalizeObjectType).toBe(normalizeObjectType_SRC);
  });

  it("normalizeObjectType works via the barrel", () => {
    expect(normalizeObjectType("spur_gear")).toBe("gear");
    expect(normalizeObjectType("ball_bearing")).toBe("bearing");
  });

  it("findParentDisc is the same reference as validate.ts", () => {
    expect(findParentDisc).toBe(findParentDisc_SRC);
  });

  it("OBJECT_TYPE_ALIASES is the same reference as validate.ts", () => {
    expect(OBJECT_TYPE_ALIASES).toBe(OBJECT_TYPE_ALIASES_SRC);
  });

  it("OBJECT_TYPE_ALIASES is a non-empty object", () => {
    expect(typeof OBJECT_TYPE_ALIASES).toBe("object");
    expect(Object.keys(OBJECT_TYPE_ALIASES).length).toBeGreaterThan(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// STEP 3 — canonical few-shot examples (examples.ts)
// ─────────────────────────────────────────────────────────────────────────────

describe("index barrel — STEP 3: examples", () => {
  it("CANONICAL_EXAMPLES is the same reference as examples.ts", () => {
    expect(CANONICAL_EXAMPLES).toBe(CANONICAL_EXAMPLES_SRC);
  });

  it("CANONICAL_EXAMPLES contains exactly 9 entries", () => {
    expect(CANONICAL_EXAMPLES).toHaveLength(9);
  });

  it("EXAMPLE_SPUR_GEAR is the same reference as examples.ts", () => {
    expect(EXAMPLE_SPUR_GEAR).toBe(EXAMPLE_SPUR_GEAR_SRC);
  });

  it("EXAMPLE_BEVEL_GEAR is the same reference as examples.ts", () => {
    expect(EXAMPLE_BEVEL_GEAR).toBe(EXAMPLE_BEVEL_GEAR_SRC);
  });

  it("EXAMPLE_DEEP_GROOVE_BEARING is the same reference as examples.ts", () => {
    expect(EXAMPLE_DEEP_GROOVE_BEARING).toBe(EXAMPLE_DEEP_GROOVE_BEARING_SRC);
  });

  it("EXAMPLE_THRUST_BEARING is the same reference as examples.ts", () => {
    expect(EXAMPLE_THRUST_BEARING).toBe(EXAMPLE_THRUST_BEARING_SRC);
  });

  it("EXAMPLE_MOUNTAIN_BICYCLE is the same reference as examples.ts", () => {
    expect(EXAMPLE_MOUNTAIN_BICYCLE).toBe(EXAMPLE_MOUNTAIN_BICYCLE_SRC);
  });

  it("EXAMPLE_ROBOT_ARM is the same reference as examples.ts", () => {
    expect(EXAMPLE_ROBOT_ARM).toBe(EXAMPLE_ROBOT_ARM_SRC);
  });

  it("EXAMPLE_LAPTOP is the same reference as examples.ts", () => {
    expect(EXAMPLE_LAPTOP).toBe(EXAMPLE_LAPTOP_SRC);
  });

  it("EXAMPLE_VBELT_PULLEY is the same reference as examples.ts", () => {
    expect(EXAMPLE_VBELT_PULLEY).toBe(EXAMPLE_VBELT_PULLEY_SRC);
  });

  it("EXAMPLE_FLAT_BELT_PULLEY is the same reference as examples.ts", () => {
    expect(EXAMPLE_FLAT_BELT_PULLEY).toBe(EXAMPLE_FLAT_BELT_PULLEY_SRC);
  });

  it("each individual EXAMPLE_* is a member of CANONICAL_EXAMPLES", () => {
    const individuals = [
      EXAMPLE_SPUR_GEAR, EXAMPLE_BEVEL_GEAR, EXAMPLE_DEEP_GROOVE_BEARING,
      EXAMPLE_THRUST_BEARING, EXAMPLE_MOUNTAIN_BICYCLE, EXAMPLE_ROBOT_ARM,
      EXAMPLE_LAPTOP, EXAMPLE_VBELT_PULLEY, EXAMPLE_FLAT_BELT_PULLEY,
    ];
    for (const ex of individuals) {
      expect(CANONICAL_EXAMPLES).toContain(ex);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// STEP 4 — decomposition system prompt (spec.ts)
// ─────────────────────────────────────────────────────────────────────────────

describe("index barrel — STEP 4: spec", () => {
  it("DECOMP_SPEC is the same reference as spec.ts", () => {
    expect(DECOMP_SPEC).toBe(DECOMP_SPEC_SRC);
  });

  it("DECOMP_SPEC is a non-empty string exceeding 1000 characters", () => {
    expect(typeof DECOMP_SPEC).toBe("string");
    expect(DECOMP_SPEC.length).toBeGreaterThan(1000);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// STEP 5 — async decomposition engine (decompose.ts)
// ─────────────────────────────────────────────────────────────────────────────

describe("index barrel — STEP 5: decompose", () => {
  it("decompose is the same reference as decompose.ts", () => {
    expect(decompose).toBe(decompose_SRC);
  });

  it("decompose is a function", () => {
    expect(typeof decompose).toBe("function");
  });

  it("decompose returns a Promise when called", () => {
    mockCreate.mockResolvedValueOnce({
      content: [{ type: "text", text: "null" }],
    });
    const result = decompose("gear");
    expect(result).toBeInstanceOf(Promise);
    return result; // let the Promise resolve cleanly
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// STEP 6 — generation prompt builder (prompt-builder.ts)
// ─────────────────────────────────────────────────────────────────────────────

describe("index barrel — STEP 6: prompt-builder", () => {
  it("buildGenerationPrompt is the same reference as prompt-builder.ts", () => {
    expect(buildGenerationPrompt).toBe(buildGenerationPrompt_SRC);
  });

  it("buildGenerationPrompt is a function", () => {
    expect(typeof buildGenerationPrompt).toBe("function");
  });

  it("buildGenerationPrompt works via the barrel", () => {
    expect(buildGenerationPrompt("coffee mug", null)).toBe(
      "Create a 3D model: coffee mug",
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Completeness — all 19 runtime-visible names are exported
// ─────────────────────────────────────────────────────────────────────────────

describe("index barrel — completeness", () => {
  it("exports exactly 19 runtime-visible names", async () => {
    const barrel = await import("./index.js");
    const exported = Object.keys(barrel).sort();
    const expected = [
      "ASSEMBLY_HINT_TYPES",
      "CANONICAL_EXAMPLES",
      "CANONICAL_TYPES",
      "DECOMP_SPEC",
      "EXAMPLE_BEVEL_GEAR",
      "EXAMPLE_DEEP_GROOVE_BEARING",
      "EXAMPLE_FLAT_BELT_PULLEY",
      "EXAMPLE_LAPTOP",
      "EXAMPLE_MOUNTAIN_BICYCLE",
      "EXAMPLE_ROBOT_ARM",
      "EXAMPLE_SPUR_GEAR",
      "EXAMPLE_THRUST_BEARING",
      "EXAMPLE_VBELT_PULLEY",
      "OBJECT_TYPE_ALIASES",
      "buildGenerationPrompt",
      "decompose",
      "findParentDisc",
      "normalizeObjectType",
      "validateManifest",
    ].sort();
    expect(exported).toEqual(expected);
  });
});
