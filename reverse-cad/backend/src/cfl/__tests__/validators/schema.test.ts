import { describe, it, expect } from 'vitest';
import { validateSchema } from '../../validators/schema';

const FP = '/test/component.json';

// Minimal valid component object (all required fields, bare-minimum arrays)
function valid(): Record<string, unknown> {
  return {
    name: 'test_component',
    slug: 'test-component',
    category: 'mechanical',
    subcategory: 'shaft_support',
    description: 'A test component',
    assembly_role: 'Does something',
    geometry_class: 'prismatic',
    version: '1.0.0',
    is_active: true,
    reviewed_by: 'tester',
    industries: [{ industry: 'general', priority: 1 }],
    params: [],
    constraints: [],
    dependencies: {
      parent_type: null, parent_min_area_mm2: null, parent_min_diameter_mm: null,
      parent_material_family: null, requires_feature: null,
      conflicts_with: [], count_default: 1, count_max: 4, placement_rule: 'any_flat_face',
    },
    processes: [{ process: 'machined_cnc', tolerance_class: 'IT7', notes: null }],
    materials: [{ material_family: 'metal_wrought', wall_thickness_min_mm: null, wall_thickness_max_mm: null, notes: null }],
    feature_nodes: [],
    template: { version: '1.0.0', slug: 'test-component@1.0.0', content_file: 'test-component@1.0.0.dsl', param_refs: [] },
    examples: [],
    engineering_notes: [],
  };
}

describe('validateSchema — valid object', () => {
  it('returns no errors for a minimal valid component', () => {
    expect(validateSchema(valid(), FP)).toHaveLength(0);
  });
});

describe('validateSchema — root type', () => {
  it('rejects null', () => {
    const e = validateSchema(null, FP);
    expect(e.some(x => x.message.includes('Root value must be an object'))).toBe(true);
  });
  it('rejects an array', () => {
    expect(validateSchema([], FP).some(x => x.message.includes('Root value'))).toBe(true);
  });
  it('rejects a string', () => {
    expect(validateSchema('nope', FP).some(x => x.message.includes('Root value'))).toBe(true);
  });
});

describe('validateSchema — unknown fields', () => {
  it('rejects unknown top-level fields', () => {
    const obj = { ...valid(), mystery_field: 'oops' };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.message.includes("Unknown field 'mystery_field'"))).toBe(true);
  });
});

describe('validateSchema — required string fields', () => {
  for (const field of ['name', 'slug', 'description', 'assembly_role', 'reviewed_by'] as const) {
    it(`rejects empty ${field}`, () => {
      const obj = { ...valid(), [field]: '' };
      const e = validateSchema(obj, FP);
      expect(e.some(x => x.field?.includes(field))).toBe(true);
    });
    it(`rejects non-string ${field}`, () => {
      const obj = { ...valid(), [field]: 42 };
      const e = validateSchema(obj, FP);
      expect(e.some(x => x.field?.includes(field))).toBe(true);
    });
  }
});

describe('validateSchema — enum fields', () => {
  it('rejects invalid category', () => {
    const obj = { ...valid(), category: 'invalid_cat' };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('category'))).toBe(true);
  });
  it('rejects invalid geometry_class', () => {
    const obj = { ...valid(), geometry_class: 'blob' };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('geometry_class'))).toBe(true);
  });
  it('accepts all valid categories', () => {
    for (const cat of ['mechanical','thermal','electrical','optical','ergonomic','structural','fastening','sealing']) {
      const obj = { ...valid(), category: cat };
      expect(validateSchema(obj, FP)).toHaveLength(0);
    }
  });
});

describe('validateSchema — is_active', () => {
  it('rejects non-boolean is_active', () => {
    const obj = { ...valid(), is_active: 'yes' };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('is_active'))).toBe(true);
  });
});

describe('validateSchema — params array', () => {
  it('rejects non-array params', () => {
    const obj = { ...valid(), params: 'not an array' };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('params'))).toBe(true);
  });

  it('rejects param with invalid param_type', () => {
    const obj = { ...valid(), params: [{ param_name: 'x', param_type: 'INVALID',
      default_value: 1, description: 'test', is_required: false, affects_mfg: false, affects_strength: false, display_order: 0 }] };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('param_type'))).toBe(true);
  });

  it('rejects param with invalid unit', () => {
    const obj = { ...valid(), params: [{ param_name: 'x', param_type: 'number', unit: 'furlongs',
      default_value: 1, min_value: 0, max_value: 10, description: 'test', is_required: false,
      affects_mfg: false, affects_strength: false, display_order: 0 }] };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('unit'))).toBe(true);
  });

  it('rejects param missing default_value', () => {
    const obj = { ...valid(), params: [{ param_name: 'x', param_type: 'number',
      description: 'test', is_required: false, affects_mfg: false, affects_strength: false, display_order: 0 }] };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.message.includes('default_value'))).toBe(true);
  });

  it('rejects param with unknown field', () => {
    const obj = { ...valid(), params: [{ param_name: 'x', param_type: 'number', default_value: 1,
      description: 'test', is_required: false, affects_mfg: false, affects_strength: false,
      display_order: 0, evil_field: true }] };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.message.includes("Unknown field 'evil_field'"))).toBe(true);
  });
});

describe('validateSchema — constraints array', () => {
  it('rejects constraint with invalid constraint_type', () => {
    const c = { params_involved: ['x'], constraint_type: 'NOPE', expression: 'x >= 1',
                 severity: 'critical', failure_condition: 'bad', repair_suggestion: 'fix it', standard_ref: null };
    const obj = { ...valid(), constraints: [c] };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('constraint_type'))).toBe(true);
  });

  it('rejects constraint with invalid severity', () => {
    const c = { params_involved: ['x'], constraint_type: 'min', expression: 'x >= 1',
                 severity: 'fatal', failure_condition: 'bad', repair_suggestion: 'fix', standard_ref: null };
    const obj = { ...valid(), constraints: [c] };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('severity'))).toBe(true);
  });
});

describe('validateSchema — template ref', () => {
  it('rejects non-object template', () => {
    const obj = { ...valid(), template: 'not-an-object' };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field === 'template')).toBe(true);
  });

  it('rejects template with unknown field', () => {
    const obj = { ...valid(), template: { ...valid().template as object, evil: true } };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.message.includes("Unknown field 'evil'"))).toBe(true);
  });
});

describe('validateSchema — industry tags', () => {
  it('rejects invalid industry name', () => {
    const obj = { ...valid(), industries: [{ industry: 'mars', priority: 1 }] };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('industry'))).toBe(true);
  });
  it('rejects priority other than 1 or 2', () => {
    const obj = { ...valid(), industries: [{ industry: 'automotive', priority: 3 }] };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('priority'))).toBe(true);
  });
});

describe('validateSchema — engineering_notes', () => {
  it('rejects non-array engineering_notes', () => {
    const obj = { ...valid(), engineering_notes: 'a string' };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('engineering_notes'))).toBe(true);
  });
  it('rejects array containing non-strings', () => {
    const obj = { ...valid(), engineering_notes: ['valid', 42] };
    const e = validateSchema(obj, FP);
    expect(e.some(x => x.field?.includes('engineering_notes'))).toBe(true);
  });
});
