/**
 * DSL-layer constraint expression validator.
 *
 * This is the DSL subsystem's public API for validating constraint expressions.
 * It wraps and extends the logic in `src/cfl/validators/constraint-syntax.ts`,
 * providing a CFL-independent interface that Phase 4+ can use.
 *
 * Constraint expressions are arithmetic boolean predicates, e.g.:
 *   "bore_diameter_mm <= outer_diameter_mm - 4"
 *   "depth_mm >= bore_diameter_mm * 1.5"
 *
 * Valid operators: +, -, *, /, %, comparison (>= <= > < == !=)
 * Valid functions: floor, ceil, round, abs, min, max, sqrt
 * Variables: must be declared parameter names
 */

import { evaluateExpression } from '../expressions';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ConstraintValidationError {
  readonly expression: string;
  readonly error: string;
  /** Field path, if provided by caller (e.g. `constraints[0].expression`). */
  readonly field?: string;
}

export interface ConstraintValidationResult {
  readonly ok: boolean;
  readonly errors: readonly ConstraintValidationError[];
}

// ─── Validator ────────────────────────────────────────────────────────────────

const COMPARISON_RE = /[<>]=?|[!=]=/;
const ALLOWED_FUNCTIONS = new Set(['floor', 'ceil', 'round', 'abs', 'min', 'max', 'sqrt']);

/**
 * Validate a single constraint expression string.
 *
 * @param expression   The constraint expression, e.g. `"bore_diameter_mm >= 10"`.
 * @param paramNames   Set of declared parameter names valid in this expression.
 * @param field        Optional field path for error context (e.g. `constraints[0].expression`).
 */
export function validateConstraintExpression(
  expression: string,
  paramNames: ReadonlySet<string>,
  field?: string,
): ConstraintValidationError[] {
  const errors: ConstraintValidationError[] = [];
  const expr = expression.trim();

  if (!expr) {
    errors.push({ expression, error: 'Expression is empty', field });
    return errors;
  }

  // Must contain at least one comparison operator
  if (!COMPARISON_RE.test(expr)) {
    errors.push({
      expression,
      error: `Constraint expression must contain a comparison operator (>= <= > < == !=): '${expr}'`,
      field,
    });
    return errors;
  }

  // Validate identifiers used in the expression:
  // Build a dummy params record so evaluateExpression can identify unknown variables.
  const dummyParams: Record<string, number> = {};
  for (const name of paramNames) dummyParams[name] = 1;

  const result = evaluateExpression(expr, dummyParams);
  if (!result.ok) {
    // The error from evaluateExpression names the unknown variable or syntax issue
    errors.push({ expression, error: result.error, field });
  }

  return errors;
}

/**
 * Validate an array of constraint expressions (e.g. all constraints on a component).
 *
 * @param expressions  Array of `{ expression, field? }` entries.
 * @param paramNames   Set of declared parameter names valid in all expressions.
 */
export function validateConstraintExpressions(
  expressions: ReadonlyArray<{ expression: string; field?: string }>,
  paramNames: ReadonlySet<string>,
): ConstraintValidationResult {
  const allErrors: ConstraintValidationError[] = [];

  for (const { expression, field } of expressions) {
    const errs = validateConstraintExpression(expression, paramNames, field);
    allErrors.push(...errs);
  }

  return { ok: allErrors.length === 0, errors: allErrors };
}

/**
 * Evaluate a constraint expression against real parameter values.
 * Returns `true` if the constraint is satisfied, `false` if violated.
 * Throws if the expression is invalid or references undefined params.
 *
 * @param expression  The constraint expression.
 * @param params      Real parameter values `{ paramName: number }`.
 */
export function evaluateConstraint(
  expression: string,
  params: Readonly<Record<string, number>>,
): boolean {
  const result = evaluateExpression(expression, params);
  if (!result.ok) throw new Error(`Constraint evaluation failed: ${result.error}`);
  if (typeof result.value !== 'boolean') {
    throw new Error(`Constraint expression did not evaluate to boolean: '${expression}' → ${result.value}`);
  }
  return result.value;
}

/**
 * Evaluate multiple constraints against real parameter values.
 * Returns a list of violated constraint expressions.
 */
export function findViolatedConstraints(
  expressions: readonly string[],
  params: Readonly<Record<string, number>>,
): string[] {
  const violated: string[] = [];
  for (const expr of expressions) {
    try {
      if (!evaluateConstraint(expr, params)) violated.push(expr);
    } catch {
      // Invalid expression treated as violated (fail-safe)
      violated.push(expr);
    }
  }
  return violated;
}
