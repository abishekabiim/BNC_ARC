import { describe, it, expect } from 'vitest';
import { validateDependency } from '../../validators/dependency';
import type { SeedComponent, SeedDependency } from '../../types';

const FP = '/test/comp.json';

function base(overrides: Partial<SeedDependency> = {}): SeedComponent {
  const dep: SeedDependency = {
    parent_type: null, parent_min_area_mm2: null, parent_min_diameter_mm: null,
    parent_material_family: null, requires_feature: null, conflicts_with: [],
    count_default: 1, count_max: 4, placement_rule: 'any_flat_face',
    ...overrides,
  };
  return {
    name: 'test', slug: 'test-comp', category: 'mechanical', subcategory: 's',
    description: 'd', assembly_role: 'r', geometry_class: 'prismatic',
    version: '1.0.0', is_active: true, reviewed_by: 'r',
    industries: [], params: [], constraints: [],
    dependencies: dep,
    processes: [], materials: [], feature_nodes: [],
    template: { version: '1.0.0', slug: 'test-comp@1.0.0', content_file: 'test-comp@1.0.0.dsl', param_refs: [] },
    examples: [], engineering_notes: [],
  } as SeedComponent;
}

describe('validateDependency — clean', () => {
  it('returns no errors for a valid dependency object', () => {
    expect(validateDependency(base(), FP)).toHaveLength(0);
  });
});

describe('validateDependency — count_default', () => {
  it('errors when count_default < 1', () => {
    const e = validateDependency(base({ count_default: 0 }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('count_default') && x.message.includes('>= 1'))).toBe(true);
  });
  it('errors when count_default < 0', () => {
    const e = validateDependency(base({ count_default: -2 }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('count_default'))).toBe(true);
  });
  it('accepts count_default = 1', () => {
    expect(validateDependency(base({ count_default: 1 }), FP).filter(x => x.severity === 'error')).toHaveLength(0);
  });
});

describe('validateDependency — count_max', () => {
  it('errors when count_max < 1', () => {
    const e = validateDependency(base({ count_max: 0 }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('count_max') && x.message.includes('>= 1'))).toBe(true);
  });
  it('errors when count_default > count_max', () => {
    const e = validateDependency(base({ count_default: 5, count_max: 4 }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('count_default') && x.message.includes('<= count_max'))).toBe(true);
  });
  it('accepts count_default = count_max', () => {
    const e = validateDependency(base({ count_default: 2, count_max: 2 }), FP);
    expect(e.filter(x => x.severity === 'error')).toHaveLength(0);
  });
});

describe('validateDependency — placement_rule', () => {
  it('errors when placement_rule is empty string', () => {
    const e = validateDependency(base({ placement_rule: '' }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('placement_rule'))).toBe(true);
  });
  it('errors when placement_rule is whitespace only', () => {
    const e = validateDependency(base({ placement_rule: '   ' }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('placement_rule'))).toBe(true);
  });
});

describe('validateDependency — spatial constraints', () => {
  it('errors when parent_min_area_mm2 = 0', () => {
    const e = validateDependency(base({ parent_min_area_mm2: 0 }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('parent_min_area_mm2') && x.message.includes('> 0'))).toBe(true);
  });
  it('errors when parent_min_area_mm2 < 0', () => {
    const e = validateDependency(base({ parent_min_area_mm2: -50 }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('parent_min_area_mm2'))).toBe(true);
  });
  it('errors when parent_min_diameter_mm = 0', () => {
    const e = validateDependency(base({ parent_min_diameter_mm: 0 }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('parent_min_diameter_mm') && x.message.includes('> 0'))).toBe(true);
  });
  it('errors when parent_min_diameter_mm < 0', () => {
    const e = validateDependency(base({ parent_min_diameter_mm: -1 }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('parent_min_diameter_mm'))).toBe(true);
  });
  it('accepts null spatial constraints', () => {
    const e = validateDependency(base({ parent_min_area_mm2: null, parent_min_diameter_mm: null }), FP);
    expect(e.filter(x => x.severity === 'error')).toHaveLength(0);
  });
  it('accepts positive spatial constraints', () => {
    const e = validateDependency(base({ parent_min_area_mm2: 100, parent_min_diameter_mm: 10 }), FP);
    expect(e.filter(x => x.severity === 'error')).toHaveLength(0);
  });
});

describe('validateDependency — empty optional strings', () => {
  it('errors when requires_feature is empty string', () => {
    const e = validateDependency(base({ requires_feature: '' }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('requires_feature'))).toBe(true);
  });
  it('errors when parent_material_family is empty string', () => {
    const e = validateDependency(base({ parent_material_family: '' }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('parent_material_family'))).toBe(true);
  });
  it('errors when parent_type is empty string', () => {
    const e = validateDependency(base({ parent_type: '' }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('parent_type'))).toBe(true);
  });
  it('accepts null optional strings', () => {
    const e = validateDependency(base({ requires_feature: null, parent_material_family: null, parent_type: null }), FP);
    expect(e.filter(x => x.severity === 'error')).toHaveLength(0);
  });
});

describe('validateDependency — conflicts_with', () => {
  it('errors on duplicate conflicts_with entry', () => {
    const e = validateDependency(base({ conflicts_with: ['other-comp', 'other-comp'] }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes("Duplicate entry 'other-comp'"))).toBe(true);
  });
  it('errors when conflicts_with contains empty string', () => {
    const e = validateDependency(base({ conflicts_with: [''] }), FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes('must not be an empty string'))).toBe(true);
  });
  it('errors when component conflicts_with itself', () => {
    const c = base({ conflicts_with: ['test-comp'] });
    const e = validateDependency(c, FP);
    expect(e.some(x => x.severity === 'error' && x.message.includes("cannot conflict_with itself"))).toBe(true);
  });
  it('warns when conflicts_with entry does not look like a slug', () => {
    const e = validateDependency(base({ conflicts_with: ['NOT A SLUG!!'] }), FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('slug'))).toBe(true);
  });
  it('accepts valid slug-format entries', () => {
    const e = validateDependency(base({ conflicts_with: ['other-comp', 'third-comp'] }), FP);
    expect(e.filter(x => x.severity === 'error')).toHaveLength(0);
  });
});

describe('validateDependency — geometric consistency', () => {
  it('warns when parent_min_area is smaller than circle implied by parent_min_diameter', () => {
    // circle of diameter 10 → area = π * 25 ≈ 78.5 mm²
    const e = validateDependency(base({ parent_min_area_mm2: 10, parent_min_diameter_mm: 10 }), FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('smaller than the circle area'))).toBe(true);
  });
  it('no warning when area matches diameter correctly', () => {
    // circle of diameter 10 → area ≈ 78.5 mm²; area = 100 > 78.5 → OK
    const e = validateDependency(base({ parent_min_area_mm2: 100, parent_min_diameter_mm: 10 }), FP);
    expect(e.some(x => x.message.includes('smaller than the circle area'))).toBe(false);
  });
});

describe('validateDependency — parent_type without spatial context', () => {
  it('warns when parent_type is set but no spatial constraints defined', () => {
    const e = validateDependency(base({ parent_type: 'shaft', parent_min_area_mm2: null, parent_min_diameter_mm: null }), FP);
    expect(e.some(x => x.severity === 'warning' && x.message.includes('no spatial constraints'))).toBe(true);
  });
  it('no warning when parent_type is set with parent_min_diameter', () => {
    const e = validateDependency(base({ parent_type: 'shaft', parent_min_diameter_mm: 20 }), FP);
    expect(e.some(x => x.message.includes('no spatial constraints'))).toBe(false);
  });
});
