import { describe, it, expect } from 'vitest';
import { validateRelationships } from '../../validators/relationships';
import type { SeedComponent } from '../../types';

const FP = '/test/comp.json';

function base(): SeedComponent {
  return {
    name: 'comp', slug: 'comp', category: 'mechanical', subcategory: 's',
    description: 'd', assembly_role: 'r', geometry_class: 'prismatic',
    version: '1.0.0', is_active: true, reviewed_by: 'r',
    industries: [{ industry: 'general', priority: 1 }],
    params: [
      { param_name: 'width', param_type: 'number', unit: 'mm', default_value: 10,
        min_value: 1, max_value: 100, description: 'w', is_required: true,
        affects_mfg: false, affects_strength: false, display_order: 0 },
    ],
    constraints: [{
      params_involved: ['width'], constraint_type: 'min',
      expression: 'width >= 5', severity: 'critical',
      failure_condition: 'f', repair_suggestion: 'r', standard_ref: null,
    }],
    dependencies: { parent_type: null, parent_min_area_mm2: null, parent_min_diameter_mm: null,
                    parent_material_family: null, requires_feature: null, conflicts_with: [],
                    count_default: 1, count_max: 4, placement_rule: 'any' },
    processes: [{ process: 'machined_cnc', tolerance_class: null, notes: null }],
    materials: [{
      material_family: 'metal_wrought',
      wall_thickness_min_mm: 2.0, wall_thickness_max_mm: 10.0, notes: null,
    }],
    feature_nodes: [],
    template: { version: '1.0.0', slug: 'comp@1.0.0', content_file: 'comp@1.0.0.dsl', param_refs: ['width'] },
    examples: [{ name: 'ex', params: { width: 20 }, description: null }],
    engineering_notes: [],
  } as SeedComponent;
}

describe('validateRelationships — clean component', () => {
  it('returns no errors for a valid component', () => {
    expect(validateRelationships(base(), FP)).toHaveLength(0);
  });
});

describe('validateRelationships — constraint params_involved', () => {
  it('errors when params_involved references unknown param', () => {
    const c = base();
    c.constraints[0].params_involved = ['ghost_param'];
    const e = validateRelationships(c, FP);
    expect(e.some(x => x.message.includes("unknown param 'ghost_param'"))).toBe(true);
  });

  it('warns when params_involved is empty for a non-empty expression', () => {
    const c = base();
    c.constraints[0].params_involved = [];
    const e = validateRelationships(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('params_involved is empty'))).toBe(true);
  });
});

describe('validateRelationships — template.param_refs', () => {
  it('errors when param_refs references unknown param', () => {
    const c = base();
    c.template.param_refs = ['ghost'];
    const e = validateRelationships(c, FP);
    expect(e.some(x => x.message.includes("unknown param 'ghost'"))).toBe(true);
  });
});

describe('validateRelationships — example params', () => {
  it('errors when example uses unknown param key', () => {
    const c = base();
    c.examples[0].params = { width: 20, ghost: 5 };
    const e = validateRelationships(c, FP);
    expect(e.some(x => x.message.includes("unknown param 'ghost'"))).toBe(true);
  });
});

describe('validateRelationships — duplicate processes', () => {
  it('errors on duplicate process name', () => {
    const c = base();
    c.processes.push({ process: 'machined_cnc', tolerance_class: null, notes: null });
    const e = validateRelationships(c, FP);
    expect(e.some(x => x.message.includes("Duplicate process 'machined_cnc'"))).toBe(true);
  });
});

describe('validateRelationships — duplicate materials', () => {
  it('errors on duplicate material_family', () => {
    const c = base();
    c.materials.push({ material_family: 'metal_wrought', wall_thickness_min_mm: null, wall_thickness_max_mm: null, notes: null });
    const e = validateRelationships(c, FP);
    expect(e.some(x => x.message.includes("Duplicate material_family 'metal_wrought'"))).toBe(true);
  });

  it('errors when wall_thickness_min > wall_thickness_max', () => {
    const c = base();
    c.materials[0] = { ...c.materials[0], wall_thickness_min_mm: 10, wall_thickness_max_mm: 2 };
    const e = validateRelationships(c, FP);
    expect(e.some(x => x.message.includes('wall_thickness_min_mm') && x.message.includes('>'))).toBe(true);
  });
});

describe('validateRelationships — duplicate industries', () => {
  it('errors on duplicate industry tag', () => {
    const c = base();
    c.industries.push({ industry: 'general', priority: 2 });
    const e = validateRelationships(c, FP);
    expect(e.some(x => x.message.includes("Duplicate industry tag 'general'"))).toBe(true);
  });
});
