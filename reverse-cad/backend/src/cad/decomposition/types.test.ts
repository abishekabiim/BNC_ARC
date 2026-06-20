import { describe, it, expect } from "vitest";
import {
  CANONICAL_TYPES,
  ASSEMBLY_HINT_TYPES,
  type SizeHint,
  type ComponentSpec,
  type AssemblyHint,
  type DecompositionResult,
} from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// CANONICAL_TYPES array
// ─────────────────────────────────────────────────────────────────────────────

describe("CANONICAL_TYPES", () => {
  it("contains exactly 44 entries", () => {
    expect(CANONICAL_TYPES).toHaveLength(44);
  });

  it("contains all 5 types added in the decomposition audit", () => {
    expect(CANONICAL_TYPES).toContain("fork_crown");
    expect(CANONICAL_TYPES).toContain("fork_stanchion");
    expect(CANONICAL_TYPES).toContain("fork_lower");
    expect(CANONICAL_TYPES).toContain("v_groove_element");
    expect(CANONICAL_TYPES).toContain("tool_flange");
  });

  it("contains the 3 types that always require generatorTrigger=true", () => {
    expect(CANONICAL_TYPES).toContain("gear_disc");
    expect(CANONICAL_TYPES).toContain("gear_tooth");
    expect(CANONICAL_TYPES).toContain("bearing_ball");
  });

  it("contains all 8 generic structural types", () => {
    expect(CANONICAL_TYPES).toContain("wheel");
    expect(CANONICAL_TYPES).toContain("frame_tube");
    expect(CANONICAL_TYPES).toContain("shaft");
    expect(CANONICAL_TYPES).toContain("hub");
    expect(CANONICAL_TYPES).toContain("bore");
    expect(CANONICAL_TYPES).toContain("disc");
    expect(CANONICAL_TYPES).toContain("plate");
    expect(CANONICAL_TYPES).toContain("box_body");
  });

  it("contains all 4 fallback types", () => {
    expect(CANONICAL_TYPES).toContain("cylinder_generic");
    expect(CANONICAL_TYPES).toContain("box_generic");
    expect(CANONICAL_TYPES).toContain("sphere_generic");
    expect(CANONICAL_TYPES).toContain("cone_frustum");
  });

  it("contains no duplicate entries", () => {
    const asSet = new Set(CANONICAL_TYPES);
    expect(asSet.size).toBe(CANONICAL_TYPES.length);
  });

  it("contains only lowercase strings with no spaces", () => {
    for (const t of CANONICAL_TYPES) {
      expect(t).toBe(t.toLowerCase());
      expect(t).not.toContain(" ");
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ASSEMBLY_HINT_TYPES array
// ─────────────────────────────────────────────────────────────────────────────

describe("ASSEMBLY_HINT_TYPES", () => {
  it("contains exactly 8 entries", () => {
    expect(ASSEMBLY_HINT_TYPES).toHaveLength(8);
  });

  it("contains all required hint types", () => {
    expect(ASSEMBLY_HINT_TYPES).toContain("ground_contact");
    expect(ASSEMBLY_HINT_TYPES).toContain("axis_alignment");
    expect(ASSEMBLY_HINT_TYPES).toContain("stacked");
    expect(ASSEMBLY_HINT_TYPES).toContain("connects");
    expect(ASSEMBLY_HINT_TYPES).toContain("symmetric");
    expect(ASSEMBLY_HINT_TYPES).toContain("radial_pattern");
    expect(ASSEMBLY_HINT_TYPES).toContain("clearance");
    expect(ASSEMBLY_HINT_TYPES).toContain("spacing");
  });

  it("contains no duplicate entries", () => {
    const asSet = new Set(ASSEMBLY_HINT_TYPES);
    expect(asSet.size).toBe(ASSEMBLY_HINT_TYPES.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Interface shape verification (runtime + compile-time)
// ─────────────────────────────────────────────────────────────────────────────

describe("SizeHint interface", () => {
  it("accepts a fully specified object", () => {
    const hint: SizeHint = { width: 330, depth: 230, height: 22, radius: 15 };
    expect(hint.width).toBe(330);
    expect(hint.depth).toBe(230);
    expect(hint.height).toBe(22);
    expect(hint.radius).toBe(15);
  });

  it("accepts a partial object (all fields optional)", () => {
    const hintA: SizeHint = { height: 20, radius: 60 };
    expect(hintA.height).toBe(20);
    expect(hintA.width).toBeUndefined();

    const hintB: SizeHint = {};
    expect(hintB.height).toBeUndefined();
  });
});

describe("ComponentSpec interface", () => {
  it("accepts a valid minimal component", () => {
    const comp: ComponentSpec = {
      id: "rim",
      canonicalType: "gear_disc",
      quantity: 1,
      required: true,
      sizeHint: { height: 20, radius: 60 },
      generatorTrigger: true,
    };
    expect(comp.id).toBe("rim");
    expect(comp.canonicalType).toBe("gear_disc");
    expect(comp.quantity).toBe(1);
    expect(comp.required).toBe(true);
    expect(comp.generatorTrigger).toBe(true);
  });

  it("accepts a component with empty sizeHint", () => {
    const comp: ComponentSpec = {
      id: "balls",
      canonicalType: "bearing_ball",
      quantity: 8,
      required: true,
      sizeHint: {},
      generatorTrigger: true,
    };
    expect(comp.quantity).toBe(8);
  });
});

describe("AssemblyHint interface", () => {
  it("accepts a ground_contact hint (no secondary)", () => {
    const hint: AssemblyHint = { type: "ground_contact", primary: "rim" };
    expect(hint.type).toBe("ground_contact");
    expect(hint.secondary).toBeUndefined();
    expect(hint.axis).toBeUndefined();
    expect(hint.value).toBeUndefined();
  });

  it("accepts an axis_alignment hint with all fields", () => {
    const hint: AssemblyHint = {
      type: "axis_alignment",
      primary: "rim",
      secondary: "hub",
      axis: "z",
    };
    expect(hint.axis).toBe("z");
    expect(hint.secondary).toBe("hub");
  });

  it("accepts a radial_pattern hint with value", () => {
    const hint: AssemblyHint = {
      type: "radial_pattern",
      primary: "balls",
      value: 8,
    };
    expect(hint.value).toBe(8);
  });

  it("accepts a spacing hint between two components", () => {
    const hint: AssemblyHint = {
      type: "spacing",
      primary: "front_wheel",
      secondary: "rear_wheel",
      value: 1050,
    };
    expect(hint.value).toBe(1050);
  });
});

describe("DecompositionResult interface", () => {
  it("accepts a complete valid manifest", () => {
    const manifest: DecompositionResult = {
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
          required: true,
          sizeHint: { height: 22, radius: 8 },
          generatorTrigger: false,
        },
      ],
      assemblyHints: [
        { type: "ground_contact", primary: "rim" },
        { type: "axis_alignment", primary: "rim", secondary: "hub", axis: "z" },
        { type: "axis_alignment", primary: "hub", secondary: "bore", axis: "z" },
      ],
      generatorRequired: true,
    };
    expect(manifest.objectType).toBe("gear");
    expect(manifest.components).toHaveLength(3);
    expect(manifest.assemblyHints).toHaveLength(3);
    expect(manifest.generatorRequired).toBe(true);
    expect(manifest.components[0].canonicalType).toBe("gear_disc");
  });

  it("accepts an empty assemblyHints array", () => {
    const manifest: DecompositionResult = {
      objectType: "unknown_object",
      components: [
        {
          id: "body",
          canonicalType: "box_generic",
          quantity: 1,
          required: true,
          sizeHint: {},
          generatorTrigger: false,
        },
      ],
      assemblyHints: [],
      generatorRequired: false,
    };
    expect(manifest.assemblyHints).toHaveLength(0);
  });
});
