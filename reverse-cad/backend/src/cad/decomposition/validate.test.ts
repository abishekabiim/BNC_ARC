import { describe, it, expect } from "vitest";
import {
  OBJECT_TYPE_ALIASES,
  normalizeObjectType,
  findParentDisc,
  validateManifest,
} from "./validate";
import type { ComponentSpec, DecompositionResult } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Test fixtures
// ─────────────────────────────────────────────────────────────────────────────

function makeComp(override: Partial<ComponentSpec> = {}): ComponentSpec {
  return {
    id: "rim",
    canonicalType: "gear_disc",
    quantity: 1,
    required: true,
    sizeHint: { height: 20, radius: 60 },
    generatorTrigger: true,
    ...override,
  };
}

function makeManifest(override: Partial<DecompositionResult> = {}): DecompositionResult {
  return {
    objectType: "gear",
    components: [makeComp()],
    assemblyHints: [],
    generatorRequired: true,
    ...override,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// normalizeObjectType — roadmap tests 1–6
// ─────────────────────────────────────────────────────────────────────────────

describe("normalizeObjectType", () => {
  // roadmap test 1
  it("normalises 'spur gear' to 'gear'", () => {
    expect(normalizeObjectType("spur gear")).toBe("gear");
  });

  // roadmap test 2
  it("normalises 'deep groove ball bearing' to 'bearing'", () => {
    expect(normalizeObjectType("deep groove ball bearing")).toBe("bearing");
  });

  // roadmap test 3
  it("normalises 'mountain bicycle' to 'bicycle'", () => {
    expect(normalizeObjectType("mountain bicycle")).toBe("bicycle");
  });

  // roadmap test 4
  it("normalises '6-axis robot arm' to 'robot_arm'", () => {
    expect(normalizeObjectType("6-axis robot arm")).toBe("robot_arm");
  });

  // roadmap test 5
  it("normalises 'v-belt pulley' to 'pulley'", () => {
    expect(normalizeObjectType("v-belt pulley")).toBe("pulley");
  });

  // roadmap test 6
  it("passes unknown types through as lowercased trimmed string", () => {
    expect(normalizeObjectType("unknown drill press")).toBe("unknown drill press");
  });

  it("strips leading and trailing whitespace before lookup", () => {
    expect(normalizeObjectType("  Spur Gear  ")).toBe("gear");
  });

  it("handles underscore-form input directly", () => {
    expect(normalizeObjectType("bevel_gear")).toBe("gear");
    expect(normalizeObjectType("v_belt_pulley")).toBe("pulley");
    expect(normalizeObjectType("mountain_bicycle")).toBe("bicycle");
  });

  it("normalises all gear variant strings to 'gear'", () => {
    expect(normalizeObjectType("helical gear")).toBe("gear");
    expect(normalizeObjectType("sprocket")).toBe("gear");
    expect(normalizeObjectType("worm gear")).toBe("gear");
  });

  it("normalises all laptop variant strings to 'laptop'", () => {
    expect(normalizeObjectType("gaming laptop")).toBe("laptop");
    expect(normalizeObjectType("notebook")).toBe("laptop");
    expect(normalizeObjectType("2-in-1 laptop")).toBe("laptop");
  });

  // P0 alias regression tests
  it("P0: normalises 'cycle' to 'bicycle'", () => {
    expect(normalizeObjectType("cycle")).toBe("bicycle");
  });

  it("P0: normalises all bicycle variant strings to 'bicycle'", () => {
    expect(normalizeObjectType("mountain bicycle")).toBe("bicycle");
    expect(normalizeObjectType("road bike")).toBe("bicycle");
    expect(normalizeObjectType("bmx")).toBe("bicycle");
    expect(normalizeObjectType("mtb")).toBe("bicycle");
  });

  it("P0: normalises 'wrench' to 'generic_tool'", () => {
    expect(normalizeObjectType("wrench")).toBe("generic_tool");
  });

  it("P0: normalises 'airplane' to 'aircraft_stub'", () => {
    expect(normalizeObjectType("airplane")).toBe("aircraft_stub");
  });

  it("P0: normalises 'jet' to 'aircraft_stub'", () => {
    expect(normalizeObjectType("jet")).toBe("aircraft_stub");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// OBJECT_TYPE_ALIASES structure
// ─────────────────────────────────────────────────────────────────────────────

describe("OBJECT_TYPE_ALIASES", () => {
  it("maps spur_gear, helical_gear, and sprocket to 'gear'", () => {
    expect(OBJECT_TYPE_ALIASES["spur_gear"]).toBe("gear");
    expect(OBJECT_TYPE_ALIASES["helical_gear"]).toBe("gear");
    expect(OBJECT_TYPE_ALIASES["sprocket"]).toBe("gear");
  });

  it("maps deep_groove_ball_bearing and roller_bearing to 'bearing'", () => {
    expect(OBJECT_TYPE_ALIASES["deep_groove_ball_bearing"]).toBe("bearing");
    expect(OBJECT_TYPE_ALIASES["roller_bearing"]).toBe("bearing");
  });

  it("maps mountain_bicycle and bmx to 'bicycle'", () => {
    expect(OBJECT_TYPE_ALIASES["mountain_bicycle"]).toBe("bicycle");
    expect(OBJECT_TYPE_ALIASES["bmx"]).toBe("bicycle");
  });

  it("maps 6_axis_robot_arm and robotic_arm to 'robot_arm'", () => {
    expect(OBJECT_TYPE_ALIASES["6_axis_robot_arm"]).toBe("robot_arm");
    expect(OBJECT_TYPE_ALIASES["robotic_arm"]).toBe("robot_arm");
  });

  it("maps gaming_laptop and notebook to 'laptop'", () => {
    expect(OBJECT_TYPE_ALIASES["gaming_laptop"]).toBe("laptop");
    expect(OBJECT_TYPE_ALIASES["notebook"]).toBe("laptop");
  });

  it("maps v_belt_pulley and sheave to 'pulley'", () => {
    expect(OBJECT_TYPE_ALIASES["v_belt_pulley"]).toBe("pulley");
    expect(OBJECT_TYPE_ALIASES["sheave"]).toBe("pulley");
  });

  // P0 stub entries
  it("P0: maps cycle to 'bicycle'", () => {
    expect(OBJECT_TYPE_ALIASES["cycle"]).toBe("bicycle");
  });

  it("P0: maps wrench to 'generic_tool'", () => {
    expect(OBJECT_TYPE_ALIASES["wrench"]).toBe("generic_tool");
  });

  it("P0: maps airplane and jet to 'aircraft_stub'", () => {
    expect(OBJECT_TYPE_ALIASES["airplane"]).toBe("aircraft_stub");
    expect(OBJECT_TYPE_ALIASES["jet"]).toBe("aircraft_stub");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// validateManifest — structural rejection: roadmap tests 7–11
// ─────────────────────────────────────────────────────────────────────────────

describe("validateManifest — structural rejection", () => {
  // roadmap test 7
  it("returns null for null input", () => {
    expect(validateManifest(null)).toBeNull();
  });

  // roadmap test 8
  it("returns null for undefined input", () => {
    expect(validateManifest(undefined)).toBeNull();
  });

  // roadmap test 9
  it("returns null for a string input", () => {
    expect(validateManifest("string input")).toBeNull();
  });

  // roadmap test 10
  it("returns null for an empty object", () => {
    expect(validateManifest({})).toBeNull();
  });

  // roadmap test 11 — Rule G6
  it("G6: returns null when components array is empty", () => {
    expect(
      validateManifest({
        objectType: "gear",
        components: [],
        assemblyHints: [],
        generatorRequired: false,
      })
    ).toBeNull();
  });

  it("returns null for an array input", () => {
    expect(validateManifest([1, 2, 3])).toBeNull();
  });

  it("returns null when objectType is missing", () => {
    expect(
      validateManifest({ components: [makeComp()], assemblyHints: [], generatorRequired: false })
    ).toBeNull();
  });

  it("returns null when objectType is a number rather than a string", () => {
    expect(validateManifest({ ...makeManifest(), objectType: 42 })).toBeNull();
  });

  it("returns null when components is not an array", () => {
    expect(validateManifest({ objectType: "gear", components: {}, assemblyHints: [], generatorRequired: false })).toBeNull();
  });

  it("returns null when assemblyHints is not an array", () => {
    expect(validateManifest({ objectType: "gear", components: [makeComp()], assemblyHints: null, generatorRequired: false })).toBeNull();
  });

  it("returns null when generatorRequired is not a boolean", () => {
    expect(validateManifest({ objectType: "gear", components: [makeComp()], assemblyHints: [], generatorRequired: "yes" })).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// validateManifest — component field rejection
// ─────────────────────────────────────────────────────────────────────────────

describe("validateManifest — component field rejection", () => {
  // roadmap test 18
  it("returns null when a component has an invalid canonicalType", () => {
    expect(
      validateManifest({
        objectType: "gear",
        components: [
          { id: "rim", canonicalType: "fake_type", quantity: 1, required: true, sizeHint: {}, generatorTrigger: true },
        ],
        assemblyHints: [],
        generatorRequired: false,
      })
    ).toBeNull();
  });

  // roadmap test 19
  it("returns null when a component is missing the 'required' field", () => {
    expect(
      validateManifest({
        objectType: "gear",
        components: [
          { id: "rim", canonicalType: "gear_disc", quantity: 1, sizeHint: {}, generatorTrigger: true },
        ],
        assemblyHints: [],
        generatorRequired: false,
      })
    ).toBeNull();
  });

  it("returns null when component id is an empty string", () => {
    expect(
      validateManifest({
        objectType: "gear",
        components: [
          { id: "", canonicalType: "gear_disc", quantity: 1, required: true, sizeHint: {}, generatorTrigger: true },
        ],
        assemblyHints: [],
        generatorRequired: false,
      })
    ).toBeNull();
  });

  it("returns null when component quantity is 0", () => {
    expect(
      validateManifest({
        objectType: "gear",
        components: [
          { id: "rim", canonicalType: "gear_disc", quantity: 0, required: true, sizeHint: {}, generatorTrigger: true },
        ],
        assemblyHints: [],
        generatorRequired: false,
      })
    ).toBeNull();
  });

  it("returns null when component sizeHint contains a non-number field", () => {
    expect(
      validateManifest({
        objectType: "gear",
        components: [
          { id: "rim", canonicalType: "gear_disc", quantity: 1, required: true, sizeHint: { height: "20" }, generatorTrigger: true },
        ],
        assemblyHints: [],
        generatorRequired: false,
      })
    ).toBeNull();
  });

  it("returns null when an assembly hint has an invalid type string", () => {
    expect(
      validateManifest({
        objectType: "gear",
        components: [makeComp()],
        assemblyHints: [{ type: "floating", primary: "rim" }],
        generatorRequired: false,
      })
    ).toBeNull();
  });

  it("returns null when an assembly hint has an invalid axis value", () => {
    expect(
      validateManifest({
        objectType: "gear",
        components: [makeComp()],
        assemblyHints: [{ type: "axis_alignment", primary: "rim", secondary: "hub", axis: "w" }],
        generatorRequired: false,
      })
    ).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// validateManifest — success path: roadmap test 12
// ─────────────────────────────────────────────────────────────────────────────

describe("validateManifest — success path", () => {
  // roadmap test 12
  it("returns a DecompositionResult for a valid gear manifest", () => {
    const result = validateManifest(makeManifest());
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("gear");
    expect(result!.components).toHaveLength(1);
    expect(result!.components[0].canonicalType).toBe("gear_disc");
    expect(result!.generatorRequired).toBe(true);
  });

  it("accepts a manifest with all eight assembly hint types", () => {
    const result = validateManifest(
      makeManifest({
        assemblyHints: [
          { type: "ground_contact", primary: "rim" },
          { type: "axis_alignment", primary: "rim", secondary: "hub", axis: "z" },
          { type: "stacked", primary: "base", secondary: "shoulder" },
          { type: "connects", primary: "shoulder", secondary: "arm" },
          { type: "symmetric", primary: "left_blade", secondary: "right_blade" },
          { type: "radial_pattern", primary: "balls", value: 8 },
          { type: "clearance", primary: "inner_race", secondary: "outer_race", value: 2 },
          { type: "spacing", primary: "wheel_f", secondary: "wheel_r", value: 1050 },
        ],
      })
    );
    expect(result).not.toBeNull();
    expect(result!.assemblyHints).toHaveLength(8);
  });

  it("does not mutate the input object", () => {
    const input = makeManifest({
      components: [makeComp({ canonicalType: "gear_disc", generatorTrigger: false })],
      generatorRequired: false,
    });
    validateManifest(input);
    // Input component remains unchanged
    expect(input.components[0].generatorTrigger).toBe(false);
    expect(input.generatorRequired).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Enforcement rules: roadmap tests 13–17, 20
// ─────────────────────────────────────────────────────────────────────────────

describe("validateManifest — enforcement rules", () => {
  // roadmap test 13 — Rule G1
  it("G1: forces gear_disc.generatorTrigger to true even when input is false", () => {
    const result = validateManifest(
      makeManifest({
        components: [makeComp({ canonicalType: "gear_disc", generatorTrigger: false })],
        generatorRequired: false,
      })
    );
    expect(result).not.toBeNull();
    expect(result!.components[0].generatorTrigger).toBe(true);
  });

  // Rule G2
  it("G2: forces gear_tooth.generatorTrigger to true even when input is false", () => {
    const result = validateManifest(
      makeManifest({
        components: [makeComp({ canonicalType: "gear_tooth", generatorTrigger: false })],
      })
    );
    expect(result).not.toBeNull();
    expect(result!.components[0].generatorTrigger).toBe(true);
  });

  // roadmap test 14 — Rule G3
  it("G3: forces bearing_ball.generatorTrigger to true even when input is false", () => {
    const result = validateManifest(
      makeManifest({
        components: [makeComp({ canonicalType: "bearing_ball", generatorTrigger: false })],
        generatorRequired: false,
      })
    );
    expect(result).not.toBeNull();
    expect(result!.components[0].generatorTrigger).toBe(true);
  });

  // roadmap test 15 — Rule G4
  it("G4: recomputes generatorRequired to true when a gear_disc is present (LLM value was false)", () => {
    const result = validateManifest(
      makeManifest({
        components: [makeComp({ canonicalType: "gear_disc", generatorTrigger: false })],
        generatorRequired: false,
      })
    );
    expect(result).not.toBeNull();
    expect(result!.generatorRequired).toBe(true);
  });

  it("G4: recomputes generatorRequired to false when no trigger components present (LLM value was true)", () => {
    const result = validateManifest(
      makeManifest({
        components: [makeComp({ canonicalType: "wheel", generatorTrigger: false })],
        generatorRequired: true,
      })
    );
    expect(result).not.toBeNull();
    expect(result!.generatorRequired).toBe(false);
  });

  // roadmap test 16 — Rule G5 fires
  it("G5: clamps bore.height to parentDisc.height+3 when bore.height > parentDisc.height+5", () => {
    // bore=32, disc=25 → 32 > 25+5=30 → clamp to 25+3=28
    const result = validateManifest(
      makeManifest({
        objectType: "pulley",
        components: [
          makeComp({ id: "disc", canonicalType: "pulley_disc", sizeHint: { height: 25, radius: 80 }, generatorTrigger: false }),
          makeComp({ id: "bore", canonicalType: "bore",        sizeHint: { height: 32, radius: 10 }, generatorTrigger: false }),
        ],
        generatorRequired: false,
      })
    );
    expect(result).not.toBeNull();
    const bore = result!.components.find((c) => c.canonicalType === "bore");
    expect(bore!.sizeHint.height).toBe(28);
  });

  // roadmap test 17 — Rule G5 does NOT fire
  it("G5: does not clamp bore.height when bore.height <= parentDisc.height+5", () => {
    // bore=28, disc=25 → 28 > 25+5=30 is false → no clamping
    const result = validateManifest(
      makeManifest({
        objectType: "pulley",
        components: [
          makeComp({ id: "disc", canonicalType: "pulley_disc", sizeHint: { height: 25, radius: 80 }, generatorTrigger: false }),
          makeComp({ id: "bore", canonicalType: "bore",        sizeHint: { height: 28, radius: 10 }, generatorTrigger: false }),
        ],
        generatorRequired: false,
      })
    );
    expect(result).not.toBeNull();
    const bore = result!.components.find((c) => c.canonicalType === "bore");
    expect(bore!.sizeHint.height).toBe(28);
  });

  // roadmap test 20 — objectType normalisation in output
  it("normalises objectType in output ('spur_gear' becomes 'gear')", () => {
    const result = validateManifest(makeManifest({ objectType: "spur_gear" }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("gear");
  });

  it("G5: does not fire when no parent disc component is present", () => {
    const result = validateManifest(
      makeManifest({
        components: [
          makeComp({ id: "bore", canonicalType: "bore", sizeHint: { height: 50 }, generatorTrigger: false }),
        ],
      })
    );
    expect(result).not.toBeNull();
    const bore = result!.components.find((c) => c.canonicalType === "bore");
    expect(bore!.sizeHint.height).toBe(50);
  });

  it("G5: does not fire when bore has no height defined", () => {
    const result = validateManifest(
      makeManifest({
        components: [
          makeComp({ id: "disc", canonicalType: "pulley_disc", sizeHint: { height: 25, radius: 80 }, generatorTrigger: false }),
          makeComp({ id: "bore", canonicalType: "bore",        sizeHint: { radius: 10 },              generatorTrigger: false }),
        ],
        generatorRequired: false,
      })
    );
    expect(result).not.toBeNull();
    const bore = result!.components.find((c) => c.canonicalType === "bore");
    expect(bore!.sizeHint.height).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// findParentDisc
// ─────────────────────────────────────────────────────────────────────────────

describe("findParentDisc", () => {
  const bore: ComponentSpec = makeComp({ id: "bore", canonicalType: "bore", sizeHint: { radius: 10 } });

  it("returns null when no disc-type component is present", () => {
    expect(findParentDisc([bore, makeComp({ id: "hub", canonicalType: "hub" })], bore)).toBeNull();
  });

  it("returns the single disc-type component when exactly one candidate exists", () => {
    const disc = makeComp({ id: "disc", canonicalType: "pulley_disc", sizeHint: { height: 25, radius: 80 } });
    expect(findParentDisc([disc, bore], bore)).toBe(disc);
  });

  it("returns the largest-radius candidate when multiple disc-type components exist", () => {
    const inner = makeComp({ id: "inner", canonicalType: "disc",       sizeHint: { radius: 30 } });
    const outer = makeComp({ id: "outer", canonicalType: "pulley_disc", sizeHint: { radius: 80 } });
    expect(findParentDisc([inner, outer, bore], bore)).toBe(outer);
  });

  it("does not consider the bore itself as a candidate", () => {
    expect(findParentDisc([bore], bore)).toBeNull();
  });

  it("recognises bearing_outer_race and gear_disc as valid parent disc types", () => {
    const outerRace = makeComp({ id: "or", canonicalType: "bearing_outer_race", sizeHint: { radius: 50 } });
    const gearDisc  = makeComp({ id: "gd", canonicalType: "gear_disc",          sizeHint: { radius: 60 } });
    expect(findParentDisc([outerRace, bore], bore)).toBe(outerRace);
    expect(findParentDisc([gearDisc, bore], bore)).toBe(gearDisc);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// G7: domain mismatch gate
// ─────────────────────────────────────────────────────────────────────────────

describe("validateManifest — G7 domain mismatch gate", () => {

  // ── Gate fires — returns null ─────────────────────────────────────────────

  it("G7: rejects unknown-family object with laptop_chassis component", () => {
    expect(
      validateManifest(makeManifest({
        objectType: "coffee_mug",
        components: [makeComp({ canonicalType: "laptop_chassis", generatorTrigger: false })],
      }))
    ).toBeNull();
  });

  it("G7: rejects unknown-family object with lid_body component", () => {
    expect(
      validateManifest(makeManifest({
        objectType: "coffee_mug",
        components: [makeComp({ canonicalType: "lid_body", generatorTrigger: false })],
      }))
    ).toBeNull();
  });

  it("G7: rejects unknown-family object with hinge_barrel component", () => {
    expect(
      validateManifest(makeManifest({
        objectType: "coffee_mug",
        components: [makeComp({ canonicalType: "hinge_barrel", generatorTrigger: false })],
      }))
    ).toBeNull();
  });

  it("G7: rejects unknown-family object with screen_panel component (confirmed audit failure: mobile phone)", () => {
    expect(
      validateManifest(makeManifest({
        objectType: "mobile_phone",
        components: [makeComp({ canonicalType: "screen_panel", generatorTrigger: false })],
      }))
    ).toBeNull();
  });

  it("G7: rejects unknown-family object with gear_disc component", () => {
    expect(
      validateManifest(makeManifest({
        objectType: "vase",
        components: [makeComp({ canonicalType: "gear_disc", generatorTrigger: false })],
      }))
    ).toBeNull();
  });

  it("G7: rejects unknown-family object with bearing_ball component", () => {
    expect(
      validateManifest(makeManifest({
        objectType: "bottle",
        components: [makeComp({ canonicalType: "bearing_ball", generatorTrigger: false })],
      }))
    ).toBeNull();
  });

  it("G7: rejects unknown-family object with gripper_jaw component", () => {
    expect(
      validateManifest(makeManifest({
        objectType: "toy_robot",
        components: [makeComp({ canonicalType: "gripper_jaw", generatorTrigger: false })],
      }))
    ).toBeNull();
  });

  it("G7: rejects unknown-family object with pulley_disc component", () => {
    expect(
      validateManifest(makeManifest({
        objectType: "dinner_plate",
        components: [makeComp({ canonicalType: "pulley_disc", generatorTrigger: false })],
      }))
    ).toBeNull();
  });

  // ── Gate does NOT fire — returns result ───────────────────────────────────

  it("G7: passes unknown-family object using only cylinder_generic and bore", () => {
    const result = validateManifest(makeManifest({
      objectType: "coffee_mug",
      components: [
        makeComp({ id: "body",   canonicalType: "cylinder_generic", sizeHint: { height: 95, radius: 48 }, generatorTrigger: false }),
        makeComp({ id: "cavity", canonicalType: "bore",             sizeHint: { height: 88, radius: 41 }, generatorTrigger: false }),
        makeComp({ id: "handle", canonicalType: "cylinder_generic", sizeHint: { height: 14, radius: 28 }, generatorTrigger: false }),
      ],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("coffee_mug");
  });

  it("G7: passes unknown-family object using only generic structural types (wheel, box_body, shaft)", () => {
    const result = validateManifest(makeManifest({
      objectType: "toy_car",
      components: [
        makeComp({ id: "body",  canonicalType: "box_body", sizeHint: { width: 400, depth: 180, height: 120 }, generatorTrigger: false }),
        makeComp({ id: "wheel", canonicalType: "wheel",    sizeHint: { height: 40, radius: 35 },               generatorTrigger: false }),
        makeComp({ id: "axle",  canonicalType: "shaft",    sizeHint: { height: 200, radius: 8 },               generatorTrigger: false }),
      ],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("toy_car");
  });

  it("G7: passes unknown-family object using only fallback types (box_generic)", () => {
    const result = validateManifest(makeManifest({
      objectType: "unknown_enclosure",
      components: [makeComp({ canonicalType: "box_generic", generatorTrigger: false })],
    }));
    expect(result).not.toBeNull();
  });

  it("G7: does not fire for known family 'gear' even when manifest contains laptop_chassis", () => {
    const result = validateManifest(makeManifest({
      objectType: "gear",
      components: [makeComp({ canonicalType: "laptop_chassis", generatorTrigger: false })],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("gear");
  });

  it("G7: does not fire for known family after normalisation ('spur_gear' → 'gear')", () => {
    const result = validateManifest(makeManifest({
      objectType: "spur_gear",
      components: [makeComp({ canonicalType: "gear_disc", generatorTrigger: false })],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("gear");
    expect(result!.components[0].generatorTrigger).toBe(true); // G1 also fires
  });

  it("G7: does not fire for known family 'laptop' with laptop_chassis and lid_body", () => {
    const result = validateManifest(makeManifest({
      objectType: "laptop",
      components: [
        makeComp({ id: "base", canonicalType: "laptop_chassis", sizeHint: { width: 330, depth: 230, height: 22 }, generatorTrigger: false }),
        makeComp({ id: "lid",  canonicalType: "lid_body",       sizeHint: { width: 330, depth: 230, height: 8  }, generatorTrigger: false }),
      ],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("laptop");
  });

  it("G7: does not fire for known family 'pulley' with pulley_disc, v_groove_element, bore", () => {
    const result = validateManifest(makeManifest({
      objectType: "pulley",
      components: [
        makeComp({ id: "disc",   canonicalType: "pulley_disc",      sizeHint: { height: 24, radius: 50 }, generatorTrigger: false }),
        makeComp({ id: "groove", canonicalType: "v_groove_element", sizeHint: { height: 10, radius: 38 }, generatorTrigger: false }),
        makeComp({ id: "bore",   canonicalType: "bore",             sizeHint: { height: 26, radius: 8  }, generatorTrigger: false }),
      ],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("pulley");
  });

  it("G7: does not fire for known family 'bearing' with bearing_outer_race and bearing_ball", () => {
    const result = validateManifest(makeManifest({
      objectType: "bearing",
      components: [
        makeComp({ id: "outer", canonicalType: "bearing_outer_race", sizeHint: { height: 15, radius: 26 }, generatorTrigger: false }),
        makeComp({ id: "ball",  canonicalType: "bearing_ball",       sizeHint: { radius: 5 },               generatorTrigger: false }),
      ],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("bearing");
    expect(result!.generatorRequired).toBe(true); // G3 forces bearing_ball.generatorTrigger
  });

  // ── P0 stub family regression tests ──────────────────────────────────────

  it("P0/G7: 'cycle' resolves to 'bicycle' — G7 does not fire with bicycle-specific components", () => {
    const result = validateManifest(makeManifest({
      objectType: "cycle",
      components: [
        makeComp({ id: "handlebar", canonicalType: "handlebar",  sizeHint: { width: 600, radius: 12 }, generatorTrigger: false }),
        makeComp({ id: "seat",      canonicalType: "seat",       sizeHint: { width: 260, depth: 140, height: 40 }, generatorTrigger: false }),
        makeComp({ id: "fork",      canonicalType: "fork_blade", sizeHint: { height: 350, radius: 14 }, generatorTrigger: false }),
      ],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("bicycle");
  });

  it("P0/G7: 'mountain bicycle' resolves to 'bicycle' — G7 does not fire with bicycle-specific components", () => {
    const result = validateManifest(makeManifest({
      objectType: "mountain bicycle",
      components: [
        makeComp({ id: "handlebar", canonicalType: "handlebar", sizeHint: { width: 700, radius: 12 }, generatorTrigger: false }),
        makeComp({ id: "seat",      canonicalType: "seat",      sizeHint: { width: 270, depth: 150, height: 45 }, generatorTrigger: false }),
      ],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("bicycle");
  });

  it("P0/G7: 'wrench' resolves to 'generic_tool' — G7 does not fire with family-specific components", () => {
    const result = validateManifest(makeManifest({
      objectType: "wrench",
      components: [
        makeComp({ id: "body", canonicalType: "box_body", sizeHint: { width: 200, depth: 25, height: 18 }, generatorTrigger: false }),
      ],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("generic_tool");
  });

  it("P0/G7: 'airplane' resolves to 'aircraft_stub' — G7 does not fire", () => {
    const result = validateManifest(makeManifest({
      objectType: "airplane",
      components: [
        makeComp({ id: "fuselage", canonicalType: "cylinder_generic", sizeHint: { height: 500, radius: 30 }, generatorTrigger: false }),
        makeComp({ id: "wing",     canonicalType: "box_body",         sizeHint: { width: 600, depth: 80, height: 10 }, generatorTrigger: false }),
      ],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("aircraft_stub");
  });

  it("P0/G7: 'jet' resolves to 'aircraft_stub' — G7 does not fire", () => {
    const result = validateManifest(makeManifest({
      objectType: "jet",
      components: [
        makeComp({ id: "fuselage", canonicalType: "cylinder_generic", sizeHint: { height: 400, radius: 25 }, generatorTrigger: false }),
      ],
    }));
    expect(result).not.toBeNull();
    expect(result!.objectType).toBe("aircraft_stub");
  });
});
