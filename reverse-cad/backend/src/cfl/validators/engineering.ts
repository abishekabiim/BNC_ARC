import type { ValidationError } from '../errors';
import type { SeedComponent } from '../types';

// ─── Engineering rule validator ───────────────────────────────────────────────
// Validates physical engineering consistency WITHOUT evaluating expressions.
// Checks naming conventions and ensures physical dimensions obey physics.
//
// Rules enforced:
//   • Physical dimension params (by naming convention) must have default_value > 0
//   • Physical dimension params must have min_value > 0 if declared
//   • Count params must have min_value >= 1 if declared
//   • Ratio params (unit: ratio) must have 0 <= default_value <= 1
//   • feature_nodes param_bindings values must be non-empty template strings
//   • engineering_notes must contain at least 1 entry when any feature_node is critical

const DIMENSION_PATTERNS: RegExp[] = [
  /(?:^|_)mm$/i,
  /(?:^|_)diameter(?:_|$)/i,
  /(?:^|_)radius(?:_|$)/i,
  /(?:^|_)bore(?:_|$)/i,
  /(?:^|_)wall(?:_|$)/i,
  /(?:^|_)pitch(?:_|$)/i,
  /(?:^|_)length(?:_|$)/i,
  /(?:^|_)height(?:_|$)/i,
  /(?:^|_)width(?:_|$)/i,
  /(?:^|_)depth(?:_|$)/i,
  /(?:^|_)thickness(?:_|$)/i,
  /(?:^|_)spacing(?:_|$)/i,
];

function isPhysicalDimension(name: string): boolean {
  const n = name.toLowerCase();
  return DIMENSION_PATTERNS.some(re => re.test(n));
}

function push(
  e: ValidationError[], fp: string, slug: string, field: string,
  severity: 'error' | 'warning', msg: string,
): void {
  e.push({ filePath: fp, componentSlug: slug, module: 'engineering', severity, field, message: msg });
}

// ─── Main engineering validator ────────────────────────────────────────────────

export function validateEngineering(c: SeedComponent, filePath: string): ValidationError[] {
  const e: ValidationError[] = [];
  const s = c.slug;

  // ── param physical-dimension rules ────────────────────────────────────────────

  for (let i = 0; i < c.params.length; i++) {
    const p = c.params[i];
    const pfx = `params[${i}]`;

    if (isPhysicalDimension(p.param_name)) {
      // default_value must be > 0
      if (typeof p.default_value === 'number' && p.default_value <= 0)
        push(e, filePath, s, `${pfx}.default_value`, 'error',
          `Physical dimension param '${p.param_name}' must have default_value > 0; got ${p.default_value}`);

      // min_value must be > 0 if declared
      if (p.min_value !== undefined && p.min_value !== null && p.min_value <= 0)
        push(e, filePath, s, `${pfx}.min_value`, 'error',
          `Physical dimension param '${p.param_name}' must have min_value > 0; got ${p.min_value}`);
    }

    // count params: min_value should be >= 1
    if (p.param_type === 'count') {
      if (p.min_value !== undefined && p.min_value !== null && p.min_value < 1)
        push(e, filePath, s, `${pfx}.min_value`, 'warning',
          `Count param '${p.param_name}' should have min_value >= 1; got ${p.min_value}`);
      if (typeof p.default_value === 'number' && p.default_value < 1)
        push(e, filePath, s, `${pfx}.default_value`, 'warning',
          `Count param '${p.param_name}' should have default_value >= 1; got ${p.default_value}`);
    }

    // ratio params: default and bounds in [0, 1]
    if (p.unit === 'ratio') {
      if (typeof p.default_value === 'number' && (p.default_value < 0 || p.default_value > 1))
        push(e, filePath, s, `${pfx}.default_value`, 'warning',
          `Ratio param '${p.param_name}' default_value (${p.default_value}) should be in [0, 1]`);
      if (p.min_value !== undefined && p.min_value !== null && p.min_value < 0)
        push(e, filePath, s, `${pfx}.min_value`, 'warning',
          `Ratio param '${p.param_name}' min_value (${p.min_value}) should be >= 0`);
      if (p.max_value !== undefined && p.max_value !== null && p.max_value > 1)
        push(e, filePath, s, `${pfx}.max_value`, 'warning',
          `Ratio param '${p.param_name}' max_value (${p.max_value}) should be <= 1`);
    }
  }

  // ── feature_nodes param_bindings ─────────────────────────────────────────────

  for (let i = 0; i < c.feature_nodes.length; i++) {
    const n = c.feature_nodes[i];
    const pfx = `feature_nodes[${i}].param_bindings`;
    for (const [key, expr] of Object.entries(n.param_bindings)) {
      if (typeof expr === 'string' && !expr.trim())
        push(e, filePath, s, `${pfx}.${key}`, 'error',
          `param_bindings['${key}'] in node '${n.node_id}' must not be an empty expression`);
    }
  }

  // ── engineering_notes requirement for critical features ────────────────────────

  const hasCritical = c.feature_nodes.some(n => n.is_critical);
  if (hasCritical && c.engineering_notes.length === 0)
    push(e, filePath, s, 'engineering_notes', 'warning',
      'Component has critical feature nodes but no engineering_notes — document the critical design decisions');

  return e;
}
