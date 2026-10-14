import { describe, it, expect } from 'vitest';
import { validateEngineering } from '../../validators/engineering';
import type { SeedComponent, SeedParam, SeedFeatureNode } from '../../types';

const FP = '/test/comp.json';

function base(params: Partial<SeedParam>[] = [], nodes: Partial<SeedFeatureNode>[] = [], notes: string[] = ['A note']): SeedComponent {
  const fullParams: SeedParam[] = params.map((p, i) => ({
    param_name: `param_${i}`, param_type: 'number', unit: 'mm',
    default_value: 10, min_value: 1, max_value: 100,
    description: 'd', is_required: true,
    affects_mfg: false, affects_strength: false, display_order: i,
    ...p,
  } as SeedParam));
  const fullNodes: SeedFeatureNode[] = nodes.map((n, i) => ({
    node_id: `node_${i}`, operation: 'extrude', purpose: 'body',
    param_bindings: {}, dependency_node_ids: [], build_index: i,
    manufacturing_notes: [], is_critical: false,
    ...n,
  } as SeedFeatureNode));
  return {
    name: 'test', slug: 'test-comp', category: 'mechanical', subcategory: 's',
    description: 'd', assembly_role: 'r', geometry_class: 'prismatic',
    version: '1.0.0', is_active: true, reviewed_by: 'r',
    industries: [], params: fullParams, constraints: [],
    dependencies: { parent_type: null, parent_min_area_mm2: null, parent_min_diameter_mm: null,
                    parent_material_family: null, requires_feature: null, conflicts_with: [],
                    count_default: 1, count_max: 4, placement_rule: 'any_flat_face' },
    processes: [], materials: [], feature_nodes: fullNodes,
    template: { version: '1.0.0', slug: 'test-comp@1.0.0', content_file: 'test-comp@1.0.0.dsl', param_refs: [] },
    examples: [], engineering_notes: notes,
  } as SeedComponent;
}

describe('validateEngineering — clean component', () => {
  it('returns no errors for a valid component', () => {
    const c = base([{ param_name: 'bore_diameter_mm', default_value: 20, min_value: 5, max_value: 100 }]);
    expect(validateEngineering(c, FP).filter(x => x.severity === 'error')).toHaveLength(0);
  });
});

describe('validateEngineering — physical dimension params', () => {
  it('errors when _mm param has default_value = 0', () => {
    const c = base([{ param_name: 'wall_thickness_mm', default_value: 0, min_value: 1, max_value: 10 }]);
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('wall_thickness_mm') && x.message.includes('default_value > 0'))).toBe(true);
  });

  it('errors when _mm param has default_value < 0', () => {
    const c = base([{ param_name: 'bore_diameter_mm', default_value: -5 }]);
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('bore_diameter_mm'))).toBe(true);
  });

  it('errors when _mm param has min_value = 0', () => {
    const c = base([{ param_name: 'shaft_length_mm', default_value: 50, min_value: 0, max_value: 200 }]);
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('shaft_length_mm') && x.message.includes('min_value > 0'))).toBe(true);
  });

  it('errors when bore param has default_value = 0', () => {
    const c = base([{ param_name: 'bore_radius', default_value: 0, min_value: 0, max_value: 50 }]);
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('bore_radius'))).toBe(true);
  });

  it('errors when radius param has default_value < 0', () => {
    const c = base([{ param_name: 'fillet_radius', default_value: -1 }]);
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('fillet_radius'))).toBe(true);
  });

  it('no error for valid positive dimension param', () => {
    const c = base([{ param_name: 'wall_thickness_mm', default_value: 2.5, min_value: 0.5, max_value: 20 }]);
    const e = validateEngineering(c, FP);
    expect(e.filter(x => x.severity === 'error')).toHaveLength(0);
  });
});

describe('validateEngineering — count params', () => {
  it('warns when count param min_value < 1', () => {
    const c = base([{ param_name: 'fin_count', param_type: 'count', unit: 'count', default_value: 6, min_value: 0 }]);
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('fin_count') && x.message.includes('min_value >= 1'))).toBe(true);
  });

  it('warns when count param default_value < 1', () => {
    const c = base([{ param_name: 'bolt_count', param_type: 'count', unit: 'count', default_value: 0, min_value: 1 }]);
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('bolt_count'))).toBe(true);
  });

  it('no warning for valid count param', () => {
    const c = base([{ param_name: 'fin_count', param_type: 'count', unit: 'count', default_value: 4, min_value: 1, max_value: 20 }]);
    expect(validateEngineering(c, FP).filter(x => x.severity === 'error')).toHaveLength(0);
  });
});

describe('validateEngineering — ratio params', () => {
  it('warns when ratio param default_value > 1', () => {
    const c = base([{ param_name: 'fill_factor', param_type: 'number', unit: 'ratio', default_value: 1.5, min_value: 0, max_value: 1 }]);
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('fill_factor'))).toBe(true);
  });

  it('warns when ratio param min_value < 0', () => {
    const c = base([{ param_name: 'efficiency', param_type: 'number', unit: 'ratio', default_value: 0.8, min_value: -0.1, max_value: 1 }]);
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('efficiency') && x.message.includes('min_value'))).toBe(true);
  });

  it('warns when ratio param max_value > 1', () => {
    const c = base([{ param_name: 'load_ratio', param_type: 'number', unit: 'ratio', default_value: 0.5, min_value: 0, max_value: 2 }]);
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('load_ratio') && x.message.includes('max_value'))).toBe(true);
  });

  it('no warning for valid ratio param', () => {
    const c = base([{ param_name: 'fill_ratio', param_type: 'number', unit: 'ratio', default_value: 0.8, min_value: 0, max_value: 1 }]);
    expect(validateEngineering(c, FP).filter(x => x.severity === 'warning')).toHaveLength(0);
  });
});

describe('validateEngineering — param_bindings', () => {
  it('errors when a param_binding value is empty string', () => {
    const nodes = [{ node_id: 'body', operation: 'extrude', purpose: 'body',
                     param_bindings: { length: '' }, dependency_node_ids: [],
                     build_index: 0, manufacturing_notes: [], is_critical: false }];
    const c = base([], nodes);
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes("param_bindings['length']"))).toBe(true);
  });

  it('no error for valid param_binding expression', () => {
    const nodes = [{ node_id: 'body', operation: 'extrude', purpose: 'body',
                     param_bindings: { length: '{{param_0}}' }, dependency_node_ids: [],
                     build_index: 0, manufacturing_notes: [], is_critical: false }];
    const c = base([{ param_name: 'param_0', default_value: 10 }], nodes);
    expect(validateEngineering(c, FP).filter(x => x.severity === 'error')).toHaveLength(0);
  });
});

describe('validateEngineering — critical feature engineering notes', () => {
  it('warns when a critical feature node has no engineering_notes', () => {
    const nodes = [{ node_id: 'body', operation: 'extrude', purpose: 'body',
                     param_bindings: {}, dependency_node_ids: [],
                     build_index: 0, manufacturing_notes: [], is_critical: true }];
    const c = base([], nodes, []);  // empty engineering_notes
    const e = validateEngineering(c, FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('engineering_notes'))).toBe(true);
  });

  it('no warning when engineering_notes present with critical nodes', () => {
    const nodes = [{ node_id: 'body', operation: 'extrude', purpose: 'body',
                     param_bindings: {}, dependency_node_ids: [],
                     build_index: 0, manufacturing_notes: [], is_critical: true }];
    const c = base([], nodes, ['Safety critical: load-bearing extrusion']);
    expect(validateEngineering(c, FP).filter(x => x.severity === 'warning' && x.message.includes('engineering_notes'))).toHaveLength(0);
  });
});
