import { describe, it, expect } from "vitest";
import {
  OPERATION_CATEGORIES,
  CORE_OPERATION_TYPES,
  OPERATION_LIFECYCLE_STATES,
  ENGINEERING_IDENTITIES,
  GROUP_TYPES,
  SYMMETRY_TYPES,
  LOAD_CASES,
  PRODUCT_CATEGORIES,
  EDGE_TYPES,
  VALIDATION_CLASSES,
  ASSEMBLY_REF_TYPES,
  PARAMETER_SOURCES,
  ENGINEERING_UNITS,
  type OperationCategory,
  type CoreOperationTypeName,
  type OperationLifecycleState,
  type EngineeringIdentity,
  type GroupType,
  type SymmetryType,
  type LoadCase,
  type EdgeType,
  type ValidationClass,
  type AssemblyRefType,
  type ParameterSource,
  type EngineeringUnit,
  type ParameterRef,
  type DesignIntentRef,
  type FastenerLibraryRef,
  type BearingLibraryRef,
  type ToleranceLibraryRef,
  type ComputedRef,
  type LiteralRef,
  type AssemblyRef,
  type OperationIntent,
  type OperationGroup,
  type EngineeringOperation,
  type OperationEdge,
  type EOGMetadata,
  type OperationGraph,
} from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// OPERATION_CATEGORIES
// ─────────────────────────────────────────────────────────────────────────────

describe("OPERATION_CATEGORIES", () => {
  it("contains exactly 12 entries", () => {
    expect(OPERATION_CATEGORIES).toHaveLength(12);
  });

  it("contains all 12 expected categories", () => {
    expect(OPERATION_CATEGORIES).toContain("form");
    expect(OPERATION_CATEGORIES).toContain("void");
    expect(OPERATION_CATEGORIES).toContain("structural");
    expect(OPERATION_CATEGORIES).toContain("fastening");
    expect(OPERATION_CATEGORIES).toContain("kinematic");
    expect(OPERATION_CATEGORIES).toContain("thermal");
    expect(OPERATION_CATEGORIES).toContain("interface");
    expect(OPERATION_CATEGORIES).toContain("seal");
    expect(OPERATION_CATEGORIES).toContain("tolerance");
    expect(OPERATION_CATEGORIES).toContain("appearance");
    expect(OPERATION_CATEGORIES).toContain("ergonomic");
    expect(OPERATION_CATEGORIES).toContain("pattern");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(OPERATION_CATEGORIES).size).toBe(OPERATION_CATEGORIES.length);
  });

  it("contains only lowercase strings", () => {
    for (const c of OPERATION_CATEGORIES) {
      expect(c).toBe(c.toLowerCase());
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// CORE_OPERATION_TYPES
// ─────────────────────────────────────────────────────────────────────────────

describe("CORE_OPERATION_TYPES", () => {
  it("contains exactly 67 entries", () => {
    expect(CORE_OPERATION_TYPES).toHaveLength(67);
  });

  it("contains all 6 form primitives", () => {
    expect(CORE_OPERATION_TYPES).toContain("solid_of_revolution");
    expect(CORE_OPERATION_TYPES).toContain("solid_of_extrusion");
    expect(CORE_OPERATION_TYPES).toContain("tubular_section");
    expect(CORE_OPERATION_TYPES).toContain("solid_of_sweep");
    expect(CORE_OPERATION_TYPES).toContain("solid_of_loft");
    expect(CORE_OPERATION_TYPES).toContain("compound_solid");
  });

  it("contains all 8 void operations", () => {
    expect(CORE_OPERATION_TYPES).toContain("shell");
    expect(CORE_OPERATION_TYPES).toContain("pocket");
    expect(CORE_OPERATION_TYPES).toContain("bore");
    expect(CORE_OPERATION_TYPES).toContain("counter_bore");
    expect(CORE_OPERATION_TYPES).toContain("counter_sink");
    expect(CORE_OPERATION_TYPES).toContain("slot");
    expect(CORE_OPERATION_TYPES).toContain("channel");
    expect(CORE_OPERATION_TYPES).toContain("cut_through");
  });

  it("contains all 8 fastening operations", () => {
    expect(CORE_OPERATION_TYPES).toContain("boss");
    expect(CORE_OPERATION_TYPES).toContain("screw_hole");
    expect(CORE_OPERATION_TYPES).toContain("tap_hole");
    expect(CORE_OPERATION_TYPES).toContain("bolt_circle");
    expect(CORE_OPERATION_TYPES).toContain("snap_fit");
    expect(CORE_OPERATION_TYPES).toContain("press_hole");
    expect(CORE_OPERATION_TYPES).toContain("heatsert_boss");
    expect(CORE_OPERATION_TYPES).toContain("pin_hole");
  });

  it("contains all 6 kinematic operations", () => {
    expect(CORE_OPERATION_TYPES).toContain("bearing_seat");
    expect(CORE_OPERATION_TYPES).toContain("keyway_slot");
    expect(CORE_OPERATION_TYPES).toContain("slide_bore");
    expect(CORE_OPERATION_TYPES).toContain("spline_interface");
    expect(CORE_OPERATION_TYPES).toContain("oil_seal_groove");
    expect(CORE_OPERATION_TYPES).toContain("thrust_face");
  });

  it("contains all 7 thermal operations", () => {
    expect(CORE_OPERATION_TYPES).toContain("cooling_fin");
    expect(CORE_OPERATION_TYPES).toContain("heat_sink");
    expect(CORE_OPERATION_TYPES).toContain("vent_slot");
    expect(CORE_OPERATION_TYPES).toContain("oring_groove");
    expect(CORE_OPERATION_TYPES).toContain("gasket_face");
    expect(CORE_OPERATION_TYPES).toContain("cooling_jacket");
    expect(CORE_OPERATION_TYPES).toContain("thermal_pad");
  });

  it("contains all 4 pattern operations", () => {
    expect(CORE_OPERATION_TYPES).toContain("linear_array");
    expect(CORE_OPERATION_TYPES).toContain("radial_array");
    expect(CORE_OPERATION_TYPES).toContain("mirror_set");
    expect(CORE_OPERATION_TYPES).toContain("grid_array");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(CORE_OPERATION_TYPES).size).toBe(CORE_OPERATION_TYPES.length);
  });

  it("contains only lowercase strings with underscores", () => {
    for (const t of CORE_OPERATION_TYPES) {
      expect(t).toBe(t.toLowerCase());
      expect(t).not.toContain(" ");
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// OPERATION_LIFECYCLE_STATES
// ─────────────────────────────────────────────────────────────────────────────

describe("OPERATION_LIFECYCLE_STATES", () => {
  it("contains exactly 6 entries", () => {
    expect(OPERATION_LIFECYCLE_STATES).toHaveLength(6);
  });

  it("contains all expected lifecycle states", () => {
    expect(OPERATION_LIFECYCLE_STATES).toContain("PLANNED");
    expect(OPERATION_LIFECYCLE_STATES).toContain("EXPANDED");
    expect(OPERATION_LIFECYCLE_STATES).toContain("READY");
    expect(OPERATION_LIFECYCLE_STATES).toContain("VALIDATED");
    expect(OPERATION_LIFECYCLE_STATES).toContain("FAILED");
    expect(OPERATION_LIFECYCLE_STATES).toContain("REPAIRED");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(OPERATION_LIFECYCLE_STATES).size).toBe(OPERATION_LIFECYCLE_STATES.length);
  });

  it("contains only uppercase strings", () => {
    for (const s of OPERATION_LIFECYCLE_STATES) {
      expect(s).toBe(s.toUpperCase());
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ENGINEERING_IDENTITIES
// ─────────────────────────────────────────────────────────────────────────────

describe("ENGINEERING_IDENTITIES", () => {
  it("contains exactly 31 entries", () => {
    expect(ENGINEERING_IDENTITIES).toHaveLength(31);
  });

  it("contains drive train identities", () => {
    expect(ENGINEERING_IDENTITIES).toContain("motor_bore");
    expect(ENGINEERING_IDENTITIES).toContain("shaft_bore");
    expect(ENGINEERING_IDENTITIES).toContain("output_bore");
  });

  it("contains fastening identities", () => {
    expect(ENGINEERING_IDENTITIES).toContain("mounting_boss");
    expect(ENGINEERING_IDENTITIES).toContain("snap_fit_hook");
    expect(ENGINEERING_IDENTITIES).toContain("snap_fit_ledge");
    expect(ENGINEERING_IDENTITIES).toContain("press_fit_hub");
    expect(ENGINEERING_IDENTITIES).toContain("alignment_pin_feature");
    expect(ENGINEERING_IDENTITIES).toContain("alignment_socket_feature");
  });

  it("contains sealing identities", () => {
    expect(ENGINEERING_IDENTITIES).toContain("oil_seal_feature");
    expect(ENGINEERING_IDENTITIES).toContain("gasket_seat");
    expect(ENGINEERING_IDENTITIES).toContain("oring_seat");
    expect(ENGINEERING_IDENTITIES).toContain("labyrinth_feature");
  });

  it("contains structural identities", () => {
    expect(ENGINEERING_IDENTITIES).toContain("primary_shell");
    expect(ENGINEERING_IDENTITIES).toContain("reinforcement_rib");
    expect(ENGINEERING_IDENTITIES).toContain("outer_form");
  });

  it("contains bearing identities", () => {
    expect(ENGINEERING_IDENTITIES).toContain("radial_bearing_seat");
    expect(ENGINEERING_IDENTITIES).toContain("thrust_bearing_seat");
  });

  it("contains thermal identities", () => {
    expect(ENGINEERING_IDENTITIES).toContain("heat_dissipation_fin");
    expect(ENGINEERING_IDENTITIES).toContain("cooling_channel_feature");
    expect(ENGINEERING_IDENTITIES).toContain("thermal_interface");
  });

  it("contains pattern identities", () => {
    expect(ENGINEERING_IDENTITIES).toContain("bolt_circle_set");
    expect(ENGINEERING_IDENTITIES).toContain("radial_rib_set");
    expect(ENGINEERING_IDENTITIES).toContain("snap_clip_set");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(ENGINEERING_IDENTITIES).size).toBe(ENGINEERING_IDENTITIES.length);
  });

  it("contains only lowercase strings with underscores", () => {
    for (const id of ENGINEERING_IDENTITIES) {
      expect(id).toBe(id.toLowerCase());
      expect(id).not.toContain(" ");
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GROUP_TYPES
// ─────────────────────────────────────────────────────────────────────────────

describe("GROUP_TYPES", () => {
  it("contains exactly 5 entries", () => {
    expect(GROUP_TYPES).toHaveLength(5);
  });

  it("contains all group types", () => {
    expect(GROUP_TYPES).toContain("COMPONENT");
    expect(GROUP_TYPES).toContain("SUBASSEMBLY");
    expect(GROUP_TYPES).toContain("MODULE");
    expect(GROUP_TYPES).toContain("ASSEMBLY");
    expect(GROUP_TYPES).toContain("EXECUTION_GROUP");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(GROUP_TYPES).size).toBe(GROUP_TYPES.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SYMMETRY_TYPES
// ─────────────────────────────────────────────────────────────────────────────

describe("SYMMETRY_TYPES", () => {
  it("contains exactly 5 entries", () => {
    expect(SYMMETRY_TYPES).toHaveLength(5);
  });

  it("contains all symmetry types", () => {
    expect(SYMMETRY_TYPES).toContain("NONE");
    expect(SYMMETRY_TYPES).toContain("AXIAL");
    expect(SYMMETRY_TYPES).toContain("BILATERAL");
    expect(SYMMETRY_TYPES).toContain("RADIAL");
    expect(SYMMETRY_TYPES).toContain("SPHERICAL");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(SYMMETRY_TYPES).size).toBe(SYMMETRY_TYPES.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// LOAD_CASES
// ─────────────────────────────────────────────────────────────────────────────

describe("LOAD_CASES", () => {
  it("contains exactly 9 entries", () => {
    expect(LOAD_CASES).toHaveLength(9);
  });

  it("contains all load cases", () => {
    expect(LOAD_CASES).toContain("static");
    expect(LOAD_CASES).toContain("axial");
    expect(LOAD_CASES).toContain("radial");
    expect(LOAD_CASES).toContain("torsional");
    expect(LOAD_CASES).toContain("bending");
    expect(LOAD_CASES).toContain("impact");
    expect(LOAD_CASES).toContain("fatigue");
    expect(LOAD_CASES).toContain("thermal");
    expect(LOAD_CASES).toContain("pressure");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(LOAD_CASES).size).toBe(LOAD_CASES.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PRODUCT_CATEGORIES
// ─────────────────────────────────────────────────────────────────────────────

describe("PRODUCT_CATEGORIES", () => {
  it("contains exactly 15 entries", () => {
    expect(PRODUCT_CATEGORIES).toHaveLength(15);
  });

  it("contains common product categories", () => {
    expect(PRODUCT_CATEGORIES).toContain("plastic_consumer_housing");
    expect(PRODUCT_CATEGORIES).toContain("electric_motor");
    expect(PRODUCT_CATEGORIES).toContain("gearbox");
    expect(PRODUCT_CATEGORIES).toContain("robot_arm_link");
    expect(PRODUCT_CATEGORIES).toContain("robot_arm_joint");
    expect(PRODUCT_CATEGORIES).toContain("pump_housing");
    expect(PRODUCT_CATEGORIES).toContain("heat_exchanger");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(PRODUCT_CATEGORIES).size).toBe(PRODUCT_CATEGORIES.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// EDGE_TYPES
// ─────────────────────────────────────────────────────────────────────────────

describe("EDGE_TYPES", () => {
  it("contains exactly 4 entries", () => {
    expect(EDGE_TYPES).toHaveLength(4);
  });

  it("contains all 4 edge types", () => {
    expect(EDGE_TYPES).toContain("MODIFIES");
    expect(EDGE_TYPES).toContain("REQUIRES");
    expect(EDGE_TYPES).toContain("COMPOSES");
    expect(EDGE_TYPES).toContain("SYMMETRY_TWIN");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(EDGE_TYPES).size).toBe(EDGE_TYPES.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// VALIDATION_CLASSES
// ─────────────────────────────────────────────────────────────────────────────

describe("VALIDATION_CLASSES", () => {
  it("contains exactly 4 entries", () => {
    expect(VALIDATION_CLASSES).toHaveLength(4);
  });

  it("contains all 4 validation classes", () => {
    expect(VALIDATION_CLASSES).toContain("LOCAL");
    expect(VALIDATION_CLASSES).toContain("GLOBAL");
    expect(VALIDATION_CLASSES).toContain("MANUFACTURING");
    expect(VALIDATION_CLASSES).toContain("ASSEMBLY");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(VALIDATION_CLASSES).size).toBe(VALIDATION_CLASSES.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ASSEMBLY_REF_TYPES
// ─────────────────────────────────────────────────────────────────────────────

describe("ASSEMBLY_REF_TYPES", () => {
  it("contains exactly 8 entries", () => {
    expect(ASSEMBLY_REF_TYPES).toHaveLength(8);
  });

  it("contains all 8 assembly reference types", () => {
    expect(ASSEMBLY_REF_TYPES).toContain("BOLTED_TO");
    expect(ASSEMBLY_REF_TYPES).toContain("PRESS_FIT");
    expect(ASSEMBLY_REF_TYPES).toContain("SHRINK_FIT");
    expect(ASSEMBLY_REF_TYPES).toContain("CONCENTRIC");
    expect(ASSEMBLY_REF_TYPES).toContain("AXIS_ALIGNMENT");
    expect(ASSEMBLY_REF_TYPES).toContain("STACKED");
    expect(ASSEMBLY_REF_TYPES).toContain("WELDED_TO");
    expect(ASSEMBLY_REF_TYPES).toContain("PIVOTS_ON");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(ASSEMBLY_REF_TYPES).size).toBe(ASSEMBLY_REF_TYPES.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PARAMETER_SOURCES
// ─────────────────────────────────────────────────────────────────────────────

describe("PARAMETER_SOURCES", () => {
  it("contains exactly 10 entries", () => {
    expect(PARAMETER_SOURCES).toHaveLength(10);
  });

  it("contains all library sources", () => {
    expect(PARAMETER_SOURCES).toContain("DesignIntent");
    expect(PARAMETER_SOURCES).toContain("FastenerLibrary");
    expect(PARAMETER_SOURCES).toContain("BearingLibrary");
    expect(PARAMETER_SOURCES).toContain("MaterialLibrary");
    expect(PARAMETER_SOURCES).toContain("ToleranceLibrary");
    expect(PARAMETER_SOURCES).toContain("ManufacturingLibrary");
    expect(PARAMETER_SOURCES).toContain("GeometricVocabularyLibrary");
    expect(PARAMETER_SOURCES).toContain("ComponentSpec");
    expect(PARAMETER_SOURCES).toContain("Computed");
    expect(PARAMETER_SOURCES).toContain("Literal");
  });

  it("contains no duplicate entries", () => {
    expect(new Set(PARAMETER_SOURCES).size).toBe(PARAMETER_SOURCES.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ENGINEERING_UNITS
// ─────────────────────────────────────────────────────────────────────────────

describe("ENGINEERING_UNITS", () => {
  it("contains no duplicate entries", () => {
    expect(new Set(ENGINEERING_UNITS).size).toBe(ENGINEERING_UNITS.length);
  });

  it("contains length units", () => {
    expect(ENGINEERING_UNITS).toContain("mm");
    expect(ENGINEERING_UNITS).toContain("m");
    expect(ENGINEERING_UNITS).toContain("inch");
  });

  it("contains angle units", () => {
    expect(ENGINEERING_UNITS).toContain("deg");
    expect(ENGINEERING_UNITS).toContain("rad");
  });

  it("contains force and stress units", () => {
    expect(ENGINEERING_UNITS).toContain("N");
    expect(ENGINEERING_UNITS).toContain("kN");
    expect(ENGINEERING_UNITS).toContain("MPa");
    expect(ENGINEERING_UNITS).toContain("GPa");
  });

  it("contains torque units", () => {
    expect(ENGINEERING_UNITS).toContain("Nm");
    expect(ENGINEERING_UNITS).toContain("Nmm");
  });

  it("contains dimensionless markers", () => {
    expect(ENGINEERING_UNITS).toContain("count");
    expect(ENGINEERING_UNITS).toContain("none");
    expect(ENGINEERING_UNITS).toContain("ratio");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Interface shape verification
// ─────────────────────────────────────────────────────────────────────────────

describe("ParameterRef discriminated union", () => {
  it("LiteralRef requires literal and explicit unit", () => {
    const ref: LiteralRef = { source: "Literal", literal: 6.35, unit: "mm" };
    expect(ref.literal).toBe(6.35);
    expect(ref.unit).toBe("mm");
  });

  it("LiteralRef accepts null unit for dimensionless values", () => {
    const ref: LiteralRef = { source: "Literal", literal: 4, unit: null };
    expect(ref.literal).toBe(4);
    expect(ref.unit).toBeNull();
  });

  it("LiteralRef accepts string literal with null unit", () => {
    const ref: LiteralRef = { source: "Literal", literal: "H7", unit: null };
    expect(ref.literal).toBe("H7");
    expect(ref.unit).toBeNull();
  });

  it("ComputedRef requires expression and explicit unit", () => {
    const ref: ComputedRef = { source: "Computed", expression: "bore_diam * 0.5", unit: "mm" };
    expect(ref.expression).toBe("bore_diam * 0.5");
    expect(ref.unit).toBe("mm");
  });

  it("ComputedRef accepts null unit", () => {
    const ref: ComputedRef = { source: "Computed", expression: "count_a + count_b", unit: null };
    expect(ref.unit).toBeNull();
  });

  it("DesignIntentRef requires field only", () => {
    const ref: DesignIntentRef = { source: "DesignIntent", field: "wallThicknessMm" };
    expect(ref.field).toBe("wallThicknessMm");
  });

  it("BearingLibraryRef requires series only", () => {
    const ref: BearingLibraryRef = { source: "BearingLibrary", series: "6204" };
    expect(ref.series).toBe("6204");
  });

  it("FastenerLibraryRef requires key with optional standard", () => {
    const ref: FastenerLibraryRef = { source: "FastenerLibrary", key: "M6", standard: "ISO" };
    expect(ref.key).toBe("M6");
    expect(ref.standard).toBe("ISO");
  });

  it("ToleranceLibraryRef requires key", () => {
    const ref: ToleranceLibraryRef = { source: "ToleranceLibrary", key: "H7" };
    expect(ref.key).toBe("H7");
  });
});

describe("ParameterRef union type", () => {
  it("accepts a DesignIntent ref", () => {
    const ref: ParameterRef = { source: "DesignIntent", field: "wallThicknessMm" };
    expect(ref.source).toBe("DesignIntent");
    if (ref.source === "DesignIntent") expect(ref.field).toBe("wallThicknessMm");
  });

  it("accepts a FastenerLibrary ref", () => {
    const ref: ParameterRef = { source: "FastenerLibrary", key: "M4", standard: "ISO" };
    if (ref.source === "FastenerLibrary") expect(ref.key).toBe("M4");
  });

  it("accepts a BearingLibrary ref", () => {
    const ref: ParameterRef = { source: "BearingLibrary", series: "6204" };
    if (ref.source === "BearingLibrary") expect(ref.series).toBe("6204");
  });

  it("accepts a Computed ref with unit", () => {
    const ref: ParameterRef = { source: "Computed", expression: "2.5 * screwDiam", unit: null };
    if (ref.source === "Computed") {
      expect(ref.expression).toBe("2.5 * screwDiam");
      expect(ref.unit).toBeNull();
    }
  });

  it("accepts a Literal ref with numeric value and unit", () => {
    const ref: ParameterRef = { source: "Literal", literal: 42, unit: "mm" };
    if (ref.source === "Literal") {
      expect(ref.literal).toBe(42);
      expect(ref.unit).toBe("mm");
    }
  });

  it("accepts a Literal ref with string value and null unit", () => {
    const ref: ParameterRef = { source: "Literal", literal: "H7", unit: null };
    if (ref.source === "Literal") {
      expect(ref.literal).toBe("H7");
      expect(ref.unit).toBeNull();
    }
  });
});

describe("AssemblyRef interface", () => {
  it("accepts a BOLTED_TO assembly ref", () => {
    const ref: AssemblyRef = {
      hintId: "hint_1",
      type: "BOLTED_TO",
      primaryComponent: "motor",
      secondaryComponent: "gearbox",
    };
    expect(ref.type).toBe("BOLTED_TO");
  });

  it("accepts a CONCENTRIC assembly ref", () => {
    const ref: AssemblyRef = {
      hintId: "hint_2",
      type: "CONCENTRIC",
      primaryComponent: "shaft",
      secondaryComponent: "hub",
    };
    expect(ref.type).toBe("CONCENTRIC");
  });
});

describe("OperationIntent interface", () => {
  it("accepts a minimal intent (all nulls/empty)", () => {
    const intent: OperationIntent = {
      standards: [],
      loadCases: [],
      symmetry: "NONE",
      fitClass: null,
      quantity: null,
      notes: [],
    };
    expect(intent.symmetry).toBe("NONE");
    expect(intent.fitClass).toBeNull();
    expect(intent.quantity).toBeNull();
  });

  it("accepts a motor bore intent with load cases and symmetry", () => {
    const intent: OperationIntent = {
      standards: ["ISO 286-1"],
      loadCases: ["axial", "radial"],
      symmetry: "AXIAL",
      fitClass: "H7/p6",
      quantity: null,
      notes: ["Interference fit required for press assembly"],
    };
    expect(intent.loadCases).toContain("axial");
    expect(intent.symmetry).toBe("AXIAL");
    expect(intent.fitClass).toBe("H7/p6");
    expect(intent.standards).toContain("ISO 286-1");
  });

  it("accepts an intent with quantity for arrayed features", () => {
    const intent: OperationIntent = {
      standards: [],
      loadCases: ["static"],
      symmetry: "RADIAL",
      fitClass: null,
      quantity: 6,
      notes: [],
    };
    expect(intent.quantity).toBe(6);
    expect(intent.symmetry).toBe("RADIAL");
  });

  it("accepts all valid symmetry types", () => {
    const types: SymmetryType[] = ["NONE", "AXIAL", "BILATERAL", "RADIAL", "SPHERICAL"];
    for (const sym of types) {
      const intent: OperationIntent = {
        standards: [],
        loadCases: [],
        symmetry: sym,
        fitClass: null,
        quantity: null,
        notes: [],
      };
      expect(intent.symmetry).toBe(sym);
    }
  });

  it("accepts all valid load cases", () => {
    const lcs: LoadCase[] = [
      "static", "axial", "radial", "torsional", "bending",
      "impact", "fatigue", "thermal", "pressure",
    ];
    const intent: OperationIntent = {
      standards: [],
      loadCases: lcs,
      symmetry: "NONE",
      fitClass: null,
      quantity: null,
      notes: [],
    };
    expect(intent.loadCases).toHaveLength(9);
  });
});

describe("OperationGroup interface", () => {
  it("accepts a COMPONENT group", () => {
    const group: OperationGroup = {
      groupId: "grp_housing",
      groupType: "COMPONENT",
      label: "Motor Housing",
      memberOperationIds: ["outer_form_1", "shell_1"],
      parentGroupId: null,
    };
    expect(group.groupType).toBe("COMPONENT");
    expect(group.memberOperationIds).toHaveLength(2);
    expect(group.parentGroupId).toBeNull();
  });

  it("accepts a nested group with a parentGroupId", () => {
    const group: OperationGroup = {
      groupId: "grp_motor_sub",
      groupType: "SUBASSEMBLY",
      label: "Motor Subassembly",
      memberOperationIds: ["bearing_seat_1", "oil_seal_1"],
      parentGroupId: "grp_motor_assembly",
    };
    expect(group.groupType).toBe("SUBASSEMBLY");
    expect(group.parentGroupId).toBe("grp_motor_assembly");
  });

  it("accepts all group types", () => {
    const types: GroupType[] = [
      "COMPONENT", "SUBASSEMBLY", "MODULE", "ASSEMBLY", "EXECUTION_GROUP",
    ];
    for (const gt of types) {
      const group: OperationGroup = {
        groupId: `grp_${gt}`,
        groupType: gt,
        label: gt,
        memberOperationIds: [],
        parentGroupId: null,
      };
      expect(group.groupType).toBe(gt);
    }
  });
});

describe("EngineeringOperation interface", () => {
  it("accepts a minimal valid operation", () => {
    const op: EngineeringOperation = {
      operationId: "outer_form_1",
      operationType: "solid_of_revolution",
      category: "form",
      componentId: "motor_housing",
      patternOrigin: "MotorHousing",
      engineeringPurpose: "Primary solid form of motor housing",
      engineeringIdentity: "outer_form",
      lifecycleState: "PLANNED",
      requires: [],
      modifies: null,
      composedOf: [],
      parameterRefs: {},
      intent: null,
      assemblyRefs: [],
      manufacturingNote: null,
      validationClass: ["LOCAL", "GLOBAL"],
    };
    expect(op.operationId).toBe("outer_form_1");
    expect(op.operationType).toBe("solid_of_revolution");
    expect(op.category).toBe("form");
    expect(op.engineeringIdentity).toBe("outer_form");
    expect(op.lifecycleState).toBe("PLANNED");
    expect(op.intent).toBeNull();
    expect(op.assemblyRefs).toHaveLength(0);
  });

  it("accepts an operation with engineeringIdentity null", () => {
    const op: EngineeringOperation = {
      operationId: "fillet_final",
      operationType: "fillet_array",
      category: "structural",
      componentId: "housing",
      patternOrigin: null,
      engineeringPurpose: "Final fillet pass on all edges",
      engineeringIdentity: null,
      lifecycleState: "PLANNED",
      requires: [],
      modifies: null,
      composedOf: [],
      parameterRefs: {},
      intent: null,
      assemblyRefs: [],
      manufacturingNote: null,
      validationClass: [],
    };
    expect(op.engineeringIdentity).toBeNull();
    expect(op.patternOrigin).toBeNull();
  });

  it("accepts an operation with full dependency chain and intent", () => {
    const op: EngineeringOperation = {
      operationId: "shell_1",
      operationType: "shell",
      category: "void",
      componentId: "motor_housing",
      patternOrigin: "MotorHousing",
      engineeringPurpose: "Structural shell for injection-molded housing",
      engineeringIdentity: "primary_shell",
      lifecycleState: "PLANNED",
      requires: ["outer_form_1"],
      modifies: "outer_form_1",
      composedOf: [],
      parameterRefs: {
        wallMm: { source: "DesignIntent", field: "wallThicknessMm" },
      },
      intent: {
        standards: [],
        loadCases: ["static"],
        symmetry: "AXIAL",
        fitClass: null,
        quantity: null,
        notes: ["Wall thickness must meet injection molding minimum"],
      },
      assemblyRefs: [],
      manufacturingNote: "Wall thickness must meet injection molding minimum",
      validationClass: ["LOCAL", "MANUFACTURING"],
    };
    expect(op.requires).toContain("outer_form_1");
    expect(op.modifies).toBe("outer_form_1");
    expect(op.engineeringIdentity).toBe("primary_shell");
    expect(op.intent?.symmetry).toBe("AXIAL");
    expect(op.lifecycleState).toBe("PLANNED");
  });

  it("accepts an operation with assemblyRefs and bolt circle identity", () => {
    const op: EngineeringOperation = {
      operationId: "bolt_circle_1",
      operationType: "bolt_circle",
      category: "fastening",
      componentId: "motor_housing",
      patternOrigin: "BoltCircle",
      engineeringPurpose: "Bolt circle for motor-to-gearbox flange connection",
      engineeringIdentity: "bolt_circle_set",
      lifecycleState: "PLANNED",
      requires: ["mounting_flange_1"],
      modifies: "mounting_flange_1",
      composedOf: ["screw_hole_0", "screw_hole_1", "screw_hole_2", "screw_hole_3"],
      parameterRefs: {
        screwDiam: { source: "FastenerLibrary", key: "M6", standard: "ISO" },
        count: { source: "Literal", literal: 4, unit: "count" },
      },
      intent: {
        standards: ["ISO 4762"],
        loadCases: ["static"],
        symmetry: "RADIAL",
        fitClass: null,
        quantity: 4,
        notes: [],
      },
      assemblyRefs: [
        {
          hintId: "hint_bolt_connection",
          type: "BOLTED_TO",
          primaryComponent: "motor_housing",
          secondaryComponent: "gearbox_housing",
        },
      ],
      manufacturingNote: null,
      validationClass: ["LOCAL", "GLOBAL", "ASSEMBLY"],
    };
    expect(op.composedOf).toHaveLength(4);
    expect(op.assemblyRefs).toHaveLength(1);
    expect(op.assemblyRefs[0].type).toBe("BOLTED_TO");
    expect(op.intent?.quantity).toBe(4);
    expect(op.engineeringIdentity).toBe("bolt_circle_set");
  });

  it("accepts an operation with multiple assemblyRefs", () => {
    const op: EngineeringOperation = {
      operationId: "three_way_joint",
      operationType: "bolt_circle",
      category: "fastening",
      componentId: "frame",
      patternOrigin: null,
      engineeringPurpose: "Three-component joint",
      engineeringIdentity: null,
      lifecycleState: "PLANNED",
      requires: [],
      modifies: null,
      composedOf: [],
      parameterRefs: {},
      intent: null,
      assemblyRefs: [
        { hintId: "h1", type: "BOLTED_TO", primaryComponent: "a", secondaryComponent: "b" },
        { hintId: "h2", type: "BOLTED_TO", primaryComponent: "a", secondaryComponent: "c" },
      ],
      manufacturingNote: null,
      validationClass: [],
    };
    expect(op.assemblyRefs).toHaveLength(2);
    expect(op.assemblyRefs[1].secondaryComponent).toBe("c");
  });

  it("accepts a bearing seat operation with kinematic identity", () => {
    const op: EngineeringOperation = {
      operationId: "bearing_seat_1",
      operationType: "bearing_seat",
      category: "kinematic",
      componentId: "motor_housing",
      patternOrigin: "BearingSeat",
      engineeringPurpose: "Radial bearing seat for 6204 deep groove ball bearing",
      engineeringIdentity: "radial_bearing_seat",
      lifecycleState: "PLANNED",
      requires: ["outer_form_1"],
      modifies: null,
      composedOf: [],
      parameterRefs: {
        bore: { source: "BearingLibrary", series: "6204" },
        fit: { source: "ToleranceLibrary", key: "H7" },
      },
      intent: {
        standards: ["ISO 15", "DIN 625"],
        loadCases: ["axial", "radial"],
        symmetry: "AXIAL",
        fitClass: "H7/p6",
        quantity: null,
        notes: [],
      },
      assemblyRefs: [],
      manufacturingNote: null,
      validationClass: ["LOCAL", "GLOBAL"],
    };
    expect(op.engineeringIdentity).toBe("radial_bearing_seat");
    expect(op.intent?.loadCases).toContain("axial");
    expect(op.intent?.fitClass).toBe("H7/p6");
    expect(op.lifecycleState).toBe("PLANNED");
  });

  it("accepts all valid lifecycle states", () => {
    const states: OperationLifecycleState[] = [
      "PLANNED", "EXPANDED", "READY", "VALIDATED", "FAILED", "REPAIRED",
    ];
    for (const state of states) {
      const op: EngineeringOperation = {
        operationId: `op_${state}`,
        operationType: "bore",
        category: "void",
        componentId: "c",
        patternOrigin: null,
        engineeringPurpose: "test",
        engineeringIdentity: null,
        lifecycleState: state,
        requires: [],
        modifies: null,
        composedOf: [],
        parameterRefs: {},
        intent: null,
        assemblyRefs: [],
        manufacturingNote: null,
        validationClass: [],
      };
      expect(op.lifecycleState).toBe(state);
    }
  });
});

describe("OperationEdge interface", () => {
  it("accepts a MODIFIES edge", () => {
    const edge: OperationEdge = { from: "shell_1", to: "outer_form_1", type: "MODIFIES" };
    expect(edge.type).toBe("MODIFIES");
  });

  it("accepts a REQUIRES edge", () => {
    const edge: OperationEdge = { from: "boss_1", to: "shell_1", type: "REQUIRES" };
    expect(edge.type).toBe("REQUIRES");
  });

  it("accepts a COMPOSES edge", () => {
    const edge: OperationEdge = { from: "bolt_circle_1", to: "screw_hole_0", type: "COMPOSES" };
    expect(edge.type).toBe("COMPOSES");
  });

  it("accepts a SYMMETRY_TWIN edge", () => {
    const edge: OperationEdge = { from: "boss_0", to: "boss_0_mirror", type: "SYMMETRY_TWIN" };
    expect(edge.type).toBe("SYMMETRY_TWIN");
  });
});

describe("EOGMetadata interface", () => {
  it("accepts a complete metadata object", () => {
    const meta: EOGMetadata = {
      schemaVersion: "2.0.0",
      pipelineVersion: "0.3.0",
      generatedAt: "2026-07-01T00:00:00.000Z",
      productCategory: "plastic_consumer_housing",
      componentCount: 2,
      featureCount: 8,
      operationCount: 14,
    };
    expect(meta.schemaVersion).toBe("2.0.0");
    expect(meta.pipelineVersion).toBe("0.3.0");
    expect(meta.componentCount).toBe(2);
    expect(meta.operationCount).toBe(14);
  });

  it("accepts free-form productCategory strings beyond PRODUCT_CATEGORIES", () => {
    const meta: EOGMetadata = {
      schemaVersion: "2.0.0",
      pipelineVersion: "0.3.0",
      generatedAt: "2026-07-01T00:00:00.000Z",
      productCategory: "custom_industrial_robot",
      componentCount: 0,
      featureCount: 0,
      operationCount: 0,
    };
    expect(meta.productCategory).toBe("custom_industrial_robot");
  });
});

describe("OperationGraph interface", () => {
  it("accepts an empty graph with metadata", () => {
    const graph: OperationGraph = {
      nodes: {},
      edges: [],
      roots: [],
      componentIndex: {},
      groups: [],
      groupIndex: {},
      metadata: {
        schemaVersion: "2.0.0",
        pipelineVersion: "0.3.0",
        generatedAt: "2026-07-01T00:00:00.000Z",
        productCategory: "generic",
        componentCount: 0,
        featureCount: 0,
        operationCount: 0,
      },
    };
    expect(Object.keys(graph.nodes)).toHaveLength(0);
    expect(graph.groups).toHaveLength(0);
    expect(Object.keys(graph.groupIndex)).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Type union coverage
// ─────────────────────────────────────────────────────────────────────────────

describe("OperationCategory type coverage", () => {
  it("all OperationCategory values are members of OPERATION_CATEGORIES", () => {
    const cats: OperationCategory[] = [
      "form", "void", "structural", "fastening", "kinematic", "thermal",
      "interface", "seal", "tolerance", "appearance", "ergonomic", "pattern",
    ];
    for (const c of cats) {
      expect((OPERATION_CATEGORIES as readonly string[]).includes(c)).toBe(true);
    }
  });
});

describe("OperationLifecycleState type coverage", () => {
  it("all OperationLifecycleState values are members of OPERATION_LIFECYCLE_STATES", () => {
    const states: OperationLifecycleState[] = [
      "PLANNED", "EXPANDED", "READY", "VALIDATED", "FAILED", "REPAIRED",
    ];
    for (const s of states) {
      expect((OPERATION_LIFECYCLE_STATES as readonly string[]).includes(s)).toBe(true);
    }
  });
});

describe("EngineeringIdentity type coverage", () => {
  it("known EngineeringIdentity values are members of ENGINEERING_IDENTITIES", () => {
    const ids: EngineeringIdentity[] = [
      "motor_bore", "mounting_boss", "primary_shell", "radial_bearing_seat",
      "heat_dissipation_fin", "bolt_circle_set",
    ];
    for (const id of ids) {
      expect((ENGINEERING_IDENTITIES as readonly string[]).includes(id)).toBe(true);
    }
  });
});

describe("GroupType type coverage", () => {
  it("all GroupType values are members of GROUP_TYPES", () => {
    const types: GroupType[] = [
      "COMPONENT", "SUBASSEMBLY", "MODULE", "ASSEMBLY", "EXECUTION_GROUP",
    ];
    for (const t of types) {
      expect((GROUP_TYPES as readonly string[]).includes(t)).toBe(true);
    }
  });
});

describe("EdgeType type coverage", () => {
  it("all EdgeType values are members of EDGE_TYPES", () => {
    const types: EdgeType[] = ["MODIFIES", "REQUIRES", "COMPOSES", "SYMMETRY_TWIN"];
    for (const t of types) {
      expect((EDGE_TYPES as readonly string[]).includes(t)).toBe(true);
    }
  });
});

describe("ValidationClass type coverage", () => {
  it("all ValidationClass values are members of VALIDATION_CLASSES", () => {
    const classes: ValidationClass[] = ["LOCAL", "GLOBAL", "MANUFACTURING", "ASSEMBLY"];
    for (const c of classes) {
      expect((VALIDATION_CLASSES as readonly string[]).includes(c)).toBe(true);
    }
  });
});

describe("AssemblyRefType type coverage", () => {
  it("all AssemblyRefType values are members of ASSEMBLY_REF_TYPES", () => {
    const types: AssemblyRefType[] = [
      "BOLTED_TO", "PRESS_FIT", "SHRINK_FIT", "CONCENTRIC",
      "AXIS_ALIGNMENT", "STACKED", "WELDED_TO", "PIVOTS_ON",
    ];
    for (const t of types) {
      expect((ASSEMBLY_REF_TYPES as readonly string[]).includes(t)).toBe(true);
    }
  });
});

describe("ParameterSource type coverage", () => {
  it("all ParameterSource values are members of PARAMETER_SOURCES", () => {
    const sources: ParameterSource[] = [
      "DesignIntent", "FastenerLibrary", "BearingLibrary", "MaterialLibrary",
      "ToleranceLibrary", "ManufacturingLibrary", "GeometricVocabularyLibrary",
      "ComponentSpec", "Computed", "Literal",
    ];
    for (const s of sources) {
      expect((PARAMETER_SOURCES as readonly string[]).includes(s)).toBe(true);
    }
  });
});

describe("EngineeringUnit type coverage", () => {
  it("all ENGINEERING_UNITS values are valid EngineeringUnit types", () => {
    for (const unit of ENGINEERING_UNITS) {
      const u: EngineeringUnit = unit;
      expect(typeof u).toBe("string");
    }
  });
});

describe("CoreOperationTypeName type coverage", () => {
  it("a known CoreOperationTypeName is a member of CORE_OPERATION_TYPES", () => {
    const t: CoreOperationTypeName = "bearing_seat";
    expect((CORE_OPERATION_TYPES as readonly string[]).includes(t)).toBe(true);
  });
});
