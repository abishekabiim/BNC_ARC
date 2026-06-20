import { describe, it, expect } from "vitest";
import {
  CANONICAL_EXAMPLES,
  EXAMPLE_SPUR_GEAR,
  EXAMPLE_BEVEL_GEAR,
  EXAMPLE_DEEP_GROOVE_BEARING,
  EXAMPLE_THRUST_BEARING,
  EXAMPLE_MOUNTAIN_BICYCLE,
  EXAMPLE_ROBOT_ARM,
  EXAMPLE_LAPTOP,
  EXAMPLE_VBELT_PULLEY,
  EXAMPLE_FLAT_BELT_PULLEY,
} from "./examples";
import { CANONICAL_TYPES } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// CANONICAL_EXAMPLES array
// ─────────────────────────────────────────────────────────────────────────────

describe("CANONICAL_EXAMPLES", () => {
  it("contains exactly 9 entries", () => {
    expect(CANONICAL_EXAMPLES).toHaveLength(9);
  });

  it("contains all 9 named example exports", () => {
    expect(CANONICAL_EXAMPLES).toContain(EXAMPLE_SPUR_GEAR);
    expect(CANONICAL_EXAMPLES).toContain(EXAMPLE_BEVEL_GEAR);
    expect(CANONICAL_EXAMPLES).toContain(EXAMPLE_DEEP_GROOVE_BEARING);
    expect(CANONICAL_EXAMPLES).toContain(EXAMPLE_THRUST_BEARING);
    expect(CANONICAL_EXAMPLES).toContain(EXAMPLE_MOUNTAIN_BICYCLE);
    expect(CANONICAL_EXAMPLES).toContain(EXAMPLE_ROBOT_ARM);
    expect(CANONICAL_EXAMPLES).toContain(EXAMPLE_LAPTOP);
    expect(CANONICAL_EXAMPLES).toContain(EXAMPLE_VBELT_PULLEY);
    expect(CANONICAL_EXAMPLES).toContain(EXAMPLE_FLAT_BELT_PULLEY);
  });

  it("no two entries share the same object reference", () => {
    for (let i = 0; i < CANONICAL_EXAMPLES.length; i++) {
      for (let j = i + 1; j < CANONICAL_EXAMPLES.length; j++) {
        expect(CANONICAL_EXAMPLES[i]).not.toBe(CANONICAL_EXAMPLES[j]);
      }
    }
  });

  it("has 2 gear, 2 bearing, 1 bicycle, 1 robot_arm, 1 laptop, and 2 pulley examples", () => {
    const counts: Record<string, number> = {};
    for (const ex of CANONICAL_EXAMPLES) {
      counts[ex.objectType] = (counts[ex.objectType] ?? 0) + 1;
    }
    expect(counts["gear"]).toBe(2);
    expect(counts["bearing"]).toBe(2);
    expect(counts["bicycle"]).toBe(1);
    expect(counts["robot_arm"]).toBe(1);
    expect(counts["laptop"]).toBe(1);
    expect(counts["pulley"]).toBe(2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// objectType coverage
// ─────────────────────────────────────────────────────────────────────────────

describe("objectType coverage", () => {
  const objectTypes = CANONICAL_EXAMPLES.map((e) => e.objectType);

  it("covers all 6 canonical object families", () => {
    for (const expected of ["gear", "bearing", "bicycle", "robot_arm", "laptop", "pulley"]) {
      expect(objectTypes).toContain(expected);
    }
  });

  it("all objectType values are lowercase strings with no leading or trailing whitespace", () => {
    for (const t of objectTypes) {
      expect(t).toBe(t.toLowerCase().trim());
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// generatorRequired flags
// ─────────────────────────────────────────────────────────────────────────────

describe("generatorRequired flags", () => {
  it("all gear examples have generatorRequired === true", () => {
    for (const ex of CANONICAL_EXAMPLES.filter((e) => e.objectType === "gear")) {
      expect(ex.generatorRequired).toBe(true);
    }
  });

  it("all bearing examples have generatorRequired === true", () => {
    for (const ex of CANONICAL_EXAMPLES.filter((e) => e.objectType === "bearing")) {
      expect(ex.generatorRequired).toBe(true);
    }
  });

  it("bicycle, robot_arm, laptop, and pulley examples have generatorRequired === false", () => {
    const nonProcedural = ["bicycle", "robot_arm", "laptop", "pulley"];
    for (const ex of CANONICAL_EXAMPLES.filter((e) => nonProcedural.includes(e.objectType))) {
      expect(ex.generatorRequired).toBe(false);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// generatorTrigger flags
// ─────────────────────────────────────────────────────────────────────────────

describe("generatorTrigger flags", () => {
  it("every gear_disc component has generatorTrigger === true", () => {
    for (const ex of CANONICAL_EXAMPLES) {
      for (const comp of ex.components.filter((c) => c.canonicalType === "gear_disc")) {
        expect(comp.generatorTrigger).toBe(true);
      }
    }
  });

  it("every bearing_ball component has generatorTrigger === true", () => {
    for (const ex of CANONICAL_EXAMPLES) {
      for (const comp of ex.components.filter((c) => c.canonicalType === "bearing_ball")) {
        expect(comp.generatorTrigger).toBe(true);
      }
    }
  });

  it("no non-procedural component has generatorTrigger === true", () => {
    const procedural = new Set(["gear_disc", "gear_tooth", "bearing_ball"]);
    for (const ex of CANONICAL_EXAMPLES) {
      for (const comp of ex.components.filter((c) => !procedural.has(c.canonicalType))) {
        expect(comp.generatorTrigger).toBe(false);
      }
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Component validity
// ─────────────────────────────────────────────────────────────────────────────

describe("component validity", () => {
  it("no example has an empty components array (G6 guard)", () => {
    for (const ex of CANONICAL_EXAMPLES) {
      expect(ex.components.length).toBeGreaterThan(0);
    }
  });

  it("all component canonicalType values are members of CANONICAL_TYPES", () => {
    const valid = new Set<string>(CANONICAL_TYPES);
    for (const ex of CANONICAL_EXAMPLES) {
      for (const comp of ex.components) {
        expect(valid.has(comp.canonicalType)).toBe(true);
      }
    }
  });

  it("all component quantities are >= 1", () => {
    for (const ex of CANONICAL_EXAMPLES) {
      for (const comp of ex.components) {
        expect(comp.quantity).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("all component ids are non-empty strings", () => {
    for (const ex of CANONICAL_EXAMPLES) {
      for (const comp of ex.components) {
        expect(comp.id.length).toBeGreaterThan(0);
      }
    }
  });

  it("all component ids are unique within each example", () => {
    for (const ex of CANONICAL_EXAMPLES) {
      const ids = ex.components.map((c) => c.id);
      const unique = new Set(ids);
      expect(unique.size).toBe(ids.length);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Bore height constraints (G5)
// ─────────────────────────────────────────────────────────────────────────────

describe("bore height constraints", () => {
  it("EXAMPLE_VBELT_PULLEY bore height is 43 (disc=40, G5 clamp ceiling=45)", () => {
    const bore = EXAMPLE_VBELT_PULLEY.components.find((c) => c.canonicalType === "bore");
    expect(bore!.sizeHint.height).toBe(43);
  });

  it("EXAMPLE_FLAT_BELT_PULLEY bore height is 37 (disc=35, G5 clamp ceiling=40)", () => {
    const bore = EXAMPLE_FLAT_BELT_PULLEY.components.find((c) => c.canonicalType === "bore");
    expect(bore!.sizeHint.height).toBe(37);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Individual example shapes
// ─────────────────────────────────────────────────────────────────────────────

describe("individual example shapes", () => {
  it("EXAMPLE_SPUR_GEAR has gear_disc, gear_hub, and bore components", () => {
    const types = EXAMPLE_SPUR_GEAR.components.map((c) => c.canonicalType);
    expect(types).toContain("gear_disc");
    expect(types).toContain("gear_hub");
    expect(types).toContain("bore");
  });

  it("EXAMPLE_DEEP_GROOVE_BEARING has 4 components including cage", () => {
    expect(EXAMPLE_DEEP_GROOVE_BEARING.components).toHaveLength(4);
    const types = EXAMPLE_DEEP_GROOVE_BEARING.components.map((c) => c.canonicalType);
    expect(types).toContain("bearing_cage");
  });

  it("EXAMPLE_THRUST_BEARING has 3 components and no cage", () => {
    expect(EXAMPLE_THRUST_BEARING.components).toHaveLength(3);
    const types = EXAMPLE_THRUST_BEARING.components.map((c) => c.canonicalType);
    expect(types).not.toContain("bearing_cage");
  });

  it("EXAMPLE_MOUNTAIN_BICYCLE has 13 components with wheel and frame_tube types", () => {
    expect(EXAMPLE_MOUNTAIN_BICYCLE.components).toHaveLength(13);
    const types = EXAMPLE_MOUNTAIN_BICYCLE.components.map((c) => c.canonicalType);
    expect(types).toContain("wheel");
    expect(types).toContain("frame_tube");
    expect(types).toContain("fork_blade");
  });

  it("EXAMPLE_ROBOT_ARM has 9 components with a base_plate and tool_flange", () => {
    expect(EXAMPLE_ROBOT_ARM.components).toHaveLength(9);
    const types = EXAMPLE_ROBOT_ARM.components.map((c) => c.canonicalType);
    expect(types).toContain("base_plate");
    expect(types).toContain("tool_flange");
  });

  it("EXAMPLE_LAPTOP has 7 components including hinge_barrel", () => {
    expect(EXAMPLE_LAPTOP.components).toHaveLength(7);
    const types = EXAMPLE_LAPTOP.components.map((c) => c.canonicalType);
    expect(types).toContain("laptop_chassis");
    expect(types).toContain("hinge_barrel");
  });

  it("EXAMPLE_VBELT_PULLEY has a v_groove_element and no belt_groove", () => {
    const types = EXAMPLE_VBELT_PULLEY.components.map((c) => c.canonicalType);
    expect(types).toContain("v_groove_element");
    expect(types).not.toContain("belt_groove");
  });

  it("EXAMPLE_FLAT_BELT_PULLEY has a belt_groove and no v_groove_element", () => {
    const types = EXAMPLE_FLAT_BELT_PULLEY.components.map((c) => c.canonicalType);
    expect(types).toContain("belt_groove");
    expect(types).not.toContain("v_groove_element");
  });
});
