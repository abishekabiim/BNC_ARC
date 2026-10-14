import { describe, it, expect } from "vitest";
import {
  GP_SCHEMA_VERSION,
  GP_PLANNER_VERSION,
  VALIDATION_HINT_TYPES,
  PLANNER_ERROR_CODES,
} from "./types";
import type {
  ResolvedValue,
  BuildStep,
  ExecutionStage,
  ComponentBuildPlan,
  AssemblyBuildStep,
  BuildPlan,
  ResolutionContext,
  PlannerError,
  PlannerOutcome,
} from "./types";

describe("GP_SCHEMA_VERSION / GP_PLANNER_VERSION", () => {
  it("are non-empty strings", () => {
    expect(typeof GP_SCHEMA_VERSION).toBe("string");
    expect(GP_SCHEMA_VERSION.length).toBeGreaterThan(0);
    expect(typeof GP_PLANNER_VERSION).toBe("string");
    expect(GP_PLANNER_VERSION.length).toBeGreaterThan(0);
  });
});

describe("VALIDATION_HINT_TYPES", () => {
  it("contains expected hint types", () => {
    expect(VALIDATION_HINT_TYPES).toContain("DIMENSION_TOLERANCE");
    expect(VALIDATION_HINT_TYPES).toContain("FIT_CLASS");
    expect(VALIDATION_HINT_TYPES).toContain("STANDARD_COMPLIANCE");
    expect(VALIDATION_HINT_TYPES).toContain("MANUFACTURING_CHECK");
  });
});

describe("PLANNER_ERROR_CODES", () => {
  it("contains all expected error codes", () => {
    expect(PLANNER_ERROR_CODES).toContain("EOG_VALIDATION_FAILED");
    expect(PLANNER_ERROR_CODES).toContain("UNRESOLVABLE_PARAMETER_REF");
    expect(PLANNER_ERROR_CODES).toContain("EXPRESSION_EVALUATION_ERROR");
    expect(PLANNER_ERROR_CODES).toContain("PARAMETER_TYPE_MISMATCH");
    expect(PLANNER_ERROR_CODES).toContain("EMPTY_COMPONENT");
    expect(PLANNER_ERROR_CODES).toContain("COMPONENT_ASSEMBLY_ORDER_CYCLE");
    expect(PLANNER_ERROR_CODES).toContain("INVALID_RESOLUTION_CONTEXT");
  });
});

describe("ResolvedValue structural conformance", () => {
  it("can represent a numeric mm value", () => {
    const rv: ResolvedValue = {
      value: 25.4,
      unit: "mm",
      source: "Literal",
      sourceKey: "25.4",
    };
    expect(rv.value).toBe(25.4);
    expect(rv.unit).toBe("mm");
  });

  it("can represent a dimensionless string value", () => {
    const rv: ResolvedValue = {
      value: "M6",
      unit: null,
      source: "FastenerLibrary",
      sourceKey: "M6",
    };
    expect(rv.value).toBe("M6");
    expect(rv.unit).toBeNull();
  });
});

describe("PlannerError structural conformance", () => {
  it("must have a code and message", () => {
    const e: PlannerError = {
      code: "UNRESOLVABLE_PARAMETER_REF",
      message: "field not found",
    };
    expect(e.code).toBe("UNRESOLVABLE_PARAMETER_REF");
    expect(e.operationId).toBeUndefined();
  });

  it("can carry operationId and paramKey", () => {
    const e: PlannerError = {
      code: "EXPRESSION_EVALUATION_ERROR",
      message: "cannot evaluate",
      operationId: "op_1",
      paramKey: "width",
      detail: "bore * 0.5",
    };
    expect(e.operationId).toBe("op_1");
    expect(e.paramKey).toBe("width");
    expect(e.detail).toBe("bore * 0.5");
  });
});

describe("PlannerOutcome discriminated union", () => {
  it("success arm has plan", () => {
    const rv: ResolvedValue = { value: 1, unit: "mm", source: "Literal", sourceKey: "1" };
    const step: BuildStep = {
      stepId: "c1::op1",
      operationId: "op1",
      operationType: "solid_of_revolution",
      category: "form",
      componentId: "c1",
      resolvedParameters: { r: rv },
      dependencies: [],
      engineeringIdentity: null,
      intent: null,
      lifecycleState: "READY",
      attachmentHint: null,
      validationHints: [],
      patternOrigin: null,
    };
    const stage: ExecutionStage = { stageIndex: 0, parallelizable: false, steps: [step] };
    const comp: ComponentBuildPlan = { componentId: "c1", stages: [stage], operationCount: 1 };
    const plan: BuildPlan = {
      planId: "bp_abc",
      schemaVersion: GP_SCHEMA_VERSION,
      eogSchemaVersion: "2.0.0",
      pipelineVersion: GP_PLANNER_VERSION,
      generatedAt: "2026-07-01T00:00:00Z",
      productCategory: "gearbox",
      components: [comp],
      assemblySequence: [],
      componentBuildOrder: [["c1"]],
      metadata: {
        plannerVersion: GP_PLANNER_VERSION,
        resolutionContextVersion: "1.0.0",
        operationCount: 1,
        componentCount: 1,
        stageCount: 1,
        assemblyStepCount: 0,
        resolutionWarnings: [],
      },
    };
    const outcome: PlannerOutcome = { success: true, plan };
    if (outcome.success) {
      expect(outcome.plan.planId).toBe("bp_abc");
    }
  });

  it("failure arm has errors", () => {
    const outcome: PlannerOutcome = {
      success: false,
      errors: [{ code: "EOG_VALIDATION_FAILED", message: "cycle" }],
    };
    if (!outcome.success) {
      expect(outcome.errors.length).toBe(1);
    }
  });
});

describe("ResolutionContext structural conformance", () => {
  it("has required library fields", () => {
    const ctx: ResolutionContext = {
      designIntentValues: { bore: 25 },
      fastenerLibrary: {},
      bearingLibrary: {},
      materialLibrary: {},
      toleranceLibrary: {},
      manufacturingLibrary: {},
      geometricVocabularyLibrary: {},
      contextVersion: "1.0.0",
    };
    expect(ctx.contextVersion).toBe("1.0.0");
    expect(ctx.designIntentValues["bore"]).toBe(25);
  });
});
