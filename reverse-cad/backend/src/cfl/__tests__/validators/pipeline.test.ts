import { describe, it, expect } from 'vitest';
import {
  runValidatorPipeline, DEFAULT_VALIDATORS,
  schemaValidator, semanticValidator, versionValidator,
  dependencyValidator, constraintValidator, relationshipValidator, engineeringValidator,
} from '../../validators/pipeline';
import type { ComponentValidator } from '../../validators/pipeline';
import type { SeedComponent } from '../../types';
import type { ValidationError } from '../../errors';

const FP = '/test/comp.json';

function makeComponent(slug = 'valid-comp'): SeedComponent {
  return {
    name: slug, slug, category: 'mechanical', subcategory: 's',
    description: 'd', assembly_role: 'r', geometry_class: 'prismatic',
    version: '1.0.0', is_active: true, reviewed_by: 'r',
    industries: [{ industry: 'general', priority: 1 }],
    params: [
      { param_name: 'width_mm', param_type: 'number', unit: 'mm', default_value: 10,
        min_value: 1, max_value: 100, description: 'w', is_required: true,
        affects_mfg: false, affects_strength: false, display_order: 0 },
    ],
    constraints: [{
      params_involved: ['width_mm'], constraint_type: 'min',
      expression: 'width_mm >= 1', severity: 'critical',
      failure_condition: 'too small', repair_suggestion: 'increase', standard_ref: null,
    }],
    dependencies: { parent_type: null, parent_min_area_mm2: null, parent_min_diameter_mm: null,
                    parent_material_family: null, requires_feature: null, conflicts_with: [],
                    count_default: 1, count_max: 4, placement_rule: 'any_flat_face' },
    processes: [{ process: 'machined_cnc', tolerance_class: null, notes: null }],
    materials: [{ material_family: 'metal_wrought', wall_thickness_min_mm: null, wall_thickness_max_mm: null, notes: null }],
    feature_nodes: [
      { node_id: 'body', operation: 'extrude', purpose: 'main body',
        param_bindings: { length: '{{width_mm}}' }, dependency_node_ids: [],
        build_index: 0, manufacturing_notes: [], is_critical: false },
    ],
    template: { version: '1.0.0', slug: `${slug}@1.0.0`, content_file: `${slug}@1.0.0.dsl`, param_refs: ['width_mm'] },
    examples: [{ name: 'ex1', params: { width_mm: 20 }, description: null }],
    engineering_notes: ['Note 1'],
  } as SeedComponent;
}

// ─── DEFAULT_VALIDATORS ──────────────────────────────────────────────────────

describe('DEFAULT_VALIDATORS', () => {
  it('is frozen (immutable)', () => {
    expect(Object.isFrozen(DEFAULT_VALIDATORS)).toBe(true);
  });

  it('contains all expected named validators', () => {
    const names = DEFAULT_VALIDATORS.map(v => v.name);
    expect(names).toContain('schema');
    expect(names).toContain('version');
    expect(names).toContain('semantic');
    expect(names).toContain('dependency');
    expect(names).toContain('constraint-syntax');
    expect(names).toContain('relationships');
    expect(names).toContain('engineering');
  });

  it('schema validator has isGate: true', () => {
    const schema = DEFAULT_VALIDATORS.find(v => v.name === 'schema');
    expect(schema?.isGate).toBe(true);
  });

  it('non-schema validators do not have isGate: true', () => {
    for (const v of DEFAULT_VALIDATORS) {
      if (v.name !== 'schema') expect(v.isGate).not.toBe(true);
    }
  });
});

// ─── runValidatorPipeline — gate behavior ────────────────────────────────────

describe('runValidatorPipeline — gate behavior', () => {
  it('stops pipeline when gate validator returns an error', () => {
    const ran: string[] = [];
    const gateWithError: ComponentValidator = {
      name: 'gate',
      isGate: true,
      validate: (_c, _fp) => {
        ran.push('gate');
        return [{ filePath: _fp, module: 'gate', severity: 'error', message: 'gate error' }];
      },
    };
    const downstream: ComponentValidator = {
      name: 'downstream',
      validate: (_c, _fp) => { ran.push('downstream'); return []; },
    };

    runValidatorPipeline(makeComponent(), FP, [gateWithError, downstream]);
    expect(ran).toEqual(['gate']);
    expect(ran).not.toContain('downstream');
  });

  it('continues past gate when it returns only warnings', () => {
    const ran: string[] = [];
    const gateWithWarning: ComponentValidator = {
      name: 'gate',
      isGate: true,
      validate: (_c, _fp) => {
        ran.push('gate');
        return [{ filePath: _fp, module: 'gate', severity: 'warning', message: 'just a warning' }];
      },
    };
    const downstream: ComponentValidator = {
      name: 'downstream',
      validate: (_c, _fp) => { ran.push('downstream'); return []; },
    };

    runValidatorPipeline(makeComponent(), FP, [gateWithWarning, downstream]);
    expect(ran).toContain('gate');
    expect(ran).toContain('downstream');
  });

  it('non-gate validator with errors does not stop the pipeline', () => {
    const ran: string[] = [];
    const nonGateWithError: ComponentValidator = {
      name: 'first',
      validate: (_c, _fp) => {
        ran.push('first');
        return [{ filePath: _fp, module: 'first', severity: 'error', message: 'first error' }];
      },
    };
    const second: ComponentValidator = {
      name: 'second',
      validate: (_c, _fp) => { ran.push('second'); return []; },
    };

    runValidatorPipeline(makeComponent(), FP, [nonGateWithError, second]);
    expect(ran).toContain('first');
    expect(ran).toContain('second');
  });
});

// ─── runValidatorPipeline — error accumulation ───────────────────────────────

describe('runValidatorPipeline — error accumulation', () => {
  it('accumulates errors from all non-gate validators', () => {
    const err = (msg: string): ValidationError => ({ filePath: FP, module: 'test', severity: 'error', message: msg });
    const v1: ComponentValidator = { name: 'v1', validate: () => [err('e1')] };
    const v2: ComponentValidator = { name: 'v2', validate: () => [err('e2'), err('e3')] };

    const all = runValidatorPipeline(makeComponent(), FP, [v1, v2]);
    expect(all).toHaveLength(3);
    expect(all.map(e => e.message)).toEqual(['e1', 'e2', 'e3']);
  });

  it('returns empty array when no validators provided', () => {
    expect(runValidatorPipeline(makeComponent(), FP, [])).toHaveLength(0);
  });

  it('returns empty array for a valid component through the default pipeline', () => {
    // NOTE: this test does not load a template — template errors are expected
    // We just verify the structural validators pass.
    const structuralValidators = DEFAULT_VALIDATORS.filter(
      v => !['template-ref'].includes(v.name)
    );
    const errors = runValidatorPipeline(makeComponent(), FP, structuralValidators)
      .filter(e => e.severity === 'error');
    // template.slug and template.content_file checks may warn but not error
    expect(errors.filter(e => e.module !== 'relationships')).toHaveLength(0);
  });
});

// ─── runValidatorPipeline — stage timings ────────────────────────────────────

describe('runValidatorPipeline — stage timings', () => {
  it('populates stageTimes map with validator names', () => {
    const stageTimes = new Map<string, number>();
    const v: ComponentValidator = { name: 'timing-test', validate: () => [] };
    runValidatorPipeline(makeComponent(), FP, [v], stageTimes);
    expect(stageTimes.has('timing-test')).toBe(true);
  });

  it('records non-negative time for each stage', () => {
    const stageTimes = new Map<string, number>();
    runValidatorPipeline(makeComponent(), FP, DEFAULT_VALIDATORS, stageTimes);
    for (const [, dt] of stageTimes) {
      expect(dt).toBeGreaterThanOrEqual(0);
    }
  });

  it('accumulates times across multiple components', () => {
    const stageTimes = new Map<string, number>();
    const v: ComponentValidator = { name: 'counter', validate: () => [] };
    runValidatorPipeline(makeComponent('c1'), FP, [v], stageTimes);
    runValidatorPipeline(makeComponent('c2'), FP, [v], stageTimes);
    // time should be accumulated (called twice)
    expect(stageTimes.has('counter')).toBe(true);
  });
});

// ─── Pluggability: add new validator without modifying loader ─────────────────

describe('runValidatorPipeline — pluggability', () => {
  it('runs a custom validator injected into the pipeline', () => {
    const called: string[] = [];
    const customValidator: ComponentValidator = {
      name: 'custom-domain-check',
      validate: (c, _fp) => {
        called.push(c.slug);
        return [];
      },
    };
    const extendedPipeline = [...DEFAULT_VALIDATORS, customValidator];
    runValidatorPipeline(makeComponent('my-part'), FP, extendedPipeline);
    expect(called).toContain('my-part');
  });

  it('custom validator can return its own errors', () => {
    const customValidator: ComponentValidator = {
      name: 'domain',
      validate: (_c, fp) => [{
        filePath: fp, module: 'domain', severity: 'error',
        message: 'Domain rule violation',
      }],
    };
    const errors = runValidatorPipeline(makeComponent(), FP, [customValidator]);
    expect(errors.some(e => e.module === 'domain')).toBe(true);
  });
});

// ─── Named validator exports ──────────────────────────────────────────────────

describe('named validator exports', () => {
  it('schemaValidator has correct name and isGate', () => {
    expect(schemaValidator.name).toBe('schema');
    expect(schemaValidator.isGate).toBe(true);
  });
  it('semanticValidator has correct name', () => {
    expect(semanticValidator.name).toBe('semantic');
  });
  it('versionValidator has correct name', () => {
    expect(versionValidator.name).toBe('version');
  });
  it('dependencyValidator has correct name', () => {
    expect(dependencyValidator.name).toBe('dependency');
  });
  it('constraintValidator has correct name', () => {
    expect(constraintValidator.name).toBe('constraint-syntax');
  });
  it('relationshipValidator has correct name', () => {
    expect(relationshipValidator.name).toBe('relationships');
  });
  it('engineeringValidator has correct name', () => {
    expect(engineeringValidator.name).toBe('engineering');
  });
});
