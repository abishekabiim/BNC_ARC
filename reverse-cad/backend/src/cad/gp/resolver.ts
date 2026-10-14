import type { ParameterRef, EngineeringOperation, ComputedRef } from "../eog/types";
import type { ResolutionContext, ResolvedValue, PlannerError, ResolutionWarning } from "./types";

// ─── Expression Evaluator ─────────────────────────────────────────────────────
// Recursive descent parser for arithmetic expressions.
// Supports: numeric literals, variable references, +, -, *, /, parentheses.

type Token =
  | { readonly t: "NUM"; readonly v: number }
  | { readonly t: "ID"; readonly n: string }
  | { readonly t: "+" | "-" | "*" | "/" | "(" | ")" | "EOF" };

function tokenize(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") { i++; continue; }
    if (ch === "+") { tokens.push({ t: "+" }); i++; continue; }
    if (ch === "-") { tokens.push({ t: "-" }); i++; continue; }
    if (ch === "*") { tokens.push({ t: "*" }); i++; continue; }
    if (ch === "/") { tokens.push({ t: "/" }); i++; continue; }
    if (ch === "(") { tokens.push({ t: "(" }); i++; continue; }
    if (ch === ")") { tokens.push({ t: ")" }); i++; continue; }
    if ((ch >= "0" && ch <= "9") || ch === ".") {
      let num = "";
      while (i < expr.length && ((expr[i] >= "0" && expr[i] <= "9") || expr[i] === ".")) {
        num += expr[i++];
      }
      const v = parseFloat(num);
      if (isNaN(v)) return null;
      tokens.push({ t: "NUM", v });
      continue;
    }
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
      let name = "";
      while (
        i < expr.length &&
        ((expr[i] >= "a" && expr[i] <= "z") ||
          (expr[i] >= "A" && expr[i] <= "Z") ||
          (expr[i] >= "0" && expr[i] <= "9") ||
          expr[i] === "_")
      ) {
        name += expr[i++];
      }
      tokens.push({ t: "ID", n: name });
      continue;
    }
    return null; // unknown character
  }
  tokens.push({ t: "EOF" });
  return tokens;
}

class ExprParser {
  private pos = 0;
  constructor(
    private readonly tokens: Token[],
    private readonly scope: Readonly<Record<string, ResolvedValue>>
  ) {}

  private peek(): Token { return this.tokens[this.pos] ?? { t: "EOF" }; }
  private consume(): Token { return this.tokens[this.pos++] ?? { t: "EOF" }; }

  parse(): number | null {
    const v = this.expr();
    if (v === null) return null;
    if (this.peek().t !== "EOF") return null;
    return v;
  }

  private expr(): number | null {
    let left = this.term();
    if (left === null) return null;
    for (;;) {
      const t = this.peek().t;
      if (t !== "+" && t !== "-") break;
      this.consume();
      const right = this.term();
      if (right === null) return null;
      left = t === "+" ? left + right : left - right;
    }
    return left;
  }

  private term(): number | null {
    let left = this.unary();
    if (left === null) return null;
    for (;;) {
      const t = this.peek().t;
      if (t !== "*" && t !== "/") break;
      this.consume();
      const right = this.unary();
      if (right === null) return null;
      if (t === "/" && right === 0) return null; // division by zero
      left = t === "*" ? left * right : left / right;
    }
    return left;
  }

  private unary(): number | null {
    if (this.peek().t === "-") {
      this.consume();
      const v = this.primary();
      return v === null ? null : -v;
    }
    return this.primary();
  }

  private primary(): number | null {
    const tok = this.peek();
    if (tok.t === "NUM") { this.consume(); return tok.v; }
    if (tok.t === "ID") {
      this.consume();
      const rv = this.scope[tok.n];
      if (rv === undefined) return null;
      if (typeof rv.value !== "number") return null;
      return rv.value;
    }
    if (tok.t === "(") {
      this.consume();
      const v = this.expr();
      if (v === null) return null;
      if (this.peek().t !== ")") return null;
      this.consume();
      return v;
    }
    return null;
  }
}

function evaluateExpression(
  expr: string,
  scope: Readonly<Record<string, ResolvedValue>>
): number | null {
  const tokens = tokenize(expr);
  if (!tokens) return null;
  return new ExprParser(tokens, scope).parse();
}

// ─── Helper: discriminate PlannerError from ResolvedValue ────────────────────

export function isPlannerError(x: ResolvedValue | PlannerError): x is PlannerError {
  return "code" in x;
}

// ─── resolveRef ───────────────────────────────────────────────────────────────
// Resolves a single ParameterRef to a concrete ResolvedValue.
// scope: already-resolved parameters of the current operation (for Computed refs).
// Does NOT set operationId on returned errors — caller adds that.

export function resolveRef(
  ref: ParameterRef,
  context: ResolutionContext,
  scope: Readonly<Record<string, ResolvedValue>>
): ResolvedValue | PlannerError {
  switch (ref.source) {
    case "Literal":
      return {
        value: ref.literal,
        unit: ref.unit,
        source: "Literal",
        sourceKey: String(ref.literal),
      };

    case "Computed": {
      const value = evaluateExpression(ref.expression, scope);
      if (value === null) {
        return {
          code: "EXPRESSION_EVALUATION_ERROR",
          message: `Cannot evaluate expression "${ref.expression}"`,
          detail: ref.expression,
        };
      }
      return {
        value,
        unit: ref.unit,
        source: "Computed",
        sourceKey: ref.expression,
      };
    }

    case "DesignIntent": {
      const val = context.designIntentValues[ref.field];
      if (val === undefined) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `DesignIntent field "${ref.field}" not found in resolution context`,
          detail: ref.field,
        };
      }
      return { value: val, unit: null, source: "DesignIntent", sourceKey: ref.field };
    }

    case "ComponentSpec": {
      const val = context.designIntentValues[ref.field];
      if (val === undefined) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `ComponentSpec field "${ref.field}" not found in resolution context`,
          detail: ref.field,
        };
      }
      return { value: val, unit: null, source: "ComponentSpec", sourceKey: ref.field };
    }

    case "FastenerLibrary": {
      const entry = context.fastenerLibrary[ref.key];
      if (!entry) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `FastenerLibrary key "${ref.key}" not found`,
          detail: ref.key,
        };
      }
      const val = ref.standard
        ? (entry[ref.standard] ?? firstValue(entry))
        : firstValue(entry);
      if (val === undefined) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `FastenerLibrary key "${ref.key}" has no values`,
          detail: ref.key,
        };
      }
      return { value: val, unit: "mm", source: "FastenerLibrary", sourceKey: ref.key };
    }

    case "BearingLibrary": {
      const entry = context.bearingLibrary[ref.series];
      if (!entry) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `BearingLibrary series "${ref.series}" not found`,
          detail: ref.series,
        };
      }
      const val = (entry["boreDiameter"] as number | string | undefined) ?? firstValue(entry);
      if (val === undefined) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `BearingLibrary series "${ref.series}" has no values`,
          detail: ref.series,
        };
      }
      return { value: val, unit: "mm", source: "BearingLibrary", sourceKey: ref.series };
    }

    case "MaterialLibrary": {
      const entry = context.materialLibrary[ref.key];
      if (!entry) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `MaterialLibrary key "${ref.key}" not found`,
          detail: ref.key,
        };
      }
      const val = firstValue(entry);
      if (val === undefined) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `MaterialLibrary key "${ref.key}" has no values`,
          detail: ref.key,
        };
      }
      return { value: val, unit: null, source: "MaterialLibrary", sourceKey: ref.key };
    }

    case "ToleranceLibrary": {
      const entry = context.toleranceLibrary[ref.key];
      if (!entry) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `ToleranceLibrary key "${ref.key}" not found`,
          detail: ref.key,
        };
      }
      const val = ref.standard
        ? (entry[ref.standard] ?? firstValue(entry))
        : firstValue(entry);
      if (val === undefined) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `ToleranceLibrary key "${ref.key}" has no values`,
          detail: ref.key,
        };
      }
      return { value: val, unit: null, source: "ToleranceLibrary", sourceKey: ref.key };
    }

    case "ManufacturingLibrary": {
      const entry = context.manufacturingLibrary[ref.key];
      if (!entry) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `ManufacturingLibrary key "${ref.key}" not found`,
          detail: ref.key,
        };
      }
      const val = firstValue(entry);
      if (val === undefined) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `ManufacturingLibrary key "${ref.key}" has no values`,
          detail: ref.key,
        };
      }
      return { value: val, unit: null, source: "ManufacturingLibrary", sourceKey: ref.key };
    }

    case "GeometricVocabularyLibrary": {
      const entry = context.geometricVocabularyLibrary[ref.key];
      if (!entry) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `GeometricVocabularyLibrary key "${ref.key}" not found`,
          detail: ref.key,
        };
      }
      const val = firstValue(entry);
      if (val === undefined) {
        return {
          code: "UNRESOLVABLE_PARAMETER_REF",
          message: `GeometricVocabularyLibrary key "${ref.key}" has no values`,
          detail: ref.key,
        };
      }
      return {
        value: val,
        unit: null,
        source: "GeometricVocabularyLibrary",
        sourceKey: ref.key,
      };
    }
  }
}

function firstValue(entry: Readonly<Record<string, number | string>>): number | string | undefined {
  return Object.values(entry)[0];
}

// ─── resolveOperationParams ───────────────────────────────────────────────────
// Resolves all ParameterRefs for a single operation.
// Computed refs are resolved in multiple passes so they can reference other
// params of the same operation (intra-operation scope).
//
// Returns `warnings` for cases where resolution succeeded via fallback rather
// than an exact match (e.g. library standard not found, first value used).

export function resolveOperationParams(
  op: EngineeringOperation,
  context: ResolutionContext
): { resolved: Record<string, ResolvedValue>; errors: PlannerError[]; warnings: ResolutionWarning[] } {
  const resolved: Record<string, ResolvedValue> = {};
  const errors: PlannerError[] = [];
  const warnings: ResolutionWarning[] = [];

  // Pass 1: resolve all non-Computed refs immediately
  const pendingComputed: Array<[string, ComputedRef]> = [];
  for (const [key, ref] of Object.entries(op.parameterRefs)) {
    if (ref.source === "Computed") {
      pendingComputed.push([key, ref as ComputedRef]);
      continue;
    }
    const result = resolveRef(ref, context, resolved);
    if (isPlannerError(result)) {
      errors.push({ ...result, operationId: op.operationId, paramKey: key });
    } else {
      resolved[key] = result;
      // Emit warning when a library standard was requested but not found — fallback to first value used
      if (ref.source === "FastenerLibrary" && ref.standard !== undefined) {
        const entry = context.fastenerLibrary[ref.key];
        if (entry !== undefined && entry[ref.standard] === undefined) {
          warnings.push({
            operationId: op.operationId,
            paramKey: key,
            message: `FastenerLibrary "${ref.key}": standard "${ref.standard}" not found, used first available value`,
          });
        }
      } else if (ref.source === "ToleranceLibrary" && ref.standard !== undefined) {
        const entry = context.toleranceLibrary[ref.key];
        if (entry !== undefined && entry[ref.standard] === undefined) {
          warnings.push({
            operationId: op.operationId,
            paramKey: key,
            message: `ToleranceLibrary "${ref.key}": standard "${ref.standard}" not found, used first available value`,
          });
        }
      }
    }
  }

  if (errors.length > 0) return { resolved, errors, warnings };

  // Passes 2..N: resolve Computed refs, retrying when variables become available
  let remaining = [...pendingComputed];
  const maxPasses = pendingComputed.length + 1;

  for (let pass = 0; pass < maxPasses && remaining.length > 0; pass++) {
    const stillPending: Array<[string, ComputedRef]> = [];
    let progress = false;

    for (const [key, ref] of remaining) {
      const result = resolveRef(ref, context, resolved);
      if (isPlannerError(result)) {
        stillPending.push([key, ref]);
      } else {
        resolved[key] = result;
        progress = true;
      }
    }

    if (!progress) {
      // No progress — all remaining Computed refs are permanently stuck
      for (const [key, ref] of stillPending) {
        errors.push({
          code: "EXPRESSION_EVALUATION_ERROR",
          message: `Expression "${ref.expression}" could not be evaluated for operation "${op.operationId}" param "${key}"`,
          operationId: op.operationId,
          paramKey: key,
          detail: ref.expression,
        });
      }
      break;
    }

    remaining = stillPending;
  }

  return { resolved, errors, warnings };
}
