import { describe, it, expect } from "vitest";
import { resolveRef, resolveOperationParams, isPlannerError } from "./resolver";
import type { ResolutionContext, PlannerError, ResolvedValue } from "./types";
import type { ParameterRef, EngineeringOperation } from "../eog/types";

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

describe("isPlannerError", () => {
  it("returns true for PlannerError", () => {
    const e: PlannerError = { code: "UNRESOLVABLE_PARAMETER_REF", message: "x" };
    expect(isPlannerError(e)).toBe(true);
  });

  it("returns false for ResolvedValue", () => {
    const rv: ResolvedValue = { value: 1, unit: "mm", source: "Literal", sourceKey: "1" };
    expect(isPlannerError(rv)).toBe(false);
  });
});

describe("resolveRef — LiteralRef", () => {
  it("resolves a numeric literal with unit", () => {
    const ref: ParameterRef = { source: "Literal", literal: 6.35, unit: "mm" };
    const result = resolveRef(ref, emptyCtx, {});
    expect(isPlannerError(result)).toBe(false);
    if (!isPlannerError(result)) {
      expect(result.value).toBe(6.35);
      expect(result.unit).toBe("mm");
      expect(result.source).toBe("Literal");
    }
  });

  it("resolves a literal with null unit", () => {
    const ref: ParameterRef = { source: "Literal", literal: 4, unit: null };
    const result = resolveRef(ref, emptyCtx, {});
    expect(isPlannerError(result)).toBe(false);
    if (!isPlannerError(result)) {
      expect(result.unit).toBeNull();
    }
  });

  it("resolves a string literal", () => {
    const ref: ParameterRef = { source: "Literal", literal: "M6", unit: null };
    const result = resolveRef(ref, emptyCtx, {});
    expect(isPlannerError(result)).toBe(false);
    if (!isPlannerError(result)) {
      expect(result.value).toBe("M6");
    }
  });
});

describe("resolveRef — DesignIntentRef", () => {
  it("resolves a present field", () => {
    const ctx: ResolutionContext = { ...emptyCtx, designIntentValues: { bore: 25 } };
    const ref: ParameterRef = { source: "DesignIntent", field: "bore" };
    const result = resolveRef(ref, ctx, {});
    expect(isPlannerError(result)).toBe(false);
    if (!isPlannerError(result)) {
      expect(result.value).toBe(25);
      expect(result.source).toBe("DesignIntent");
      expect(result.sourceKey).toBe("bore");
    }
  });

  it("returns error for missing field", () => {
    const ref: ParameterRef = { source: "DesignIntent", field: "missing" };
    const result = resolveRef(ref, emptyCtx, {});
    expect(isPlannerError(result)).toBe(true);
    if (isPlannerError(result)) {
      expect(result.code).toBe("UNRESOLVABLE_PARAMETER_REF");
    }
  });
});

describe("resolveRef — ComputedRef", () => {
  it("evaluates a simple arithmetic expression", () => {
    const scope: Record<string, ResolvedValue> = {
      bore: { value: 25, unit: "mm", source: "Literal", sourceKey: "25" },
    };
    const ref: ParameterRef = { source: "Computed", expression: "bore * 0.5", unit: "mm" };
    const result = resolveRef(ref, emptyCtx, scope);
    expect(isPlannerError(result)).toBe(false);
    if (!isPlannerError(result)) {
      expect(result.value).toBe(12.5);
      expect(result.unit).toBe("mm");
    }
  });

  it("evaluates with addition and subtraction", () => {
    const scope: Record<string, ResolvedValue> = {
      a: { value: 10, unit: "mm", source: "Literal", sourceKey: "10" },
      b: { value: 3, unit: "mm", source: "Literal", sourceKey: "3" },
    };
    const ref: ParameterRef = { source: "Computed", expression: "a + b - 2", unit: "mm" };
    const result = resolveRef(ref, emptyCtx, scope);
    expect(isPlannerError(result)).toBe(false);
    if (!isPlannerError(result)) {
      expect(result.value).toBe(11);
    }
  });

  it("evaluates parenthesized expression", () => {
    const scope: Record<string, ResolvedValue> = {
      x: { value: 4, unit: "mm", source: "Literal", sourceKey: "4" },
    };
    const ref: ParameterRef = { source: "Computed", expression: "(x + 2) * 3", unit: "mm" };
    const result = resolveRef(ref, emptyCtx, scope);
    expect(isPlannerError(result)).toBe(false);
    if (!isPlannerError(result)) {
      expect(result.value).toBe(18);
    }
  });

  it("evaluates unary negation", () => {
    const ref: ParameterRef = { source: "Computed", expression: "-5", unit: "mm" };
    const result = resolveRef(ref, emptyCtx, {});
    expect(isPlannerError(result)).toBe(false);
    if (!isPlannerError(result)) {
      expect(result.value).toBe(-5);
    }
  });

  it("returns error for division by zero", () => {
    const ref: ParameterRef = { source: "Computed", expression: "10 / 0", unit: "mm" };
    const result = resolveRef(ref, emptyCtx, {});
    expect(isPlannerError(result)).toBe(true);
    if (isPlannerError(result)) {
      expect(result.code).toBe("EXPRESSION_EVALUATION_ERROR");
    }
  });

  it("returns error for unknown variable", () => {
    const ref: ParameterRef = { source: "Computed", expression: "unknown * 2", unit: "mm" };
    const result = resolveRef(ref, emptyCtx, {});
    expect(isPlannerError(result)).toBe(true);
  });

  it("returns error for invalid expression syntax", () => {
    const ref: ParameterRef = { source: "Computed", expression: "2 ++ 2", unit: "mm" };
    const result = resolveRef(ref, emptyCtx, {});
    expect(isPlannerError(result)).toBe(true);
  });
});

describe("resolveRef — FastenerLibraryRef", () => {
  const ctx: ResolutionContext = {
    ...emptyCtx,
    fastenerLibrary: {
      M6: { ISO: 6, pitch: 1.0 },
    },
  };

  it("resolves a known fastener key", () => {
    const ref: ParameterRef = { source: "FastenerLibrary", key: "M6" };
    const result = resolveRef(ref, ctx, {});
    expect(isPlannerError(result)).toBe(false);
    if (!isPlannerError(result)) {
      expect(result.source).toBe("FastenerLibrary");
      expect(result.sourceKey).toBe("M6");
    }
  });

  it("returns error for unknown key", () => {
    const ref: ParameterRef = { source: "FastenerLibrary", key: "M999" };
    const result = resolveRef(ref, ctx, {});
    expect(isPlannerError(result)).toBe(true);
    if (isPlannerError(result)) {
      expect(result.code).toBe("UNRESOLVABLE_PARAMETER_REF");
    }
  });
});

describe("resolveRef — BearingLibraryRef", () => {
  const ctx: ResolutionContext = {
    ...emptyCtx,
    bearingLibrary: {
      "6205": { boreDiameter: 25, outerDiameter: 52 },
    },
  };

  it("resolves a known bearing series", () => {
    const ref: ParameterRef = { source: "BearingLibrary", series: "6205" };
    const result = resolveRef(ref, ctx, {});
    expect(isPlannerError(result)).toBe(false);
    if (!isPlannerError(result)) {
      expect(result.value).toBe(25);
      expect(result.unit).toBe("mm");
    }
  });

  it("returns error for unknown series", () => {
    const ref: ParameterRef = { source: "BearingLibrary", series: "9999" };
    const result = resolveRef(ref, ctx, {});
    expect(isPlannerError(result)).toBe(true);
  });
});

describe("resolveOperationParams", () => {
  function makeOp(parameterRefs: Record<string, ParameterRef>): EngineeringOperation {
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
      parameterRefs,
      intent: null,
      assemblyRefs: [],
      manufacturingNote: null,
      validationClass: [],
    };
  }

  it("resolves literal and design intent refs", () => {
    const op = makeOp({
      radius: { source: "Literal", literal: 25, unit: "mm" },
      length: { source: "DesignIntent", field: "shaft_length" },
    });
    const ctx: ResolutionContext = {
      ...emptyCtx,
      designIntentValues: { shaft_length: 100 },
    };
    const { resolved, errors } = resolveOperationParams(op, ctx);
    expect(errors).toHaveLength(0);
    expect(resolved["radius"]?.value).toBe(25);
    expect(resolved["length"]?.value).toBe(100);
  });

  it("resolves computed ref that depends on another param in same op", () => {
    const op = makeOp({
      bore: { source: "Literal", literal: 20, unit: "mm" },
      wall: { source: "Computed", expression: "bore * 0.25", unit: "mm" },
    });
    const { resolved, errors } = resolveOperationParams(op, emptyCtx);
    expect(errors).toHaveLength(0);
    expect(resolved["wall"]?.value).toBe(5);
  });

  it("resolves chained computed refs over multiple passes", () => {
    const op = makeOp({
      a: { source: "Literal", literal: 10, unit: "mm" },
      b: { source: "Computed", expression: "a + 5", unit: "mm" },
      c: { source: "Computed", expression: "b * 2", unit: "mm" },
    });
    const { resolved, errors } = resolveOperationParams(op, emptyCtx);
    expect(errors).toHaveLength(0);
    expect(resolved["b"]?.value).toBe(15);
    expect(resolved["c"]?.value).toBe(30);
  });

  it("returns errors when computed ref depends on missing variable", () => {
    const op = makeOp({
      derived: { source: "Computed", expression: "missing_var * 2", unit: "mm" },
    });
    const { errors } = resolveOperationParams(op, emptyCtx);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]!.code).toBe("EXPRESSION_EVALUATION_ERROR");
  });

  it("returns errors when design intent field is missing", () => {
    const op = makeOp({
      x: { source: "DesignIntent", field: "nonexistent" },
    });
    const { errors } = resolveOperationParams(op, emptyCtx);
    expect(errors.length).toBe(1);
    expect(errors[0]!.code).toBe("UNRESOLVABLE_PARAMETER_REF");
    expect(errors[0]!.operationId).toBe("op_1");
    expect(errors[0]!.paramKey).toBe("x");
  });

  it("returns empty resolved for op with no params", () => {
    const op = makeOp({});
    const { resolved, errors } = resolveOperationParams(op, emptyCtx);
    expect(errors).toHaveLength(0);
    expect(Object.keys(resolved)).toHaveLength(0);
  });
});
