/**
 * CFL DSL template engine.
 *
 * Renders a DSL template string that uses `{{expression}}` placeholders
 * by evaluating each placeholder expression against a set of parameter values.
 *
 * Example:
 *   template:  "cylinder({{depth_mm}}, {{bore_diameter_mm / 2}})"
 *   params:    { bore_diameter_mm: 47, depth_mm: 23 }
 *   result:    "cylinder(23, 23.5)"
 *
 * Expression syntax:
 *   - Arithmetic: +, -, *, /, %, ** (exponentiation)
 *   - Math functions: floor, ceil, round, abs, sqrt, min, max, pow, log, sin, cos, tan
 *   - Variable references: any key in `params`
 *   - Parentheses for grouping
 *
 * Non-numeric param values (strings, booleans) are passed through unchanged;
 * they cannot be used in arithmetic sub-expressions but CAN be the entire
 * placeholder body (e.g. `{{fit_type}}` where fit_type = "H7").
 */

import { evaluateExpression, type ParamValues } from './expressions';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface RenderError {
  /** The original `{{expression}}` that failed. */
  readonly placeholder: string;
  readonly error: string;
}

export interface RenderResult {
  readonly ok: boolean;
  /** The rendered DSL string with all placeholders substituted. */
  readonly output: string;
  /** List of placeholder substitution failures (empty when ok is true). */
  readonly errors: readonly RenderError[];
}

// ─── Placeholder extraction ───────────────────────────────────────────────────

const PLACEHOLDER_RE = /\{\{([^}]+)\}\}/g;

/**
 * Return the body text of every `{{...}}` placeholder found in `template`.
 * The bodies are returned in source order, including duplicates.
 */
export function extractPlaceholders(template: string): string[] {
  const bodies: string[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(PLACEHOLDER_RE.source, 'g');
  while ((m = re.exec(template)) !== null) bodies.push(m[1]!.trim());
  return bodies;
}

// ─── Renderer ─────────────────────────────────────────────────────────────────

/**
 * Render a DSL template string by substituting `{{expression}}` placeholders.
 *
 * @param template  DSL template content with `{{...}}` placeholders.
 * @param params    Parameter values to substitute. Keys must match param names
 *                  used inside `{{...}}` expressions.
 * @returns         `RenderResult` — always returns `output` (partial on error).
 */
export function renderTemplate(template: string, params: ParamValues): RenderResult {
  const errors: RenderError[] = [];
  const re = new RegExp(PLACEHOLDER_RE.source, 'g');

  const output = template.replace(re, (_match, body: string) => {
    const expr = body.trim();

    // Fast path: is this placeholder exactly a string-valued param?
    const rawVal = params[expr];
    if (rawVal !== undefined && typeof rawVal !== 'number') {
      return String(rawVal);
    }

    const result = evaluateExpression(expr, params);
    if (!result.ok) {
      errors.push({ placeholder: `{{${expr}}}`, error: result.error });
      return `{{${expr}}}`; // leave unsubstituted so caller sees what failed
    }

    const v = result.value;
    if (typeof v === 'number') {
      // Format: strip trailing zeros but keep enough precision
      // e.g. 23.5 → "23.5", 23.0 → "23", 0.001234567 → "0.001235"
      const formatted = Number.isInteger(v) ? String(v) : parseFloat(v.toPrecision(7)).toString();
      return formatted;
    }
    return String(v);
  });

  return { ok: errors.length === 0, output, errors };
}

// ─── Validation helper ────────────────────────────────────────────────────────

export interface PlaceholderValidationError {
  readonly placeholder: string;
  readonly error: string;
}

/**
 * Validate all `{{expression}}` placeholders in a template WITHOUT rendering.
 * Used by the CFL template-loader to check templates at load time.
 *
 * @param template     The DSL template content.
 * @param paramNames   The set of declared parameter names.
 * @returns            Array of validation errors (empty if all placeholders are valid).
 */
export function validatePlaceholders(
  template: string,
  paramNames: ReadonlySet<string>,
): PlaceholderValidationError[] {
  const errors: PlaceholderValidationError[] = [];
  // Build a dummy params record with 1.0 for every declared param so
  // the expression evaluator can check for unknown variable references.
  const dummyParams: Record<string, number> = {};
  for (const name of paramNames) dummyParams[name] = 1;

  const bodies = extractPlaceholders(template);
  for (const body of bodies) {
    const result = evaluateExpression(body, dummyParams);
    if (!result.ok) {
      errors.push({ placeholder: `{{${body}}}`, error: result.error });
    }
  }
  return errors;
}
