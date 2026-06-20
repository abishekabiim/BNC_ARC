import { describe, it, expect } from "vitest";
import { buildGenerationPrompt } from "./prompt-builder";
import type { DecompositionResult } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Shared fixtures
// ─────────────────────────────────────────────────────────────────────────────

/** Minimal valid manifest — single required component, no assembly hints. */
const minimalManifest: DecompositionResult = {
  objectType: "gear",
  components: [
    {
      id: "rim",
      canonicalType: "gear_disc",
      quantity: 1,
      required: true,
      sizeHint: { height: 20, radius: 60 },
      generatorTrigger: true,
    },
  ],
  assemblyHints: [],
  generatorRequired: true,
};

/** Full gear manifest used in the exact-output integration test. */
const gearManifest: DecompositionResult = {
  objectType: "gear",
  components: [
    {
      id: "rim",
      canonicalType: "gear_disc",
      quantity: 1,
      required: true,
      sizeHint: { height: 20, radius: 60 },
      generatorTrigger: true,
    },
    {
      id: "hub",
      canonicalType: "gear_hub",
      quantity: 1,
      required: true,
      sizeHint: { height: 20, radius: 15 },
      generatorTrigger: false,
    },
    {
      id: "bore",
      canonicalType: "bore",
      quantity: 1,
      required: false,
      sizeHint: { height: 23, radius: 8 },
      generatorTrigger: false,
    },
  ],
  assemblyHints: [
    { type: "ground_contact", primary: "rim" },
    { type: "axis_alignment", primary: "rim", secondary: "hub", axis: "z" },
    { type: "axis_alignment", primary: "rim", secondary: "bore", axis: "z" },
  ],
  generatorRequired: true,
};

// ─────────────────────────────────────────────────────────────────────────────
// 1. Null manifest — no decomposition context
// ─────────────────────────────────────────────────────────────────────────────

describe("buildGenerationPrompt — null manifest", () => {
  it("returns exactly the baseline string when manifest is null", () => {
    expect(buildGenerationPrompt("coffee mug", null)).toBe(
      "Create a 3D model: coffee mug",
    );
  });

  it("embeds the prompt verbatim in the baseline string", () => {
    const result = buildGenerationPrompt("6-axis robot arm", null);
    expect(result).toBe("Create a 3D model: 6-axis robot arm");
  });

  it("produces no manifest section headers when manifest is null", () => {
    const result = buildGenerationPrompt("table", null);
    expect(result).not.toContain("##");
    expect(result).not.toContain("###");
    expect(result).not.toContain("Object type");
  });

  it("produces no newlines when manifest is null", () => {
    const result = buildGenerationPrompt("gear", null);
    expect(result.includes("\n")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Manifest present — header section
// ─────────────────────────────────────────────────────────────────────────────

describe("buildGenerationPrompt — header section", () => {
  it("prompt line is the first line of the output", () => {
    const result = buildGenerationPrompt("spur gear", gearManifest);
    expect(result.split("\n")[0]).toBe("Create a 3D model: spur gear");
  });

  it("contains the object type from the manifest", () => {
    const result = buildGenerationPrompt("spur gear", gearManifest);
    expect(result).toContain("Object type: gear");
  });

  it("contains Generator line when generatorRequired is true", () => {
    const result = buildGenerationPrompt("spur gear", gearManifest);
    expect(result).toContain("Generator: procedural");
  });

  it("omits Generator line when generatorRequired is false", () => {
    const manifest: DecompositionResult = {
      ...minimalManifest,
      generatorRequired: false,
      components: [
        {
          id: "body",
          canonicalType: "box_body",
          quantity: 1,
          required: true,
          sizeHint: { width: 200, depth: 100, height: 50 },
          generatorTrigger: false,
        },
      ],
    };
    const result = buildGenerationPrompt("enclosure", manifest);
    expect(result).not.toContain("Generator: procedural");
  });

  it("contains the ## Component Manifest heading", () => {
    const result = buildGenerationPrompt("gear", minimalManifest);
    expect(result).toContain("## Component Manifest");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Manifest present — parts section
// ─────────────────────────────────────────────────────────────────────────────

describe("buildGenerationPrompt — parts section", () => {
  it("contains the ### Parts heading", () => {
    const result = buildGenerationPrompt("gear", minimalManifest);
    expect(result).toContain("### Parts");
  });

  it("lists component id, canonicalType and quantity", () => {
    const result = buildGenerationPrompt("gear", gearManifest);
    expect(result).toContain("- rim (gear_disc) ×1");
    expect(result).toContain("- hub (gear_hub) ×1");
  });

  it("shows quantity > 1 correctly", () => {
    const manifest: DecompositionResult = {
      objectType: "bearing",
      components: [
        {
          id: "ball",
          canonicalType: "bearing_ball",
          quantity: 8,
          required: true,
          sizeHint: { radius: 3 },
          generatorTrigger: true,
        },
      ],
      assemblyHints: [],
      generatorRequired: true,
    };
    const result = buildGenerationPrompt("ball bearing", manifest);
    expect(result).toContain("- ball (bearing_ball) ×8");
  });

  it("appends [generator] tag when generatorTrigger is true", () => {
    const result = buildGenerationPrompt("gear", gearManifest);
    expect(result).toContain("- rim (gear_disc) ×1  [generator]");
  });

  it("omits [generator] tag when generatorTrigger is false", () => {
    const result = buildGenerationPrompt("gear", gearManifest);
    // hub has generatorTrigger=false and required=true → no tags at all
    expect(result).toContain("- hub (gear_hub) ×1\n");
  });

  it("appends [optional] tag when required is false", () => {
    const result = buildGenerationPrompt("gear", gearManifest);
    expect(result).toContain("- bore (bore) ×1  [optional]");
  });

  it("omits [optional] tag when required is true", () => {
    const result = buildGenerationPrompt("gear", gearManifest);
    // hub is required=true → should NOT have [optional]
    expect(result).not.toContain("- hub (gear_hub) ×1  [optional]");
  });

  it("shows both [generator] and [optional] when both flags are set", () => {
    const manifest: DecompositionResult = {
      objectType: "pulley",
      components: [
        {
          id: "groove",
          canonicalType: "v_groove_element",
          quantity: 1,
          required: false,
          sizeHint: {},
          generatorTrigger: true,
        },
      ],
      assemblyHints: [],
      generatorRequired: true,
    };
    const result = buildGenerationPrompt("pulley", manifest);
    expect(result).toContain("[generator] [optional]");
  });

  it("shows size hint with height and radius", () => {
    const result = buildGenerationPrompt("gear", gearManifest);
    expect(result).toContain("  size: h=20mm r=60mm");
  });

  it("shows size hint with width, depth and height", () => {
    const manifest: DecompositionResult = {
      objectType: "laptop",
      components: [
        {
          id: "chassis",
          canonicalType: "laptop_chassis",
          quantity: 1,
          required: true,
          sizeHint: { width: 330, depth: 230, height: 22 },
          generatorTrigger: false,
        },
      ],
      assemblyHints: [],
      generatorRequired: false,
    };
    const result = buildGenerationPrompt("laptop", manifest);
    expect(result).toContain("  size: w=330mm d=230mm h=22mm");
  });

  it("shows all four size hint fields when all are defined", () => {
    const manifest: DecompositionResult = {
      objectType: "box_generic",
      components: [
        {
          id: "body",
          canonicalType: "box_generic",
          quantity: 1,
          required: true,
          sizeHint: { width: 100, depth: 50, height: 30, radius: 5 },
          generatorTrigger: false,
        },
      ],
      assemblyHints: [],
      generatorRequired: false,
    };
    const result = buildGenerationPrompt("box", manifest);
    expect(result).toContain("  size: w=100mm d=50mm h=30mm r=5mm");
  });

  it("omits size line when sizeHint has no defined fields", () => {
    const manifest: DecompositionResult = {
      objectType: "pulley",
      components: [
        {
          id: "groove",
          canonicalType: "belt_groove",
          quantity: 1,
          required: true,
          sizeHint: {},
          generatorTrigger: false,
        },
      ],
      assemblyHints: [],
      generatorRequired: false,
    };
    const result = buildGenerationPrompt("pulley", manifest);
    expect(result).not.toContain("  size:");
  });

  it("preserves component order from the manifest", () => {
    const result = buildGenerationPrompt("gear", gearManifest);
    const rimPos  = result.indexOf("- rim");
    const hubPos  = result.indexOf("- hub");
    const borePos = result.indexOf("- bore");
    expect(rimPos).toBeLessThan(hubPos);
    expect(hubPos).toBeLessThan(borePos);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Manifest present — assembly section
// ─────────────────────────────────────────────────────────────────────────────

describe("buildGenerationPrompt — assembly section", () => {
  it("omits ### Assembly section when assemblyHints is empty", () => {
    const result = buildGenerationPrompt("gear", minimalManifest);
    expect(result).not.toContain("### Assembly");
  });

  it("includes ### Assembly section when assemblyHints is non-empty", () => {
    const result = buildGenerationPrompt("gear", gearManifest);
    expect(result).toContain("### Assembly");
  });

  it("formats ground_contact hint with no secondary or value", () => {
    const result = buildGenerationPrompt("gear", gearManifest);
    expect(result).toContain("- ground_contact: rim");
  });

  it("formats axis_alignment hint with secondary and axis", () => {
    const result = buildGenerationPrompt("gear", gearManifest);
    expect(result).toContain("- axis_alignment: rim → hub  [z]");
  });

  it("formats radial_pattern hint with n= value", () => {
    const manifest: DecompositionResult = {
      objectType: "bearing",
      components: [
        {
          id: "ball",
          canonicalType: "bearing_ball",
          quantity: 8,
          required: true,
          sizeHint: { radius: 3 },
          generatorTrigger: true,
        },
      ],
      assemblyHints: [
        { type: "radial_pattern", primary: "ball", value: 8 },
      ],
      generatorRequired: true,
    };
    const result = buildGenerationPrompt("ball bearing", manifest);
    expect(result).toContain("- radial_pattern: ball  n=8");
  });

  it("formats clearance hint with mm gap suffix", () => {
    const manifest: DecompositionResult = {
      objectType: "gear",
      components: [
        {
          id: "shaft",
          canonicalType: "shaft",
          quantity: 1,
          required: true,
          sizeHint: { height: 100, radius: 10 },
          generatorTrigger: false,
        },
        {
          id: "bore",
          canonicalType: "bore",
          quantity: 1,
          required: true,
          sizeHint: { height: 20, radius: 8 },
          generatorTrigger: false,
        },
      ],
      assemblyHints: [
        { type: "clearance", primary: "shaft", secondary: "bore", value: 2 },
      ],
      generatorRequired: false,
    };
    const result = buildGenerationPrompt("gear", manifest);
    expect(result).toContain("- clearance: shaft → bore  2mm gap");
  });

  it("formats spacing hint with mm c-to-c suffix", () => {
    const manifest: DecompositionResult = {
      objectType: "bicycle",
      components: [
        {
          id: "crank_L",
          canonicalType: "crank_arm",
          quantity: 1,
          required: true,
          sizeHint: { height: 170, width: 25 },
          generatorTrigger: false,
        },
        {
          id: "crank_R",
          canonicalType: "crank_arm",
          quantity: 1,
          required: true,
          sizeHint: { height: 170, width: 25 },
          generatorTrigger: false,
        },
      ],
      assemblyHints: [
        { type: "spacing", primary: "crank_L", secondary: "crank_R", value: 120 },
      ],
      generatorRequired: false,
    };
    const result = buildGenerationPrompt("bicycle", manifest);
    expect(result).toContain("- spacing: crank_L → crank_R  120mm c-to-c");
  });

  it("formats stacked hint with value using generic value= fallback", () => {
    const manifest: DecompositionResult = {
      objectType: "gear",
      components: [
        {
          id: "disc",
          canonicalType: "disc",
          quantity: 1,
          required: true,
          sizeHint: { height: 10, radius: 40 },
          generatorTrigger: false,
        },
        {
          id: "hub",
          canonicalType: "hub",
          quantity: 1,
          required: true,
          sizeHint: { height: 30, radius: 12 },
          generatorTrigger: false,
        },
      ],
      assemblyHints: [
        { type: "stacked", primary: "disc", secondary: "hub", value: 5 },
      ],
      generatorRequired: false,
    };
    const result = buildGenerationPrompt("disc assembly", manifest);
    expect(result).toContain("- stacked: disc → hub  value=5");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Determinism
// ─────────────────────────────────────────────────────────────────────────────

describe("buildGenerationPrompt — determinism", () => {
  it("returns identical output for identical inputs", () => {
    const a = buildGenerationPrompt("spur gear", gearManifest);
    const b = buildGenerationPrompt("spur gear", gearManifest);
    expect(a).toBe(b);
  });

  it("returns identical baseline for identical prompts with null manifest", () => {
    const a = buildGenerationPrompt("coffee mug", null);
    const b = buildGenerationPrompt("coffee mug", null);
    expect(a).toBe(b);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Full integration — exact output assertion
// ─────────────────────────────────────────────────────────────────────────────

describe("buildGenerationPrompt — full gear example (exact output)", () => {
  it("produces the exact expected string for the full gear manifest", () => {
    const expected = [
      "Create a 3D model: spur gear",
      "",
      "## Component Manifest",
      "Object type: gear",
      "Generator: procedural",
      "",
      "### Parts",
      "- rim (gear_disc) ×1  [generator]",
      "  size: h=20mm r=60mm",
      "- hub (gear_hub) ×1",
      "  size: h=20mm r=15mm",
      "- bore (bore) ×1  [optional]",
      "  size: h=23mm r=8mm",
      "",
      "### Assembly",
      "- ground_contact: rim",
      "- axis_alignment: rim → hub  [z]",
      "- axis_alignment: rim → bore  [z]",
    ].join("\n");

    expect(buildGenerationPrompt("spur gear", gearManifest)).toBe(expected);
  });
});
