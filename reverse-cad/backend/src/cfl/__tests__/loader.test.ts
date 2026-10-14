import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { loadComponents } from '../loader';

let tmpDir: string;

function write(rel: string, content: string): void {
  const full = path.join(tmpDir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function validComponent(slug: string, version = '1.0.0'): object {
  return {
    name: slug.replace(/-/g, '_'),
    slug,
    category: 'mechanical',
    subcategory: 'shaft_support',
    description: `${slug} component`,
    assembly_role: 'Test role',
    geometry_class: 'prismatic',
    version,
    is_active: true,
    reviewed_by: 'seed_author_v1',
    industries: [{ industry: 'general', priority: 1 }],
    params: [
      { param_name: 'width', param_type: 'number', unit: 'mm', default_value: 10,
        min_value: 1, max_value: 100, description: 'width', is_required: true,
        affects_mfg: false, affects_strength: false, display_order: 0 },
    ],
    constraints: [{
      params_involved: ['width'], constraint_type: 'min',
      expression: 'width >= 1', severity: 'critical',
      failure_condition: 'too small', repair_suggestion: 'increase width', standard_ref: null,
    }],
    dependencies: {
      parent_type: null, parent_min_area_mm2: null, parent_min_diameter_mm: null,
      parent_material_family: null, requires_feature: null, conflicts_with: [],
      count_default: 1, count_max: 4, placement_rule: 'any_flat_face',
    },
    processes: [{ process: 'machined_cnc', tolerance_class: 'IT7', notes: null }],
    materials: [{ material_family: 'metal_wrought', wall_thickness_min_mm: null, wall_thickness_max_mm: null, notes: null }],
    feature_nodes: [
      { node_id: 'body', operation: 'extrude', purpose: 'main body', param_bindings: { length: '{{width}}' },
        dependency_node_ids: [], build_index: 0, manufacturing_notes: [], is_critical: true },
    ],
    template: {
      version,
      slug: `${slug}@${version}`,
      content_file: `${slug}@${version}.dsl`,
      param_refs: ['width'],
    },
    examples: [{ name: 'ex1', params: { width: 20 }, description: null }],
    engineering_notes: ['A test note'],
  };
}

function writeValidSeed(slug: string, version = '1.0.0'): void {
  write(`components/mechanical/${slug}.json`, JSON.stringify(validComponent(slug, version)));
  write(`templates/${slug}@${version}.dsl`, `// CFL Template v${version}\nbox({{width}}, 10, 5);\n`);
}

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-loader-test-'));
});
afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ─── Missing seed directory ───────────────────────────────────────────────────

describe('loadComponents — missing seed dir', () => {
  it('returns errors and empty registry when seedDir does not exist', () => {
    const { registry, diagnostics } = loadComponents('/no/such/path');
    expect(registry.all).toHaveLength(0);
    expect(diagnostics.errors.length).toBeGreaterThan(0);
  });
});

// ─── Valid seed ───────────────────────────────────────────────────────────────

describe('loadComponents — valid seed', () => {
  let seedDir: string;

  beforeAll(() => {
    seedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-valid-seed-'));
    function w(rel: string, content: string) {
      const full = path.join(seedDir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    }
    const slug = 'valid-part';
    const v = '1.0.0';
    w(`components/mechanical/${slug}.json`, JSON.stringify(validComponent(slug, v)));
    w(`templates/${slug}@${v}.dsl`, `// CFL Template v${v}\nbox({{width}}, 10, 5);\n`);
  });
  afterAll(() => { fs.rmSync(seedDir, { recursive: true, force: true }); });

  it('loads a valid component into the registry', () => {
    const { registry, diagnostics } = loadComponents(seedDir);
    expect(registry.all).toHaveLength(1);
    expect(diagnostics.errors).toHaveLength(0);
  });

  it('sets component slug correctly', () => {
    const { registry } = loadComponents(seedDir);
    expect(registry.bySlug('valid-part')?.component.slug).toBe('valid-part');
  });

  it('populates diagnostics totals', () => {
    const { diagnostics } = loadComponents(seedDir);
    expect(diagnostics.filesDiscovered).toBe(1);
    expect(diagnostics.componentsLoaded).toBe(1);
    expect(diagnostics.totalParams).toBeGreaterThan(0);
  });
});

// ─── Invalid JSON ─────────────────────────────────────────────────────────────

describe('loadComponents — invalid JSON file', () => {
  let seedDir: string;

  beforeAll(() => {
    seedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-badjson-'));
    const d = path.join(seedDir, 'components', 'mechanical');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'broken.json'), '{ invalid json', 'utf8');
  });
  afterAll(() => { fs.rmSync(seedDir, { recursive: true, force: true }); });

  it('records an error for the bad file and loads zero components', () => {
    const { registry, diagnostics } = loadComponents(seedDir);
    expect(registry.all).toHaveLength(0);
    expect(diagnostics.errors.some(e => e.message.includes('Invalid JSON'))).toBe(true);
  });
});

// ─── Duplicate slug ───────────────────────────────────────────────────────────

describe('loadComponents — duplicate slug', () => {
  let seedDir: string;

  beforeAll(() => {
    seedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-dupslug-'));
    function w(rel: string, content: string) {
      const full = path.join(seedDir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    }
    // Same slug 'same-slug' defined in two different files
    w('components/mechanical/same-slug.json', JSON.stringify({ ...validComponent('same-slug'), slug: 'same-slug' }));
    w('components/electrical/same-slug-dupe.json', JSON.stringify({ ...validComponent('same-slug-alt'), slug: 'same-slug' }));
    w('templates/same-slug@1.0.0.dsl', `// v1.0.0\nbox({{width}},1,1);\n`);
  });
  afterAll(() => { fs.rmSync(seedDir, { recursive: true, force: true }); });

  it('reports a duplicate slug error', () => {
    const { diagnostics } = loadComponents(seedDir);
    expect(diagnostics.errors.some(e => e.message.includes("Duplicate slug 'same-slug'"))).toBe(true);
  });
});

// ─── Missing template file ────────────────────────────────────────────────────

describe('loadComponents — missing template file', () => {
  let seedDir: string;

  beforeAll(() => {
    seedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-notmpl-'));
    const d = path.join(seedDir, 'components', 'mechanical');
    fs.mkdirSync(d, { recursive: true });
    fs.mkdirSync(path.join(seedDir, 'templates'), { recursive: true });
    // Write component JSON but NO matching .dsl file
    fs.writeFileSync(path.join(d, 'no-template.json'), JSON.stringify(validComponent('no-template')), 'utf8');
  });
  afterAll(() => { fs.rmSync(seedDir, { recursive: true, force: true }); });

  it('records a template-loader error and fails the component', () => {
    const { registry, diagnostics } = loadComponents(seedDir);
    expect(registry.all).toHaveLength(0);
    expect(diagnostics.errors.some(e => e.module === 'template-loader')).toBe(true);
  });
});

// ─── Schema error does not crash the rest ────────────────────────────────────

describe('loadComponents — schema error on one file does not stop others', () => {
  let seedDir: string;

  beforeAll(() => {
    seedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-partial-'));
    function w(rel: string, content: string) {
      const full = path.join(seedDir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    }
    // Good component
    w('components/mechanical/good-part.json', JSON.stringify(validComponent('good-part')));
    w('templates/good-part@1.0.0.dsl', `// v1.0.0\nbox({{width}},1,1);\n`);
    // Bad component (missing required field 'category')
    const bad = validComponent('bad-part') as Record<string, unknown>;
    delete bad.category;
    w('components/mechanical/bad-part.json', JSON.stringify(bad));
  });
  afterAll(() => { fs.rmSync(seedDir, { recursive: true, force: true }); });

  it('loads the valid component and records errors for the invalid one', () => {
    const { registry, diagnostics } = loadComponents(seedDir);
    expect(registry.all).toHaveLength(1);
    expect(registry.bySlug('good-part')).toBeDefined();
    expect(diagnostics.errors.length).toBeGreaterThan(0);
    expect(diagnostics.componentsFailed).toBe(1);
  });
});

// ─── Diagnostics formatting ───────────────────────────────────────────────────

describe('loadComponents — diagnostics', () => {
  it('diagnostics.durationMs is non-negative', () => {
    const { diagnostics } = loadComponents('/no/such/path');
    expect(diagnostics.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('componentResults matches loaded + failed count', () => {
    const { diagnostics } = loadComponents('/no/such/path');
    const total = diagnostics.componentsLoaded + diagnostics.componentsFailed;
    expect(diagnostics.componentResults).toHaveLength(total);
  });
});

// ─── Extended diagnostics ────────────────────────────────────────────────────

describe('loadComponents — extended diagnostics', () => {
  let seedDir: string;

  beforeAll(() => {
    seedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-extdiag-'));
    function w(rel: string, content: string) {
      const full = path.join(seedDir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    }
    // Good component
    const slug = 'ext-diag-part';
    const v = '1.0.0';
    w(`components/mechanical/${slug}.json`, JSON.stringify(validComponent(slug, v)));
    w(`templates/${slug}@${v}.dsl`, `// CFL Template v${v}\nbox({{width}}, 10, 5);\n`);
  });
  afterAll(() => { fs.rmSync(seedDir, { recursive: true, force: true }); });

  it('duplicateSlugs is 0 for a clean seed', () => {
    const { diagnostics } = loadComponents(seedDir);
    expect(diagnostics.duplicateSlugs).toBe(0);
  });

  it('duplicateTemplates is 0 for a clean seed', () => {
    const { diagnostics } = loadComponents(seedDir);
    expect(diagnostics.duplicateTemplates).toBe(0);
  });

  it('duplicateParams is 0 for a clean seed', () => {
    const { diagnostics } = loadComponents(seedDir);
    expect(diagnostics.duplicateParams).toBe(0);
  });

  it('duplicateFeatureNodes is 0 for a clean seed', () => {
    const { diagnostics } = loadComponents(seedDir);
    expect(diagnostics.duplicateFeatureNodes).toBe(0);
  });

  it('memoryUsageMb is a positive number', () => {
    const { diagnostics } = loadComponents(seedDir);
    expect(diagnostics.memoryUsageMb).toBeGreaterThan(0);
  });

  it('largestComponent is set after loading', () => {
    const { diagnostics } = loadComponents(seedDir);
    expect(diagnostics.largestComponent).not.toBeNull();
    expect(diagnostics.largestComponent?.slug).toBe('ext-diag-part');
  });

  it('totalValidationTimeMs is non-negative', () => {
    const { diagnostics } = loadComponents(seedDir);
    expect(diagnostics.totalValidationTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('slowestValidationStage is set after loading', () => {
    const { diagnostics } = loadComponents(seedDir);
    expect(diagnostics.slowestValidationStage).not.toBeNull();
  });
});

// ─── Duplicate slug increases duplicateSlugs counter ────────────────────────

describe('loadComponents — duplicateSlugs counter', () => {
  let seedDir: string;

  beforeAll(() => {
    seedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-dupcnt-'));
    function w(rel: string, content: string) {
      const full = path.join(seedDir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    }
    // Two components with same slug
    w('components/mechanical/part-a.json',
      JSON.stringify({ ...validComponent('dup-slug') as object, slug: 'dup-slug' }));
    w('components/electrical/part-b.json',
      JSON.stringify({ ...validComponent('dup-slug-2') as object, slug: 'dup-slug' }));
    w('templates/dup-slug@1.0.0.dsl', `// v1.0.0\nbox({{width}},1,1);\n`);
  });
  afterAll(() => { fs.rmSync(seedDir, { recursive: true, force: true }); });

  it('duplicateSlugs is 1 after detecting one duplicate', () => {
    const { diagnostics } = loadComponents(seedDir);
    expect(diagnostics.duplicateSlugs).toBe(1);
  });
});

// ─── Pipeline: custom validator injected into loader ─────────────────────────

describe('loadComponents — custom validator pipeline', () => {
  let seedDir: string;

  beforeAll(() => {
    seedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-custpipe-'));
    const slug = 'pipeline-test';
    const v = '1.0.0';
    const d = path.join(seedDir, 'components', 'mechanical');
    const t = path.join(seedDir, 'templates');
    fs.mkdirSync(d, { recursive: true });
    fs.mkdirSync(t, { recursive: true });
    fs.writeFileSync(path.join(d, `${slug}.json`), JSON.stringify(validComponent(slug, v)), 'utf8');
    fs.writeFileSync(path.join(t, `${slug}@${v}.dsl`), `// v${v}\nbox({{width}},1,1);\n`, 'utf8');
  });
  afterAll(() => { fs.rmSync(seedDir, { recursive: true, force: true }); });

  it('custom validator is called for each component', async () => {
    const { DEFAULT_VALIDATORS } = await import('../validators/pipeline.js');
    const seen: string[] = [];
    const customValidator = {
      name: 'test-custom',
      validate: (c: { slug: string }, _fp: string) => { seen.push(c.slug); return []; },
    };
    loadComponents(seedDir, [...DEFAULT_VALIDATORS, customValidator]);
    expect(seen).toContain('pipeline-test');
  });

  it('custom validator errors prevent component from loading', async () => {
    const { DEFAULT_VALIDATORS } = await import('../validators/pipeline.js');
    const blockingValidator = {
      name: 'blocker',
      validate: (_c: unknown, fp: string) => [{
        filePath: fp, module: 'blocker', severity: 'error' as const,
        message: 'blocked by custom validator',
      }],
    };
    const { registry, diagnostics } = loadComponents(seedDir, [...DEFAULT_VALIDATORS, blockingValidator]);
    expect(registry.all).toHaveLength(0);
    expect(diagnostics.errors.some(e => e.message === 'blocked by custom validator')).toBe(true);
  });
});
