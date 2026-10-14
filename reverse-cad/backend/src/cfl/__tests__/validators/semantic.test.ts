import { describe, it, expect } from 'vitest';
import { validateSemantic } from '../../validators/semantic';
import type { SeedComponent } from '../../types';

const FP = '/test/comp.json';

function base(): SeedComponent {
  return {
    name: 'comp', slug: 'comp', category: 'mechanical', subcategory: 'sub',
    description: 'desc', assembly_role: 'role', geometry_class: 'prismatic',
    version: '1.0.0', is_active: true, reviewed_by: 'tester',
    industries: [{ industry: 'general', priority: 1 }],
    params: [
      { param_name: 'width', param_type: 'number', unit: 'mm',
        default_value: 10, min_value: 1, max_value: 100,
        description: 'width', is_required: true, affects_mfg: false, affects_strength: false, display_order: 0 },
    ],
    constraints: [],
    dependencies: { parent_type: null, parent_min_area_mm2: null, parent_min_diameter_mm: null,
                    parent_material_family: null, requires_feature: null, conflicts_with: [],
                    count_default: 1, count_max: 4, placement_rule: 'any_flat_face' },
    processes: [{ process: 'machined_cnc', tolerance_class: null, notes: null }],
    materials: [{ material_family: 'metal_wrought', wall_thickness_min_mm: null, wall_thickness_max_mm: null, notes: null }],
    feature_nodes: [],
    template: { version: '1.0.0', slug: 'comp@1.0.0', content_file: 'comp@1.0.0.dsl', param_refs: [] },
    examples: [],
    engineering_notes: [],
  };
}

describe('validateSemantic — clean component', () => {
  it('returns no errors for a valid component', () => {
    expect(validateSemantic(base(), FP)).toHaveLength(0);
  });
});

describe('validateSemantic — params', () => {
  it('errors on duplicate param_name', () => {
    const c = base();
    c.params.push({ ...c.params[0], param_name: 'width', display_order: 1 });
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes("Duplicate param_name 'width'"))).toBe(true);
  });

  it('errors when min_value > max_value', () => {
    const c = base();
    c.params[0] = { ...c.params[0], min_value: 50, max_value: 10 };
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes('min_value') && x.message.includes('<= max_value'))).toBe(true);
  });

  it('errors when default_value < min_value', () => {
    const c = base();
    c.params[0] = { ...c.params[0], default_value: 0, min_value: 1, max_value: 100 };
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes('below min_value'))).toBe(true);
  });

  it('errors when default_value > max_value', () => {
    const c = base();
    c.params[0] = { ...c.params[0], default_value: 200, min_value: 1, max_value: 100 };
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes('exceeds max_value'))).toBe(true);
  });

  it('errors when enum default_value is not in enum_options', () => {
    const c = base();
    c.params.push({ param_name: 'fit', param_type: 'enum', enum_options: ['a', 'b'],
                    default_value: 'c', description: 'fit type',
                    is_required: false, affects_mfg: false, affects_strength: false, display_order: 1 });
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes("not in enum_options"))).toBe(true);
  });

  it('errors when enum has fewer than 2 options', () => {
    const c = base();
    c.params.push({ param_name: 'fit', param_type: 'enum', enum_options: ['only_one'],
                    default_value: 'only_one', description: 'fit',
                    is_required: false, affects_mfg: false, affects_strength: false, display_order: 1 });
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes('at least 2 enum_options'))).toBe(true);
  });

  it('warns when count param has non-integer default', () => {
    const c = base();
    c.params.push({ param_name: 'cnt', param_type: 'count',
                    default_value: 2.5, min_value: 1, max_value: 10,
                    description: 'count', is_required: false, affects_mfg: false, affects_strength: false, display_order: 1 });
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('positive integer'))).toBe(true);
  });
});

describe('validateSemantic — feature_nodes', () => {
  it('errors on duplicate node_id', () => {
    const c = base();
    c.feature_nodes = [
      { node_id: 'bore', operation: 'subtract', purpose: 'p', param_bindings: {},
        dependency_node_ids: [], build_index: 0, manufacturing_notes: [], is_critical: true },
      { node_id: 'bore', operation: 'chamfer', purpose: 'p', param_bindings: {},
        dependency_node_ids: [], build_index: 1, manufacturing_notes: [], is_critical: false },
    ];
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes("Duplicate node_id 'bore'"))).toBe(true);
  });

  it('errors on duplicate build_index', () => {
    const c = base();
    c.feature_nodes = [
      { node_id: 'a', operation: 'extrude', purpose: 'p', param_bindings: {},
        dependency_node_ids: [], build_index: 0, manufacturing_notes: [], is_critical: true },
      { node_id: 'b', operation: 'chamfer', purpose: 'p', param_bindings: {},
        dependency_node_ids: [], build_index: 0, manufacturing_notes: [], is_critical: false },
    ];
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes('Duplicate build_index 0'))).toBe(true);
  });

  it('errors when dependency_node_id references non-existent node', () => {
    const c = base();
    c.feature_nodes = [
      { node_id: 'a', operation: 'extrude', purpose: 'p', param_bindings: {},
        dependency_node_ids: ['ghost'], build_index: 0, manufacturing_notes: [], is_critical: true },
    ];
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes("'ghost'") && x.message.includes('does not reference'))).toBe(true);
  });

  it('errors when dependency has higher build_index than dependent', () => {
    const c = base();
    c.feature_nodes = [
      { node_id: 'a', operation: 'extrude', purpose: 'p', param_bindings: {},
        dependency_node_ids: ['b'], build_index: 0, manufacturing_notes: [], is_critical: true },
      { node_id: 'b', operation: 'chamfer', purpose: 'p', param_bindings: {},
        dependency_node_ids: [], build_index: 1, manufacturing_notes: [], is_critical: false },
    ];
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes('lower build_index'))).toBe(true);
  });

  it('detects a cycle in feature node dependencies', () => {
    const c = base();
    c.feature_nodes = [
      { node_id: 'a', operation: 'extrude', purpose: 'p', param_bindings: {},
        dependency_node_ids: ['c'], build_index: 0, manufacturing_notes: [], is_critical: true },
      { node_id: 'b', operation: 'chamfer', purpose: 'p', param_bindings: {},
        dependency_node_ids: ['a'], build_index: 1, manufacturing_notes: [], is_critical: false },
      { node_id: 'c', operation: 'groove', purpose: 'p', param_bindings: {},
        dependency_node_ids: ['b'], build_index: 2, manufacturing_notes: [], is_critical: false },
    ];
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes('Cycle detected'))).toBe(true);
  });
});

describe('validateSemantic — dependencies', () => {
  it('errors when count_default > count_max', () => {
    const c = base();
    c.dependencies = { ...c.dependencies, count_default: 5, count_max: 2 };
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes('count_default') && x.message.includes('count_max'))).toBe(true);
  });
});

describe('validateSemantic — template slug', () => {
  it('errors when template slug does not match component slug@version', () => {
    const c = base();
    c.template = { ...c.template, slug: 'wrong-slug@1.0.0' };
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.message.includes("template.slug must be 'comp@1.0.0'"))).toBe(true);
  });
});

describe('validateSemantic — empty arrays', () => {
  it('warns when industries is empty', () => {
    const c = base();
    c.industries = [];
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('industry tags'))).toBe(true);
  });
  it('warns when processes is empty', () => {
    const c = base();
    c.processes = [];
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('manufacturing processes'))).toBe(true);
  });
  it('warns when materials is empty', () => {
    const c = base();
    c.materials = [];
    const e = validateSemantic(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('materials'))).toBe(true);
  });
});
