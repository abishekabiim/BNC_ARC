import { describe, it, expect } from "vitest";
import { createBuildPlan, deepFreeze } from "./planner";
import type { ResolutionContext } from "./types";
import type { OperationGraph, EngineeringOperation, EOGMetadata } from "../eog/types";

// ─── Fixture helpers ──────────────────────────────────────────────────────────

const emptyCtx: ResolutionContext = {
  designIntentValues: {},
  fastenerLibrary: {},
  bearingLibrary: {},
  materialLibrary: {},
  toleranceLibrary: {},
  manufacturingLibrary: {},
  geometricVocabularyLibrary: {},
  contextVersion: "1.0.0",
};

function makeMeta(overrides: Partial<EOGMetadata> = {}): EOGMetadata {
  return {
    schemaVersion: "2.0.0",
    pipelineVersion: "0.3.0",
    generatedAt: "2026-07-01T00:00:00Z",
    productCategory: "gearbox",
    componentCount: 1,
    featureCount: 1,
    operationCount: 1,
    ...overrides,
  };
}

function makeOp(overrides: Partial<EngineeringOperation> = {}): EngineeringOperation {
  return {
    operationId: "op_1",
    operationType: "solid_of_revolution",
    category: "form",
    componentId: "comp_a",
    patternOrigin: null,
    engineeringPurpose: "test",
    engineeringIdentity: null,
    lifecycleState: "READY",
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

function makeGraph(nodes: Record<string, EngineeringOperation>, metaOverrides: Partial<EOGMetadata> = {}): OperationGraph {
  const componentIndex: Record<string, string[]> = {};
  for (const [id, op] of Object.entries(nodes)) {
    if (!componentIndex[op.componentId]) componentIndex[op.componentId] = [];
    componentIndex[op.componentId]!.push(id);
  }
  return {
    nodes,
    edges: [],
    roots: Object.keys(nodes).filter(id => nodes[id]!.requires.length === 0 && nodes[id]!.composedOf.length === 0),
    componentIndex,
    groups: [],
    groupIndex: {},
    metadata: makeMeta({
      componentCount: Object.keys(componentIndex).length,
      operationCount: Object.keys(nodes).length,
      ...metaOverrides,
    }),
  };
}

// ─── deepFreeze ───────────────────────────────────────────────────────────────

describe("deepFreeze", () => {
  it("freezes a plain object", () => {
    const obj = { a: 1, b: { c: 2 } };
    deepFreeze(obj);
    expect(Object.isFrozen(obj)).toBe(true);
    expect(Object.isFrozen(obj.b)).toBe(true);
  });

  it("freezes arrays", () => {
    const arr = [1, 2, { x: 3 }];
    deepFreeze(arr);
    expect(Object.isFrozen(arr)).toBe(true);
    expect(Object.isFrozen(arr[2])).toBe(true);
  });

  it("is idempotent on already-frozen objects", () => {
    const obj = Object.freeze({ a: 1 });
    expect(() => deepFreeze(obj)).not.toThrow();
  });

  it("returns the same reference", () => {
    const obj = { a: 1 };
    const result = deepFreeze(obj);
    expect(result).toBe(obj);
  });

  it("does not throw on null or primitives", () => {
    expect(() => deepFreeze(null)).not.toThrow();
    expect(() => deepFreeze(42 as unknown as object)).not.toThrow();
  });
});

// ─── createBuildPlan — basic success path ────────────────────────────────────

describe("createBuildPlan — single-component, single-op", () => {
  it("returns success with a frozen BuildPlan", () => {
    const op = makeOp();
    const graph = makeGraph({ op_1: op });
    const outcome = createBuildPlan(graph, emptyCtx);
    expect(outcome.success).toBe(true);
    if (outcome.success) {
      expect(Object.isFrozen(outcome.plan)).toBe(true);
      expect(outcome.plan.productCategory).toBe("gearbox");
      expect(outcome.plan.components).toHaveLength(1);
      expect(outcome.plan.components[0]!.componentId).toBe("comp_a");
      expect(outcome.plan.components[0]!.operationCount).toBe(1);
    }
  });

  it("planId is deterministic (same input → same output)", () => {
    const op = makeOp();
    const graph = makeGraph({ op_1: op });
    const a = createBuildPlan(graph, emptyCtx);
    const b = createBuildPlan(graph, emptyCtx);
    if (a.success && b.success) {
      expect(a.plan.planId).toBe(b.plan.planId);
    }
  });

  it("builds a step with the correct stepId format", () => {
    const op = makeOp();
    const graph = makeGraph({ op_1: op });
    const outcome = createBuildPlan(graph, emptyCtx);
    if (outcome.success) {
      const step = outcome.plan.components[0]!.stages[0]!.steps[0]!;
      expect(step.stepId).toBe("comp_a::op_1");
    }
  });

  it("copies operation metadata into the step", () => {
    const op = makeOp({ operationType: "bearing_seat", category: "kinematic", lifecycleState: "VALIDATED" });
    const graph = makeGraph({ op_1: op });
    const outcome = createBuildPlan(graph, emptyCtx);
    if (outcome.success) {
      const step = outcome.plan.components[0]!.stages[0]!.steps[0]!;
      expect(step.operationType).toBe("bearing_seat");
      expect(step.category).toBe("kinematic");
      expect(step.lifecycleState).toBe("VALIDATED");
    }
  });

  it("eogSchemaVersion matches graph.metadata.schemaVersion", () => {
    const op = makeOp();
    const graph = makeGraph({ op_1: op });
    const outcome = createBuildPlan(graph, emptyCtx);
    if (outcome.success) {
      expect(outcome.plan.eogSchemaVersion).toBe(graph.metadata.schemaVersion);
    }
  });
});

// ─── createBuildPlan — dependency ordering ───────────────────────────────────

describe("createBuildPlan — two-op dependency chain", () => {
  it("produces two stages for A → B", () => {
    const opA = makeOp({ operationId: "op_A", operationType: "solid_of_revolution" });
    const opB = makeOp({ operationId: "op_B", operationType: "bearing_seat", requires: ["op_A"] });
    const graph = makeGraph({ op_A: opA, op_B: opB }, { operationCount: 2 });
    const outcome = createBuildPlan(graph, emptyCtx);
    if (outcome.success) {
      const stages = outcome.plan.components[0]!.stages;
      expect(stages).toHaveLength(2);
      expect(stages[0]!.steps[0]!.operationId).toBe("op_A");
      expect(stages[1]!.steps[0]!.operationId).toBe("op_B");
    }
  });

  it("step B lists A's stepId in dependencies", () => {
    const opA = makeOp({ operationId: "op_A" });
    const opB = makeOp({ operationId: "op_B", requires: ["op_A"] });
    const graph = makeGraph({ op_A: opA, op_B: opB }, { operationCount: 2 });
    const outcome = createBuildPlan(graph, emptyCtx);
    if (outcome.success) {
      const stepB = outcome.plan.components[0]!.stages[1]!.steps[0]!;
      expect(stepB.dependencies).toContain("comp_a::op_A");
    }
  });

  it("marks stage parallelizable when multiple ops at same depth", () => {
    const opA = makeOp({ operationId: "op_A" });
    const opB = makeOp({ operationId: "op_B" }); // independent
    const graph = makeGraph({ op_A: opA, op_B: opB }, { operationCount: 2 });
    const outcome = createBuildPlan(graph, emptyCtx);
    if (outcome.success) {
      const stage = outcome.plan.components[0]!.stages[0]!;
      expect(stage.parallelizable).toBe(true);
      expect(stage.steps).toHaveLength(2);
    }
  });
});

// ─── createBuildPlan — resolved parameters ───────────────────────────────────

describe("createBuildPlan — parameter resolution", () => {
  it("resolves literal params into the BuildStep", () => {
    const op = makeOp({
      parameterRefs: {
        radius: { source: "Literal", literal: 25, unit: "mm" },
      },
    });
    const graph = makeGraph({ op_1: op });
    const outcome = createBuildPlan(graph, emptyCtx);
    if (outcome.success) {
      const step = outcome.plan.components[0]!.stages[0]!.steps[0]!;
      expect(step.resolvedParameters["radius"]?.value).toBe(25);
      expect(step.resolvedParameters["radius"]?.unit).toBe("mm");
    }
  });

  it("resolves design intent params from context", () => {
    const op = makeOp({
      parameterRefs: {
        bore: { source: "DesignIntent", field: "motor_bore" },
      },
    });
    const graph = makeGraph({ op_1: op });
    const ctx: ResolutionContext = { ...emptyCtx, designIntentValues: { motor_bore: 47 } };
    const outcome = createBuildPlan(graph, ctx);
    if (outcome.success) {
      const step = outcome.plan.components[0]!.stages[0]!.steps[0]!;
      expect(step.resolvedParameters["bore"]?.value).toBe(47);
    }
  });

  it("fails when a design intent field is missing", () => {
    const op = makeOp({
      parameterRefs: {
        bore: { source: "DesignIntent", field: "nonexistent" },
      },
    });
    const graph = makeGraph({ op_1: op });
    const outcome = createBuildPlan(graph, emptyCtx);
    expect(outcome.success).toBe(false);
    if (!outcome.success) {
      expect(outcome.errors[0]!.code).toBe("UNRESOLVABLE_PARAMETER_REF");
    }
  });
});

// ─── createBuildPlan — assembly refs ─────────────────────────────────────────

describe("createBuildPlan — assembly sequence", () => {
  it("builds assembly steps from assemblyRefs on operations", () => {
    const opA = makeOp({
      operationId: "op_A",
      componentId: "comp_a",
      assemblyRefs: [{
        hintId: "h1",
        type: "CONCENTRIC",
        primaryComponent: "comp_a",
        secondaryComponent: "comp_b",
      }],
    });
    const opB = makeOp({ operationId: "op_B", componentId: "comp_b" });
    const nodes = { op_A: opA, op_B: opB };
    const componentIndex: Record<string, string[]> = { comp_a: ["op_A"], comp_b: ["op_B"] };
    const graph: OperationGraph = {
      nodes,
      edges: [],
      roots: ["op_A", "op_B"],
      componentIndex,
      groups: [],
      groupIndex: {},
      metadata: makeMeta({ componentCount: 2, operationCount: 2 }),
    };
    const outcome = createBuildPlan(graph, emptyCtx);
    if (outcome.success) {
      expect(outcome.plan.assemblySequence).toHaveLength(1);
      expect(outcome.plan.assemblySequence[0]!.hintId).toBe("h1");
      expect(outcome.plan.assemblySequence[0]!.constraintType).toBe("CONCENTRIC");
    }
  });

  it("deduplicates assembly steps with same hintId", () => {
    // Two ops on same component both referencing same hintId
    const opA = makeOp({
      operationId: "op_A",
      assemblyRefs: [{
        hintId: "asm_1",
        type: "BOLTED_TO",
        primaryComponent: "comp_a",
        secondaryComponent: "comp_b",
      }],
    });
    const opB = makeOp({
      operationId: "op_B",
      assemblyRefs: [{
        hintId: "asm_1",
        type: "BOLTED_TO",
        primaryComponent: "comp_a",
        secondaryComponent: "comp_b",
      }],
    });
    const graph = makeGraph({ op_A: opA, op_B: opB }, { operationCount: 2 });
    const outcome = createBuildPlan(graph, emptyCtx);
    if (outcome.success) {
      expect(outcome.plan.assemblySequence).toHaveLength(1);
    }
  });
});

// ─── createBuildPlan — EOG validation failure ─────────────────────────────────

describe("createBuildPlan — EOG validation failure", () => {
  it("returns failure when graph has a cycle", () => {
    const opA = makeOp({ operationId: "op_A", requires: ["op_B"] });
    const opB = makeOp({ operationId: "op_B", requires: ["op_A"] });
    const graph = makeGraph({ op_A: opA, op_B: opB }, { operationCount: 2 });
    const outcome = createBuildPlan(graph, emptyCtx);
    expect(outcome.success).toBe(false);
    if (!outcome.success) {
      expect(outcome.errors.some(e => e.code === "EOG_VALIDATION_FAILED")).toBe(true);
    }
  });
});

// ─── createBuildPlan — metadata ───────────────────────────────────────────────

describe("createBuildPlan — metadata fields", () => {
  it("includes operationCount, componentCount, stageCount in metadata", () => {
    const op = makeOp();
    const graph = makeGraph({ op_1: op });
    const outcome = createBuildPlan(graph, emptyCtx);
    if (outcome.success) {
      const { metadata } = outcome.plan;
      expect(metadata.operationCount).toBe(1);
      expect(metadata.componentCount).toBe(1);
      expect(metadata.stageCount).toBeGreaterThanOrEqual(1);
      expect(metadata.resolutionContextVersion).toBe(emptyCtx.contextVersion);
    }
  });
});
