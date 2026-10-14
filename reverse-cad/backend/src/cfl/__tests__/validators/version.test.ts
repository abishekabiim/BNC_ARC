import { describe, it, expect } from 'vitest';
import { isValidSemver, validateVersion } from '../../validators/version';
import type { SeedComponent } from '../../types';

const FP = '/test/comp.json';

function comp(version: string, templateVersion: string, slug = 'test-comp'): SeedComponent {
  return {
    name: 'test', slug, category: 'mechanical', subcategory: 'sub',
    description: 'd', assembly_role: 'r', geometry_class: 'prismatic',
    version, is_active: true, reviewed_by: 'tester',
    industries: [], params: [], constraints: [],
    dependencies: { parent_type: null, parent_min_area_mm2: null, parent_min_diameter_mm: null,
                    parent_material_family: null, requires_feature: null, conflicts_with: [],
                    count_default: 1, count_max: 4, placement_rule: 'any' },
    processes: [], materials: [], feature_nodes: [],
    template: { version: templateVersion, slug: `${slug}@${templateVersion}`,
                content_file: `${slug}@${templateVersion}.dsl`, param_refs: [] },
    examples: [], engineering_notes: [],
  } as SeedComponent;
}

describe('isValidSemver', () => {
  it('accepts 1.0.0',  () => expect(isValidSemver('1.0.0')).toBe(true));
  it('accepts 2.3.14', () => expect(isValidSemver('2.3.14')).toBe(true));
  it('accepts 0.0.1',  () => expect(isValidSemver('0.0.1')).toBe(true));

  it('rejects "1"',      () => expect(isValidSemver('1')).toBe(false));
  it('rejects "v1.0.0"', () => expect(isValidSemver('v1.0.0')).toBe(false));
  it('rejects "1.0"',    () => expect(isValidSemver('1.0')).toBe(false));
  it('rejects "latest"', () => expect(isValidSemver('latest')).toBe(false));
  it('rejects "master"', () => expect(isValidSemver('master')).toBe(false));
  it('rejects "1.0.0-beta"', () => expect(isValidSemver('1.0.0-beta')).toBe(false));
  it('rejects "1.0.0+build"', () => expect(isValidSemver('1.0.0+build')).toBe(false));
  it('rejects empty string', () => expect(isValidSemver('')).toBe(false));
});

describe('validateVersion', () => {
  it('returns no errors for matching valid versions', () => {
    expect(validateVersion(comp('1.0.0', '1.0.0'), FP)).toHaveLength(0);
  });

  it('errors on invalid component version', () => {
    const e = validateVersion(comp('v1', '1.0.0'), FP);
    expect(e.some(x => x.field === 'root.version')).toBe(true);
  });

  it('errors on invalid template version', () => {
    const e = validateVersion(comp('1.0.0', 'latest'), FP);
    expect(e.some(x => x.field === 'template.version')).toBe(true);
  });

  it('errors when component and template versions differ', () => {
    const e = validateVersion(comp('1.0.0', '2.0.0'), FP);
    expect(e.some(x => x.message.includes('does not match component version'))).toBe(true);
  });

  it('does not emit a mismatch error when either version is itself invalid', () => {
    // Both invalid — no mismatch error, only format errors
    const e = validateVersion(comp('bad', 'also-bad'), FP);
    expect(e.some(x => x.message.includes('does not match'))).toBe(false);
    expect(e.some(x => x.field === 'root.version')).toBe(true);
    expect(e.some(x => x.field === 'template.version')).toBe(true);
  });

  it('sets module to "version" on all errors', () => {
    const e = validateVersion(comp('bad', 'bad'), FP);
    expect(e.every(x => x.module === 'version')).toBe(true);
  });

  it('sets componentSlug correctly', () => {
    const e = validateVersion(comp('bad', 'bad', 'my-slug'), FP);
    expect(e.every(x => x.componentSlug === 'my-slug')).toBe(true);
  });
});
