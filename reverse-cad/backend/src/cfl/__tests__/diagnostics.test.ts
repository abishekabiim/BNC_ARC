import { describe, it, expect } from 'vitest';
import { DiagnosticsCollector, formatDiagnostics } from '../diagnostics';
import type { ComponentLoadResult } from '../diagnostics';

function buildCollector(overrides?: {
  results?: ComponentLoadResult[];
  slugs?: number;
  stages?: Array<[string, number]>;
  sizes?: Array<[string, number]>;
}): DiagnosticsCollector {
  const dc = new DiagnosticsCollector();
  for (const r of overrides?.results ?? []) dc.addComponentResult(r);
  for (let i = 0; i < (overrides?.slugs ?? 0); i++) dc.recordDuplicateSlug();
  for (const [stage, ms] of overrides?.stages ?? []) dc.recordStage(stage, ms);
  for (const [slug, n] of overrides?.sizes ?? []) dc.recordComponentSize(slug, n);
  return dc;
}

function loaded(slug: string): ComponentLoadResult {
  return { filePath: `/seed/${slug}.json`, slug, status: 'loaded', errors: [], warnings: [] };
}
function failed(slug: string, msg = 'bad'): ComponentLoadResult {
  return { filePath: `/seed/${slug}.json`, slug, status: 'failed',
           errors: [{ filePath: `/seed/${slug}.json`, module: 'schema', severity: 'error', message: msg }],
           warnings: [] };
}

// ─── Core fields ─────────────────────────────────────────────────────────────

describe('DiagnosticsCollector — core fields', () => {
  it('componentsLoaded counts loaded results', () => {
    const dc = buildCollector({ results: [loaded('a'), loaded('b'), failed('c')] });
    const d = dc.build(3, 2, 0, 0, 0, 0);
    expect(d.componentsLoaded).toBe(2);
    expect(d.componentsFailed).toBe(1);
  });

  it('filesDiscovered is passed through', () => {
    const dc = buildCollector();
    expect(dc.build(7, 5, 0, 3, 2, 1).filesDiscovered).toBe(7);
  });

  it('templatesLoaded is passed through', () => {
    const dc = buildCollector();
    expect(dc.build(5, 4, 0, 0, 0, 0).templatesLoaded).toBe(4);
  });

  it('durationMs is non-negative', () => {
    const dc = buildCollector();
    expect(dc.build(0, 0, 0, 0, 0, 0).durationMs).toBeGreaterThanOrEqual(0);
  });

  it('startedAt and completedAt are ISO strings', () => {
    const dc = buildCollector();
    const d = dc.build(0, 0, 0, 0, 0, 0);
    expect(() => new Date(d.startedAt)).not.toThrow();
    expect(() => new Date(d.completedAt)).not.toThrow();
  });

  it('componentResults contains all results', () => {
    const dc = buildCollector({ results: [loaded('a'), failed('b')] });
    expect(dc.build(2, 1, 0, 0, 0, 0).componentResults).toHaveLength(2);
  });
});

// ─── Extended: duplicate tracking ────────────────────────────────────────────

describe('DiagnosticsCollector — duplicate tracking', () => {
  it('duplicateSlugs counts recordDuplicateSlug() calls', () => {
    const dc = buildCollector({ slugs: 3 });
    expect(dc.build(5, 2, 0, 0, 0, 0).duplicateSlugs).toBe(3);
  });

  it('duplicateSlugs is 0 by default', () => {
    const dc = buildCollector();
    expect(dc.build(0, 0, 0, 0, 0, 0).duplicateSlugs).toBe(0);
  });

  it('duplicateTemplates is passed through to build()', () => {
    const dc = buildCollector();
    expect(dc.build(5, 5, 2, 0, 0, 0).duplicateTemplates).toBe(2);
  });

  it('duplicateParams is counted via DUPLICATE_PARAM error code', () => {
    const dc = new DiagnosticsCollector();
    dc.addComponentResult({
      filePath: '/f.json', slug: 'x', status: 'failed',
      errors: [
        { filePath: '/f.json', module: 'semantic', severity: 'error', code: 'DUPLICATE_PARAM', message: "Duplicate param_name 'width'" },
        { filePath: '/f.json', module: 'semantic', severity: 'error', code: 'DUPLICATE_PARAM', message: "Duplicate param_name 'height'" },
      ],
      warnings: [],
    });
    const d = dc.build(1, 0, 0, 0, 0, 0);
    expect(d.duplicateParams).toBe(2);
  });

  it('duplicateFeatureNodes is counted via DUPLICATE_NODE_ID error code', () => {
    const dc = new DiagnosticsCollector();
    dc.addComponentResult({
      filePath: '/f.json', slug: 'x', status: 'failed',
      errors: [
        { filePath: '/f.json', module: 'semantic', severity: 'error', code: 'DUPLICATE_NODE_ID', message: "Duplicate node_id 'body'" },
      ],
      warnings: [],
    });
    const d = dc.build(1, 0, 0, 0, 0, 0);
    expect(d.duplicateFeatureNodes).toBe(1);
  });
});

// ─── Extended: stage timings ──────────────────────────────────────────────────

describe('DiagnosticsCollector — stage timings', () => {
  it('totalValidationTimeMs sums all stage times', () => {
    const dc = buildCollector({ stages: [['schema', 10], ['semantic', 20], ['version', 5]] });
    const d = dc.build(0, 0, 0, 0, 0, 0);
    expect(d.totalValidationTimeMs).toBe(35);
  });

  it('averageValidationTimeMs is 0 when no results', () => {
    const dc = buildCollector({ stages: [['schema', 10]] });
    expect(dc.build(0, 0, 0, 0, 0, 0).averageValidationTimeMs).toBe(0);
  });

  it('averageValidationTimeMs divides by result count', () => {
    const dc = buildCollector({
      results: [loaded('a'), loaded('b')],
      stages: [['schema', 10], ['semantic', 30]],
    });
    const d = dc.build(2, 2, 0, 0, 0, 0);
    expect(d.averageValidationTimeMs).toBe(20);  // 40ms / 2 components
  });

  it('slowestValidationStage picks the stage with max time', () => {
    const dc = buildCollector({ stages: [['schema', 5], ['semantic', 50], ['version', 2]] });
    const d = dc.build(0, 0, 0, 0, 0, 0);
    expect(d.slowestValidationStage?.stage).toBe('semantic');
    expect(d.slowestValidationStage?.durationMs).toBe(50);
  });

  it('slowestValidationStage is null when no stages recorded', () => {
    const dc = buildCollector();
    expect(dc.build(0, 0, 0, 0, 0, 0).slowestValidationStage).toBeNull();
  });

  it('recordStage accumulates time across multiple calls to same stage', () => {
    const dc = new DiagnosticsCollector();
    dc.recordStage('schema', 5);
    dc.recordStage('schema', 10);
    const d = dc.build(0, 0, 0, 0, 0, 0);
    expect(d.slowestValidationStage?.durationMs).toBe(15);
  });
});

// ─── Extended: largest component ─────────────────────────────────────────────

describe('DiagnosticsCollector — largestComponent', () => {
  it('largestComponent is null when no sizes recorded', () => {
    expect(buildCollector().build(0, 0, 0, 0, 0, 0).largestComponent).toBeNull();
  });

  it('largestComponent is the one with most params', () => {
    const dc = buildCollector({ sizes: [['small', 3], ['big', 15], ['medium', 8]] });
    expect(dc.build(0, 0, 0, 0, 0, 0).largestComponent?.slug).toBe('big');
  });

  it('largestComponent updates when a bigger component is recorded', () => {
    const dc = new DiagnosticsCollector();
    dc.recordComponentSize('a', 5);
    dc.recordComponentSize('b', 20);
    dc.recordComponentSize('c', 10);
    expect(dc.build(0, 0, 0, 0, 0, 0).largestComponent?.slug).toBe('b');
    expect(dc.build(0, 0, 0, 0, 0, 0).largestComponent?.paramCount).toBe(20);
  });
});

// ─── Extended: memory usage ───────────────────────────────────────────────────

describe('DiagnosticsCollector — memoryUsageMb', () => {
  it('memoryUsageMb is a positive number', () => {
    const d = buildCollector().build(0, 0, 0, 0, 0, 0);
    expect(d.memoryUsageMb).toBeGreaterThan(0);
    expect(typeof d.memoryUsageMb).toBe('number');
  });
});

// ─── formatDiagnostics — extended fields ─────────────────────────────────────

describe('formatDiagnostics — extended fields included', () => {
  it('includes duplicate slug count in output', () => {
    const dc = buildCollector({ slugs: 2 });
    const report = formatDiagnostics(dc.build(5, 3, 0, 0, 0, 0));
    expect(report).toContain('Duplicate slugs: 2');
  });

  it('includes duplicate template count in output', () => {
    const dc = buildCollector();
    const report = formatDiagnostics(dc.build(5, 5, 3, 0, 0, 0));
    expect(report).toContain('Duplicate templates: 3');
  });

  it('includes slowest stage name in output', () => {
    const dc = buildCollector({ stages: [['schema', 5], ['semantic', 100]] });
    const report = formatDiagnostics(dc.build(0, 0, 0, 0, 0, 0));
    expect(report).toContain("'semantic'");
  });

  it('includes largest component slug in output', () => {
    const dc = buildCollector({ sizes: [['my-big-part', 20]] });
    const report = formatDiagnostics(dc.build(0, 0, 0, 0, 0, 0));
    expect(report).toContain("'my-big-part'");
  });

  it('includes memory usage in output', () => {
    const dc = buildCollector();
    const report = formatDiagnostics(dc.build(0, 0, 0, 0, 0, 0));
    expect(report).toContain('Memory (heap)');
  });

  it('includes performance section', () => {
    const dc = buildCollector();
    const report = formatDiagnostics(dc.build(0, 0, 0, 0, 0, 0));
    expect(report).toContain('Performance');
  });
});
