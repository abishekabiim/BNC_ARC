import { describe, it, expect } from 'vitest';
import { tokenize, validateExpression, validateConstraintSyntax } from '../../validators/constraint-syntax';
import type { SeedComponent } from '../../types';

const FP = '/test/comp.json';
const PARAMS = new Set(['wall_thickness_mm', 'bore_diameter_mm', 'fin_height_mm', 'fin_thickness_mm', 'fin_count',
                        'base_width_mm', 'fin_pitch_mm', 'depth_mm']);

describe('tokenize', () => {
  it('tokenizes a simple comparison', () => {
    const t = tokenize('wall >= 5');
    expect(t).not.toHaveProperty('error');
    const tokens = t as ReturnType<typeof tokenize> extends { error: string } ? never : typeof t;
    expect(Array.isArray(tokens)).toBe(true);
  });

  it('returns an error for unknown character', () => {
    const result = tokenize('x $ y');
    expect(result).toHaveProperty('error');
  });

  it('tokenizes two-char comparison operators', () => {
    const t = tokenize('a >= b') as {kind:string;value:string}[];
    expect(t.some(x => x.kind === 'cmp' && x.value === '>=')).toBe(true);
  });

  it('tokenizes single-char comparison operators', () => {
    const t = tokenize('a > b') as {kind:string;value:string}[];
    expect(t.some(x => x.kind === 'cmp' && x.value === '>')).toBe(true);
  });

  it('tokenizes numbers', () => {
    const t = tokenize('25 * 0.15') as {kind:string;value:string}[];
    expect(t.some(x => x.kind === 'number' && x.value === '25')).toBe(true);
  });

  it('tokenizes identifiers', () => {
    const t = tokenize('floor(x)') as {kind:string;value:string}[];
    expect(t.some(x => x.kind === 'ident' && x.value === 'floor')).toBe(true);
  });

  it('tokenizes parentheses and comma', () => {
    const t = tokenize('min(a, b)') as {kind:string;value:string}[];
    expect(t.some(x => x.kind === 'lparen')).toBe(true);
    expect(t.some(x => x.kind === 'rparen')).toBe(true);
    expect(t.some(x => x.kind === 'comma')).toBe(true);
  });

  it('handles != and == operators', () => {
    const t1 = tokenize('a != b') as {kind:string;value:string}[];
    expect(t1.some(x => x.value === '!=')).toBe(true);
    const t2 = tokenize('a == b') as {kind:string;value:string}[];
    expect(t2.some(x => x.value === '==')).toBe(true);
  });
});

describe('validateExpression — valid expressions', () => {
  it('accepts "wall_thickness_mm >= bore_diameter_mm * 0.15"', () => {
    const e = validateExpression('wall_thickness_mm >= bore_diameter_mm * 0.15', PARAMS, FP, 'f', 'slug');
    expect(e.filter(x => x.severity === 'error')).toHaveLength(0);
  });

  it('accepts expression with floor() function', () => {
    const e = validateExpression('fin_count <= floor((base_width_mm - fin_pitch_mm) / fin_pitch_mm) + 1', PARAMS, FP, 'f', 'slug');
    expect(e.filter(x => x.severity === 'error')).toHaveLength(0);
  });

  it('accepts all allowed math functions', () => {
    for (const fn of ['floor', 'ceil', 'round', 'abs', 'min', 'max', 'sqrt']) {
      const expr = `${fn}(wall_thickness_mm) >= 1`;
      const e = validateExpression(expr, PARAMS, FP, 'f', 'slug');
      expect(e.filter(x => x.severity === 'error'), `should accept ${fn}()`).toHaveLength(0);
    }
  });
});

describe('validateExpression — errors', () => {
  it('errors on empty expression', () => {
    const e = validateExpression('', PARAMS, FP, 'f', 'slug');
    expect(e.some(x => x.message.includes('empty'))).toBe(true);
  });

  it('errors on unbalanced opening paren', () => {
    const e = validateExpression('wall_thickness_mm >= (bore_diameter_mm * 0.15', PARAMS, FP, 'f', 'slug');
    expect(e.some(x => x.message.includes('Unbalanced parentheses') && x.message.includes('unclosed'))).toBe(true);
  });

  it('errors on unbalanced closing paren', () => {
    const e = validateExpression('wall_thickness_mm >= bore_diameter_mm * 0.15)', PARAMS, FP, 'f', 'slug');
    expect(e.some(x => x.message.includes('Unbalanced parentheses') && x.message.includes("unexpected ')'"))).toBe(true);
  });

  it('errors on unknown variable', () => {
    const e = validateExpression('ghost_param >= 5', PARAMS, FP, 'f', 'slug');
    expect(e.some(x => x.message.includes("Unknown variable 'ghost_param'"))).toBe(true);
  });

  it('errors on unknown function', () => {
    const e = validateExpression('eval(wall_thickness_mm) >= 5', PARAMS, FP, 'f', 'slug');
    expect(e.some(x => x.message.includes("Unknown function 'eval'"))).toBe(true);
  });

  it('errors when no comparison operator is present', () => {
    const e = validateExpression('wall_thickness_mm + 5', PARAMS, FP, 'f', 'slug');
    expect(e.some(x => x.message.includes('no comparison operator'))).toBe(true);
  });
});

describe('validateConstraintSyntax — full component', () => {
  function comp(constraints: SeedComponent['constraints']): SeedComponent {
    return {
      name: 'c', slug: 'c', category: 'mechanical', subcategory: 's',
      description: 'd', assembly_role: 'r', geometry_class: 'prismatic',
      version: '1.0.0', is_active: true, reviewed_by: 'r',
      industries: [], params: [
        { param_name: 'width', param_type: 'number', unit: 'mm', default_value: 10,
          min_value: 1, max_value: 100, description: 'd', is_required: true,
          affects_mfg: false, affects_strength: false, display_order: 0 },
      ],
      constraints,
      dependencies: { parent_type: null, parent_min_area_mm2: null, parent_min_diameter_mm: null,
                      parent_material_family: null, requires_feature: null, conflicts_with: [],
                      count_default: 1, count_max: 4, placement_rule: 'any' },
      processes: [], materials: [], feature_nodes: [],
      template: { version: '1.0.0', slug: 'c@1.0.0', content_file: 'c@1.0.0.dsl', param_refs: [] },
      examples: [], engineering_notes: [],
    } as SeedComponent;
  }

  it('returns no errors for a valid constraint', () => {
    const c = comp([{
      params_involved: ['width'], constraint_type: 'min',
      expression: 'width >= 5', severity: 'critical',
      failure_condition: 'too narrow', repair_suggestion: 'widen it', standard_ref: null,
    }]);
    expect(validateConstraintSyntax(c, FP).filter(x => x.severity === 'error')).toHaveLength(0);
  });

  it('warns on duplicate expression', () => {
    const expr = { params_involved: ['width'], constraint_type: 'min' as const,
                   expression: 'width >= 5', severity: 'critical' as const,
                   failure_condition: 'f', repair_suggestion: 'r', standard_ref: null };
    const c = comp([expr, expr]);
    const e = validateConstraintSyntax(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('Duplicate constraint expression'))).toBe(true);
  });

  it('errors on constraint with unknown variable', () => {
    const c = comp([{
      params_involved: ['unknown_var'], constraint_type: 'min',
      expression: 'unknown_var >= 5', severity: 'critical',
      failure_condition: 'f', repair_suggestion: 'r', standard_ref: null,
    }]);
    const e = validateConstraintSyntax(c, FP);
    expect(e.some(x => x.message.includes("Unknown variable 'unknown_var'"))).toBe(true);
  });
});
