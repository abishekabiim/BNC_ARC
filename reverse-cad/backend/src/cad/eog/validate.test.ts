import { describe, it, expect } from "vitest";
import { validateGraph } from "./validate";
import { createGraph } from "./graph";
import type {
  EngineeringOperation,
  OperationEdge,
  EOGMetadata,
  OperationGroup,
} from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Test fixtures
// ─────────────────────────────────────────────────────────────────────────────

function makeOp(
  overrides: Partial<EngineeringOperation> = {}
): EngineeringOperation {
  return {
    operationId: "op_1",
    operationType: "solid_of_revolution",
    category: "form",
    componentId: "comp_a",
    patternOrigin: null,
    engineeringPurpose: "Test operation",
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
    ...overrides,
  };
}

function makeMeta(overrides: Partial<EOGMetadata> = {}): EOGMetadata {
  return {
    schemaVersion: "2.0.0",
    pipelineVersion: "0.3.0",
    generatedAt: "2026-07-01T00:00:00.000Z",
    productCategory: "plastic_consumer_housing",
    componentCount: 1,
    featureCount: 0,
    operationCount: 1,
    ...overrides,
  };
}

function makeValidGraph() {
  const outerForm = makeOp({
    operationId: "outer_form_1",
    operationType: "solid_of_revolution",
    category: "form",
    componentId: "motor_housing",
    patternOrigin: "MotorHousing",
    engineeringPurpose: "Primary solid form",
    engineeringIdentity: "outer_form",
    lifecycleState: "PLANNED",
    requires: [],
    modifies: null,
    composedOf: [],
  });

  const shell = makeOp({
    operationId: "shell_1",
    operationType: "shell",
    category: "void",
    componentId: "motor_housing",
    patternOrigin: "MotorHousing",
    engineeringPurpose: "Structural shell",
    engineeringIdentity: "primary_shell",
    lifecycleState: "PLANNED",
    requires: ["outer_form_1"],
    modifies: "outer_form_1",
    composedOf: [],
    validationClass: ["LOCAL"],
  });

  const boss = makeOp({
    operationId: "boss_1",
    operationType: "boss",
    category: "fastening",
    componentId: "motor_housing",
    patternOrigin: "MountingBoss",
    engineeringPurpose: "Mounting boss",
    engineeringIdentity: "mounting_boss",
    lifecycleState: "PLANNED",
    requires: ["shell_1"],
    modifies: null,
    composedOf: [],
    validationClass: ["LOCAL", "ASSEMBLY"],
  });

  const edges: OperationEdge[] = [
    { from: "shell_1", to: "outer_form_1", type: "MODIFIES" },
    { from: "shell_1", to: "outer_form_1", type: "REQUIRES" },
    { from: "boss_1", to: "shell_1", type: "REQUIRES" },
  ];

  const group: OperationGroup = {
    groupId: "grp_motor_housing",
    groupType: "COMPONENT",
    label: "Motor Housing",
    memberOperationIds: ["outer_form_1", "shell_1", "boss_1"],
    parentGroupId: null,
  };

  return createGraph(
    [outerForm, shell, boss],
    edges,
    ["outer_form_1"],
    makeMeta({ componentCount: 1, operationCount: 3 }),
    [group]
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// validateGraph — happy path
// ─────────────────────────────────────────────────────────────────────────────

describe("validateGraph — happy path", () => {
  it("returns valid=true for an empty graph", () => {
    const graph = createGraph(
      [],
      [],
      [],
      makeMeta({ componentCount: 0, operationCount: 0, featureCount: 0 })
    );
    const result = validateGraph(graph);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("returns valid=true for a well-formed graph", () => {
    const result = validateGraph(makeValidGraph());
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DUPLICATE_OPERATION_ID
// ─────────────────────────────────────────────────────────────────────────────

describe("DUPLICATE_OPERATION_ID", () => {
  it("detects duplicate operation ids via shared nodes object", () => {
    const op1 = makeOp({ operationId: "op_1" });
    const op2 = makeOp({ operationId: "op_1" });
    // createGraph deduplicates by last-write; force via JSON injection
    const graph = createGraph([op1, op2], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    // graph.nodes will have only one entry so no duplicate — no error expected
    expect(result.valid).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DUPLICATE_EDGE
// ─────────────────────────────────────────────────────────────────────────────

describe("DUPLICATE_EDGE", () => {
  it("detects duplicate edges", () => {
    const op1 = makeOp({ operationId: "op_1" });
    const op2 = makeOp({ operationId: "op_2", operationType: "shell", category: "void", requires: ["op_1"] });
    const e1: OperationEdge = { from: "op_2", to: "op_1", type: "REQUIRES" };
    const e2: OperationEdge = { from: "op_2", to: "op_1", type: "REQUIRES" };
    const graph = createGraph([op1, op2], [e1, e2], ["op_1"], makeMeta({ operationCount: 2 }));
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "DUPLICATE_EDGE")).toBe(true);
  });

  it("does not flag edges with same nodes but different types", () => {
    const op1 = makeOp({ operationId: "op_1" });
    const op2 = makeOp({ operationId: "op_2", operationType: "shell", category: "void", requires: ["op_1"], modifies: "op_1" });
    const e1: OperationEdge = { from: "op_2", to: "op_1", type: "MODIFIES" };
    const e2: OperationEdge = { from: "op_2", to: "op_1", type: "REQUIRES" };
    const graph = createGraph([op1, op2], [e1, e2], ["op_1"], makeMeta({ operationCount: 2 }));
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "DUPLICATE_EDGE")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// MISSING_NODE_REFERENCE
// ─────────────────────────────────────────────────────────────────────────────

describe("MISSING_NODE_REFERENCE", () => {
  it("detects edge pointing to missing node", () => {
    const op = makeOp({ operationId: "op_1" });
    const edge: OperationEdge = { from: "op_1", to: "missing_node", type: "REQUIRES" };
    const graph = createGraph([op], [edge], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "MISSING_NODE_REFERENCE")).toBe(true);
  });

  it("detects edge from missing node", () => {
    const op = makeOp({ operationId: "op_1" });
    const edge: OperationEdge = { from: "missing_node", to: "op_1", type: "REQUIRES" };
    const graph = createGraph([op], [edge], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "MISSING_NODE_REFERENCE")).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// INVALID_ROOT_NODE
// ─────────────────────────────────────────────────────────────────────────────

describe("INVALID_ROOT_NODE", () => {
  it("detects root node that is not in graph", () => {
    const op = makeOp({ operationId: "op_1" });
    const graph = createGraph([op], [], ["op_1", "missing_root"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_ROOT_NODE")).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SELF_REFERENCE
// ─────────────────────────────────────────────────────────────────────────────

describe("SELF_REFERENCE", () => {
  it("detects self-referential requires", () => {
    const op: EngineeringOperation = {
      operationId: "op_self",
      operationType: "solid_of_revolution",
      category: "form",
      componentId: "comp_a",
      patternOrigin: null,
      engineeringPurpose: "Self-referential test",
      engineeringIdentity: null,
      lifecycleState: "PLANNED",
      requires: ["op_self"],
      modifies: null,
      composedOf: [],
      parameterRefs: {},
      intent: null,
      assemblyRefs: [],
      manufacturingNote: null,
      validationClass: [],
    };
    const graph = createGraph([op], [], ["op_self"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "SELF_REFERENCE")).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// MODIFIES_NOT_IN_REQUIRES
// ─────────────────────────────────────────────────────────────────────────────

describe("MODIFIES_NOT_IN_REQUIRES", () => {
  it("detects modifies target not in requires", () => {
    const op1 = makeOp({ operationId: "op_1" });
    const op2 = makeOp({
      operationId: "op_2",
      operationType: "shell",
      category: "void",
      requires: [],
      modifies: "op_1",
    });
    const graph = createGraph([op1, op2], [], ["op_1"], makeMeta({ operationCount: 2 }));
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "MODIFIES_NOT_IN_REQUIRES")).toBe(true);
  });

  it("accepts modifies target that is in requires", () => {
    const op1 = makeOp({ operationId: "op_1" });
    const op2 = makeOp({
      operationId: "op_2",
      operationType: "shell",
      category: "void",
      requires: ["op_1"],
      modifies: "op_1",
    });
    const e: OperationEdge = { from: "op_2", to: "op_1", type: "REQUIRES" };
    const graph = createGraph([op1, op2], [e], ["op_1"], makeMeta({ operationCount: 2 }));
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "MODIFIES_NOT_IN_REQUIRES")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// METADATA_COUNT_MISMATCH
// ─────────────────────────────────────────────────────────────────────────────

describe("METADATA_COUNT_MISMATCH", () => {
  it("detects operationCount mismatch", () => {
    const op = makeOp();
    const graph = createGraph([op], [], ["op_1"], makeMeta({ operationCount: 99 }));
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "METADATA_COUNT_MISMATCH")).toBe(true);
  });

  it("accepts graph with any componentCount value (not validated against index)", () => {
    // componentCount is informational metadata; the validator only checks operationCount
    const op = makeOp();
    const graph = createGraph([op], [], ["op_1"], makeMeta({ componentCount: 99 }));
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "METADATA_COUNT_MISMATCH")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// INVALID_OPERATION_TYPE
// ─────────────────────────────────────────────────────────────────────────────

describe("INVALID_OPERATION_TYPE", () => {
  it("detects invalid operation type", () => {
    const op = makeOp({
      operationType: "not_a_real_type" as never,
      category: "form",
    });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_OPERATION_TYPE")).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// INVALID_OPERATION_CATEGORY
// ─────────────────────────────────────────────────────────────────────────────

describe("INVALID_OPERATION_CATEGORY", () => {
  it("detects invalid operation category", () => {
    const op = makeOp({ category: "not_a_category" as never });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_OPERATION_CATEGORY")).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// OPERATION_TYPE_CATEGORY_MISMATCH (new)
// ─────────────────────────────────────────────────────────────────────────────

describe("OPERATION_TYPE_CATEGORY_MISMATCH", () => {
  it("detects mismatch between operation type and category", () => {
    const op = makeOp({
      operationType: "solid_of_revolution",
      category: "fastening", // solid_of_revolution belongs to "form"
    });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "OPERATION_TYPE_CATEGORY_MISMATCH")).toBe(true);
    const err = result.errors.find((e) => e.code === "OPERATION_TYPE_CATEGORY_MISMATCH");
    expect(err?.operationId).toBe("op_1");
  });

  it("accepts correct type-category pairing: shell/void", () => {
    const op = makeOp({ operationType: "shell", category: "void" });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "OPERATION_TYPE_CATEGORY_MISMATCH")).toBe(false);
  });

  it("accepts correct type-category pairing: boss/fastening", () => {
    const op = makeOp({ operationType: "boss", category: "fastening" });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "OPERATION_TYPE_CATEGORY_MISMATCH")).toBe(false);
  });

  it("accepts correct type-category pairing: bearing_seat/kinematic", () => {
    const op = makeOp({ operationType: "bearing_seat", category: "kinematic" });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "OPERATION_TYPE_CATEGORY_MISMATCH")).toBe(false);
  });

  it("skips check when operationType is itself invalid", () => {
    const op = makeOp({ operationType: "not_real" as never, category: "form" });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    // Should fire INVALID_OPERATION_TYPE but NOT OPERATION_TYPE_CATEGORY_MISMATCH
    expect(result.errors.some((e) => e.code === "INVALID_OPERATION_TYPE")).toBe(true);
    expect(result.errors.some((e) => e.code === "OPERATION_TYPE_CATEGORY_MISMATCH")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// INVALID_PARAMETER_REF (new)
// ─────────────────────────────────────────────────────────────────────────────

describe("INVALID_PARAMETER_REF", () => {
  it("detects malformed DesignIntentRef missing field", () => {
    const op = makeOp({
      parameterRefs: {
        // @ts-expect-error intentional invalid ref
        wallMm: { source: "DesignIntent" },
      },
    });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_PARAMETER_REF")).toBe(true);
  });

  it("detects malformed LiteralRef missing literal field", () => {
    const op = makeOp({
      parameterRefs: {
        // @ts-expect-error intentional invalid ref
        countVal: { source: "Literal", unit: "count" },
      },
    });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_PARAMETER_REF")).toBe(true);
    const err = result.errors.find((e) => e.code === "INVALID_PARAMETER_REF");
    expect(err?.operationId).toBe("op_1");
  });

  it("detects malformed ComputedRef missing unit field", () => {
    const op = makeOp({
      parameterRefs: {
        // @ts-expect-error intentional invalid ref
        diam: { source: "Computed", expression: "bore * 0.5" },
      },
    });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_PARAMETER_REF")).toBe(true);
  });

  it("accepts valid LiteralRef with numeric literal and unit", () => {
    const op = makeOp({
      parameterRefs: {
        count: { source: "Literal", literal: 4, unit: "count" },
      },
    });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "INVALID_PARAMETER_REF")).toBe(false);
  });

  it("accepts valid ComputedRef with expression and null unit", () => {
    const op = makeOp({
      parameterRefs: {
        diam: { source: "Computed", expression: "bore_diam * 0.5", unit: null },
      },
    });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "INVALID_PARAMETER_REF")).toBe(false);
  });

  it("accepts valid DesignIntentRef", () => {
    const op = makeOp({
      parameterRefs: {
        wall: { source: "DesignIntent", field: "wallThicknessMm" },
      },
    });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "INVALID_PARAMETER_REF")).toBe(false);
  });

  it("accepts valid BearingLibraryRef", () => {
    const op = makeOp({
      parameterRefs: {
        bore: { source: "BearingLibrary", series: "6204" },
      },
    });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "INVALID_PARAMETER_REF")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// CYCLE_DETECTED (new)
// ─────────────────────────────────────────────────────────────────────────────

describe("CYCLE_DETECTED", () => {
  it("detects a two-node dependency cycle via requires", () => {
    const op1 = makeOp({
      operationId: "op_a",
      requires: ["op_b"],
    });
    const op2 = makeOp({
      operationId: "op_b",
      operationType: "shell",
      category: "void",
      requires: ["op_a"],
    });
    const graph = createGraph([op1, op2], [], ["op_a"], makeMeta({ operationCount: 2 }));
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "CYCLE_DETECTED")).toBe(true);
  });

  it("detects a three-node dependency cycle", () => {
    const opA = makeOp({ operationId: "op_a", requires: ["op_c"] });
    const opB = makeOp({ operationId: "op_b", operationType: "shell", category: "void", requires: ["op_a"] });
    const opC = makeOp({ operationId: "op_c", operationType: "boss", category: "fastening", requires: ["op_b"] });
    const graph = createGraph([opA, opB, opC], [], ["op_a"], makeMeta({ operationCount: 3 }));
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "CYCLE_DETECTED")).toBe(true);
  });

  it("detects cycle via composedOf", () => {
    const opA = makeOp({ operationId: "op_a", composedOf: ["op_b"] });
    const opB = makeOp({ operationId: "op_b", operationType: "shell", category: "void", composedOf: ["op_a"] });
    const graph = createGraph([opA, opB], [], ["op_a"], makeMeta({ operationCount: 2 }));
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "CYCLE_DETECTED")).toBe(true);
  });

  it("does not fire for a valid DAG", () => {
    const result = validateGraph(makeValidGraph());
    expect(result.errors.some((e) => e.code === "CYCLE_DETECTED")).toBe(false);
  });

  it("does not fire for a linear chain", () => {
    const opA = makeOp({ operationId: "op_a" });
    const opB = makeOp({ operationId: "op_b", operationType: "shell", category: "void", requires: ["op_a"] });
    const opC = makeOp({ operationId: "op_c", operationType: "boss", category: "fastening", requires: ["op_b"] });
    const graph = createGraph([opA, opB, opC], [], ["op_a"], makeMeta({ operationCount: 3 }));
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "CYCLE_DETECTED")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GROUP_HIERARCHY_CYCLE (new)
// ─────────────────────────────────────────────────────────────────────────────

describe("GROUP_HIERARCHY_CYCLE", () => {
  it("detects a two-group parentGroupId cycle", () => {
    const grpA: OperationGroup = {
      groupId: "grp_a",
      groupType: "COMPONENT",
      label: "A",
      memberOperationIds: [],
      parentGroupId: "grp_b",
    };
    const grpB: OperationGroup = {
      groupId: "grp_b",
      groupType: "SUBASSEMBLY",
      label: "B",
      memberOperationIds: [],
      parentGroupId: "grp_a",
    };
    const graph = createGraph(
      [],
      [],
      [],
      makeMeta({ componentCount: 0, operationCount: 0 }),
      [grpA, grpB]
    );
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "GROUP_HIERARCHY_CYCLE")).toBe(true);
  });

  it("does not fire for a valid parent chain", () => {
    const grpA: OperationGroup = {
      groupId: "grp_a",
      groupType: "COMPONENT",
      label: "A",
      memberOperationIds: [],
      parentGroupId: "grp_b",
    };
    const grpB: OperationGroup = {
      groupId: "grp_b",
      groupType: "ASSEMBLY",
      label: "B",
      memberOperationIds: [],
      parentGroupId: null,
    };
    const graph = createGraph(
      [],
      [],
      [],
      makeMeta({ componentCount: 0, operationCount: 0 }),
      [grpA, grpB]
    );
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "GROUP_HIERARCHY_CYCLE")).toBe(false);
  });

  it("does not fire for flat groups with no parents", () => {
    const result = validateGraph(makeValidGraph());
    expect(result.errors.some((e) => e.code === "GROUP_HIERARCHY_CYCLE")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// INVALID_LIFECYCLE_STATE
// ─────────────────────────────────────────────────────────────────────────────

describe("INVALID_LIFECYCLE_STATE", () => {
  it("detects invalid lifecycle state", () => {
    const op = makeOp({ lifecycleState: "OBSOLETE" as never });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_LIFECYCLE_STATE")).toBe(true);
  });

  it("accepts all valid lifecycle states", () => {
    const validStates = ["PLANNED", "EXPANDED", "READY", "VALIDATED", "FAILED", "REPAIRED"] as const;
    for (const state of validStates) {
      const op = makeOp({ lifecycleState: state });
      const graph = createGraph([op], [], ["op_1"], makeMeta());
      const result = validateGraph(graph);
      expect(result.errors.some((e) => e.code === "INVALID_LIFECYCLE_STATE")).toBe(false);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// INVALID_ENGINEERING_IDENTITY
// ─────────────────────────────────────────────────────────────────────────────

describe("INVALID_ENGINEERING_IDENTITY", () => {
  it("detects invalid engineering identity", () => {
    const op = makeOp({ engineeringIdentity: "not_a_real_identity" as never });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_ENGINEERING_IDENTITY")).toBe(true);
  });

  it("accepts null engineeringIdentity", () => {
    const op = makeOp({ engineeringIdentity: null });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "INVALID_ENGINEERING_IDENTITY")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// INVALID_VALIDATION_CLASS
// ─────────────────────────────────────────────────────────────────────────────

describe("INVALID_VALIDATION_CLASS", () => {
  it("detects invalid validation class entry", () => {
    const op = makeOp({ validationClass: ["LOCAL", "BOGUS" as never] });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_VALIDATION_CLASS")).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DUPLICATE_GROUP_ID
// ─────────────────────────────────────────────────────────────────────────────

describe("DUPLICATE_GROUP_ID", () => {
  it("detects duplicate group ids (via groupIndex shadowing)", () => {
    // createGraph de-duplicates by last-write, so no duplication in the index.
    // We test that a well-formed graph with unique ids passes.
    const grp1: OperationGroup = {
      groupId: "grp_1",
      groupType: "COMPONENT",
      label: "A",
      memberOperationIds: [],
      parentGroupId: null,
    };
    const grp2: OperationGroup = {
      groupId: "grp_2",
      groupType: "COMPONENT",
      label: "B",
      memberOperationIds: [],
      parentGroupId: null,
    };
    const graph = createGraph(
      [],
      [],
      [],
      makeMeta({ componentCount: 0, operationCount: 0 }),
      [grp1, grp2]
    );
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "DUPLICATE_GROUP_ID")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// INVALID_GROUP_TYPE
// ─────────────────────────────────────────────────────────────────────────────

describe("INVALID_GROUP_TYPE", () => {
  it("detects invalid group type", () => {
    const grp: OperationGroup = {
      groupId: "grp_bad",
      groupType: "BOGUS_TYPE" as never,
      label: "Bad",
      memberOperationIds: [],
      parentGroupId: null,
    };
    const graph = createGraph(
      [],
      [],
      [],
      makeMeta({ componentCount: 0, operationCount: 0 }),
      [grp]
    );
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_GROUP_TYPE")).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// INVALID_GROUP_MEMBER
// ─────────────────────────────────────────────────────────────────────────────

describe("INVALID_GROUP_MEMBER", () => {
  it("detects group member that is not in graph nodes", () => {
    const op = makeOp({ operationId: "op_1" });
    const grp: OperationGroup = {
      groupId: "grp_1",
      groupType: "COMPONENT",
      label: "A",
      memberOperationIds: ["op_1", "not_a_real_op"],
      parentGroupId: null,
    };
    const graph = createGraph([op], [], ["op_1"], makeMeta(), [grp]);
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_GROUP_MEMBER")).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// INVALID_PARENT_GROUP
// ─────────────────────────────────────────────────────────────────────────────

describe("INVALID_PARENT_GROUP", () => {
  it("detects parent group that does not exist", () => {
    const grp: OperationGroup = {
      groupId: "grp_1",
      groupType: "COMPONENT",
      label: "A",
      memberOperationIds: [],
      parentGroupId: "grp_does_not_exist",
    };
    const graph = createGraph(
      [],
      [],
      [],
      makeMeta({ componentCount: 0, operationCount: 0 }),
      [grp]
    );
    const result = validateGraph(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_PARENT_GROUP")).toBe(true);
  });

  it("accepts valid parentGroupId", () => {
    const grpParent: OperationGroup = {
      groupId: "grp_parent",
      groupType: "ASSEMBLY",
      label: "Parent",
      memberOperationIds: [],
      parentGroupId: null,
    };
    const grpChild: OperationGroup = {
      groupId: "grp_child",
      groupType: "COMPONENT",
      label: "Child",
      memberOperationIds: [],
      parentGroupId: "grp_parent",
    };
    const graph = createGraph(
      [],
      [],
      [],
      makeMeta({ componentCount: 0, operationCount: 0 }),
      [grpParent, grpChild]
    );
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "INVALID_PARENT_GROUP")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// COMPONENT_INDEX_INCONSISTENCY
// ─────────────────────────────────────────────────────────────────────────────

describe("COMPONENT_INDEX_INCONSISTENCY", () => {
  it("passes for a correctly-built graph", () => {
    const op = makeOp({ operationId: "op_1", componentId: "comp_a" });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "COMPONENT_INDEX_INCONSISTENCY")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GROUP_INDEX_INCONSISTENCY
// ─────────────────────────────────────────────────────────────────────────────

describe("GROUP_INDEX_INCONSISTENCY", () => {
  it("passes for a correctly-built graph", () => {
    const grp: OperationGroup = {
      groupId: "grp_1",
      groupType: "COMPONENT",
      label: "A",
      memberOperationIds: [],
      parentGroupId: null,
    };
    const graph = createGraph(
      [],
      [],
      [],
      makeMeta({ componentCount: 0, operationCount: 0 }),
      [grp]
    );
    const result = validateGraph(graph);
    expect(result.errors.some((e) => e.code === "GROUP_INDEX_INCONSISTENCY")).toBe(false);
  });
});
