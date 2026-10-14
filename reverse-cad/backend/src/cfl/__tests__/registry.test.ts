import { describe, it, expect } from 'vitest';
import { buildRegistry } from '../registry';
import type { ComponentDefinition } from '../types';
// ComponentDefinition re-used in immutability cast test above

function def(
  slug: string,
  category: ComponentDefinition['component']['category'],
  industry: string,
  gc: ComponentDefinition['component']['geometry_class'],
  process: string,
  material: string,
): ComponentDefinition {
  return {
    filePath: `/seed/${slug}.json`,
    loadedAt: new Date().toISOString(),
    template: { slug: `${slug}@1.0.0`, version: '1.0.0', content: '', contentHash: 'abc', paramRefs: [], filePath: `/seed/${slug}.dsl` },
    component: {
      name: slug, slug, category, subcategory: 'sub',
      description: 'd', assembly_role: 'r', geometry_class: gc,
      version: '1.0.0', is_active: true, reviewed_by: 'tester',
      industries: [{ industry: industry as ComponentDefinition['component']['industries'][0]['industry'], priority: 1 }],
      params: [], constraints: [],
      dependencies: { parent_type: null, parent_min_area_mm2: null, parent_min_diameter_mm: null,
                      parent_material_family: null, requires_feature: null, conflicts_with: [],
                      count_default: 1, count_max: 4, placement_rule: 'any' },
      processes: [{ process, tolerance_class: null, notes: null }],
      materials: [{ material_family: material, wall_thickness_min_mm: null, wall_thickness_max_mm: null, notes: null }],
      feature_nodes: [], template: { version: '1.0.0', slug: `${slug}@1.0.0`, content_file: `${slug}@1.0.0.dsl`, param_refs: [] },
      examples: [], engineering_notes: [],
    } as ComponentDefinition['component'],
  };
}

const DEFS = [
  def('bearing-seat',     'mechanical', 'automotive',            'rotational', 'machined_cnc', 'metal_wrought'),
  def('pcb-standoff',     'electrical', 'consumer_electronics',  'prismatic',  'injection_mold', 'engineering_thermoplastic'),
  def('heatsink-fin',     'thermal',    'ev',                    'prismatic',  'die_cast', 'aluminium_6061'),
  def('motor-housing',    'mechanical', 'automotive',            'rotational', 'die_cast',  'metal_cast'),
];

describe('buildRegistry — all', () => {
  it('exposes all loaded definitions in .all', () => {
    const r = buildRegistry(DEFS);
    expect(r.all).toHaveLength(4);
  });
  it('.all is frozen (immutable)', () => {
    const r = buildRegistry(DEFS);
    expect(Object.isFrozen(r.all)).toBe(true);
  });
});

describe('buildRegistry — bySlug', () => {
  it('finds a component by slug', () => {
    const r = buildRegistry(DEFS);
    expect(r.bySlug('pcb-standoff')?.component.slug).toBe('pcb-standoff');
  });
  it('returns undefined for unknown slug', () => {
    expect(buildRegistry(DEFS).bySlug('does-not-exist')).toBeUndefined();
  });
});

describe('buildRegistry — byCategory', () => {
  it('returns all mechanical components', () => {
    const r = buildRegistry(DEFS);
    const mech = r.byCategory('mechanical');
    expect(mech).toHaveLength(2);
    expect(mech.every(d => d.component.category === 'mechanical')).toBe(true);
  });
  it('returns empty array for unknown category', () => {
    expect(buildRegistry(DEFS).byCategory('optical')).toHaveLength(0);
  });
});

describe('buildRegistry — byIndustry', () => {
  it('returns all automotive components', () => {
    const r = buildRegistry(DEFS);
    const auto = r.byIndustry('automotive');
    expect(auto).toHaveLength(2);
  });
  it('returns empty array for industry with no components', () => {
    expect(buildRegistry(DEFS).byIndustry('medical')).toHaveLength(0);
  });
});

describe('buildRegistry — byGeometryClass', () => {
  it('returns all rotational components', () => {
    const r = buildRegistry(DEFS);
    expect(r.byGeometryClass('rotational')).toHaveLength(2);
  });
  it('returns all prismatic components', () => {
    expect(buildRegistry(DEFS).byGeometryClass('prismatic')).toHaveLength(2);
  });
});

describe('buildRegistry — byProcess', () => {
  it('finds components by manufacturing process', () => {
    const r = buildRegistry(DEFS);
    expect(r.byProcess('die_cast')).toHaveLength(2);
    expect(r.byProcess('injection_mold')).toHaveLength(1);
  });
  it('returns empty for unknown process', () => {
    expect(buildRegistry(DEFS).byProcess('sand_casting')).toHaveLength(0);
  });
});

describe('buildRegistry — byMaterial', () => {
  it('finds components by material family', () => {
    const r = buildRegistry(DEFS);
    expect(r.byMaterial('metal_wrought')).toHaveLength(1);
    expect(r.byMaterial('aluminium_6061')).toHaveLength(1);
  });
  it('returns empty for unknown material', () => {
    expect(buildRegistry(DEFS).byMaterial('unobtainium')).toHaveLength(0);
  });
});

describe('buildRegistry — empty input', () => {
  it('handles empty definitions array', () => {
    const r = buildRegistry([]);
    expect(r.all).toHaveLength(0);
    expect(r.bySlug('x')).toBeUndefined();
    expect(r.byCategory('mechanical')).toHaveLength(0);
  });
});

// ─── Immutability ─────────────────────────────────────────────────────────────

describe('buildRegistry — immutability', () => {
  it('.all is frozen', () => {
    const r = buildRegistry(DEFS);
    expect(Object.isFrozen(r.all)).toBe(true);
  });

  it('byCategory result is frozen', () => {
    const r = buildRegistry(DEFS);
    const result = r.byCategory('mechanical');
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('byIndustry result is frozen', () => {
    const r = buildRegistry(DEFS);
    expect(Object.isFrozen(r.byIndustry('automotive'))).toBe(true);
  });

  it('byGeometryClass result is frozen', () => {
    const r = buildRegistry(DEFS);
    expect(Object.isFrozen(r.byGeometryClass('rotational'))).toBe(true);
  });

  it('byProcess result is frozen', () => {
    const r = buildRegistry(DEFS);
    expect(Object.isFrozen(r.byProcess('die_cast'))).toBe(true);
  });

  it('byMaterial result is frozen', () => {
    const r = buildRegistry(DEFS);
    expect(Object.isFrozen(r.byMaterial('metal_wrought'))).toBe(true);
  });

  it('empty lookup result (EMPTY sentinel) is frozen', () => {
    const r = buildRegistry(DEFS);
    expect(Object.isFrozen(r.byCategory('optical'))).toBe(true);
    expect(Object.isFrozen(r.bySlug('no-such-slug'))).toBe(true);
  });

  it('cannot push to a byCategory result at runtime', () => {
    const r = buildRegistry(DEFS);
    const result = r.byCategory('mechanical');
    // TypeScript prevents push() at compile time; at runtime frozen arrays throw in strict mode
    expect(() => {
      (result as ComponentDefinition[]).push(DEFS[0]);
    }).toThrow();
  });
});
