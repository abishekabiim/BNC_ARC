import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { loadTemplate, extractPlaceholders } from '../template-loader';
import { extractIdentifiers } from '../../dsl/expressions';
import type { SeedComponent } from '../types';

let tmpDir: string;

function seedDir(): string { return tmpDir; }

function write(rel: string, content: string): void {
  const full = path.join(tmpDir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function baseComponent(slug = 'test-comp', version = '1.0.0'): SeedComponent {
  return {
    name: 'test', slug, category: 'mechanical', subcategory: 's',
    description: 'd', assembly_role: 'r', geometry_class: 'prismatic',
    version, is_active: true, reviewed_by: 'tester',
    industries: [], params: [
      { param_name: 'width', param_type: 'number', unit: 'mm', default_value: 10,
        min_value: 1, max_value: 100, description: 'w', is_required: true,
        affects_mfg: false, affects_strength: false, display_order: 0 },
      { param_name: 'height', param_type: 'number', unit: 'mm', default_value: 5,
        min_value: 1, max_value: 50, description: 'h', is_required: true,
        affects_mfg: false, affects_strength: false, display_order: 1 },
    ],
    constraints: [],
    dependencies: { parent_type: null, parent_min_area_mm2: null, parent_min_diameter_mm: null,
                    parent_material_family: null, requires_feature: null, conflicts_with: [],
                    count_default: 1, count_max: 4, placement_rule: 'any' },
    processes: [], materials: [], feature_nodes: [],
    template: {
      version,
      slug: `${slug}@${version}`,
      content_file: `${slug}@${version}.dsl`,
      param_refs: ['width', 'height'],
    },
    examples: [], engineering_notes: [],
  } as SeedComponent;
}

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-tmpl-test-'));
});
afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ─── extractPlaceholders ──────────────────────────────────────────────────────

describe('extractPlaceholders', () => {
  it('extracts simple {{param}} placeholders', () => {
    const phs = extractPlaceholders('box({{width}}, {{height}})');
    expect(phs).toContain('width');
    expect(phs).toContain('height');
  });

  it('extracts arithmetic expressions inside {{...}}', () => {
    const phs = extractPlaceholders('cylinder({{depth_mm}}, {{bore_diameter_mm / 2}})');
    expect(phs).toContain('depth_mm');
    expect(phs).toContain('bore_diameter_mm / 2');
  });

  it('returns empty array when no placeholders exist', () => {
    expect(extractPlaceholders('box(10, 20, 30)')).toHaveLength(0);
  });
});

// ─── extractIdentifiers ───────────────────────────────────────────────────────

describe('extractIdentifiers', () => {
  it('extracts simple identifier', () => {
    expect(extractIdentifiers('depth_mm')).toContain('depth_mm');
  });
  it('extracts identifiers from arithmetic expressions', () => {
    const ids = extractIdentifiers('bore_diameter_mm / 2');
    expect(ids).toContain('bore_diameter_mm');
  });
  it('does not include numeric tokens', () => {
    expect(extractIdentifiers('2.5 * 3')).toHaveLength(0);
  });
});

// ─── loadTemplate — missing file ─────────────────────────────────────────────

describe('loadTemplate — missing template file', () => {
  it('returns an error when template file does not exist', () => {
    const c = baseComponent();
    const { template, errors } = loadTemplate(c, seedDir(), '/comp.json');
    expect(template).toBeNull();
    expect(errors.some(e => e.message.includes('Template file not found'))).toBe(true);
  });
});

// ─── loadTemplate — valid template ───────────────────────────────────────────

describe('loadTemplate — valid template', () => {
  it('loads template and computes SHA-256 hash', () => {
    const c = baseComponent('valid-comp');
    const content = `// CFL Template: valid-comp v1.0.0\nbox({{width}}, {{height}}, 5);\n`;
    write(`templates/valid-comp@1.0.0.dsl`, content);

    const { template, errors } = loadTemplate(c, seedDir(), '/comp.json');
    expect(errors.filter(e => e.severity === 'error')).toHaveLength(0);
    expect(template).not.toBeNull();
    expect(template!.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(template!.content).toBe(content);
    expect(template!.slug).toBe('valid-comp@1.0.0');
  });

  it('sets paramRefs from SeedTemplateRef', () => {
    const c = baseComponent('valid-comp');
    const { template } = loadTemplate(c, seedDir(), '/comp.json');
    expect(template!.paramRefs).toEqual(['width', 'height']);
  });
});

// ─── loadTemplate — unknown placeholder ──────────────────────────────────────

describe('loadTemplate — unknown placeholder', () => {
  it('errors when template uses a variable not in params', () => {
    const c = baseComponent('bad-placeholder');
    write('templates/bad-placeholder@1.0.0.dsl',
      `// v1.0.0\nbox({{width}}, {{height}}, {{mystery_param}});\n`);
    const { errors } = loadTemplate(c, seedDir(), '/comp.json');
    expect(errors.some(e => e.severity === 'error' && e.message.includes("'mystery_param'"))).toBe(true);
  });
});

// ─── loadTemplate — slug mismatch ────────────────────────────────────────────

describe('loadTemplate — slug mismatch', () => {
  it('errors when template.slug does not match expected format', () => {
    const c = baseComponent('slug-mismatch');
    c.template.slug = 'totally-wrong@1.0.0';
    write('templates/slug-mismatch@1.0.0.dsl', `// v1.0.0\nbox({{width}}, {{height}}, 1);\n`);
    const { errors } = loadTemplate(c, seedDir(), '/comp.json');
    expect(errors.some(e => e.severity === 'error' && e.message.includes("template.slug"))).toBe(true);
  });
});

// ─── loadTemplate — unused param_ref ─────────────────────────────────────────

describe('loadTemplate — unused param_ref', () => {
  it('warns when param_refs declares a param not used in template', () => {
    const c = baseComponent('unused-ref');
    // Template only uses 'width', but param_refs declares both 'width' and 'height'
    write('templates/unused-ref@1.0.0.dsl', `// v1.0.0\nbox({{width}}, 10, 5);\n`);
    const { errors } = loadTemplate(c, seedDir(), '/comp.json');
    expect(errors.some(e => e.severity === 'warning' && e.message.includes("'height'"))).toBe(true);
  });
});
