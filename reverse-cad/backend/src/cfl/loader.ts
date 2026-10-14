import path from 'path';
import { scanComponentFiles } from './scanner';
import { parseJsonFile } from './parser';
import { loadTemplate } from './template-loader';
import { buildRegistry } from './registry';
import { DiagnosticsCollector } from './diagnostics';
import { DEFAULT_VALIDATORS, runValidatorPipeline } from './validators/pipeline';
import type { ComponentValidator } from './validators/pipeline';
import type { SeedComponent, ComponentDefinition } from './types';
import type { ValidationError } from './errors';
import type { ComponentRegistry } from './registry';
import type { LoaderDiagnostics } from './diagnostics';

export interface LoadResult {
  registry: ComponentRegistry;
  diagnostics: LoaderDiagnostics;
}

// ─── Main pipeline ─────────────────────────────────────────────────────────────
// seed/cfl/
//   components/**/*.json  → scan → parse → validate pipeline → load template
//   templates/*.dsl       ↑──────────────────────────────────────────────────────
//
// Never halts on the first component error. Every component is attempted.
// A component enters the registry only if it has zero 'error' severity issues.

export function loadComponents(
  seedDir: string,
  validators: readonly ComponentValidator[] = DEFAULT_VALIDATORS,
): LoadResult {
  const dc = new DiagnosticsCollector();
  const definitions: ComponentDefinition[] = [];

  // ── Stage 1: scan ────────────────────────────────────────────────────────────

  const { files, errors: scanErrors } = scanComponentFiles(seedDir);
  dc.addAll(scanErrors);

  // ── Stage 2: parse all files ──────────────────────────────────────────────────

  interface Parsed { filePath: string; data: SeedComponent }
  const parsed: Parsed[] = [];
  const slugToFile = new Map<string, string>();

  for (const filePath of files) {
    const pr = parseJsonFile(filePath);

    if (pr.errors.some(e => e.severity === 'error')) {
      dc.addComponentResult({
        filePath,
        status: 'failed',
        errors:   pr.errors.filter(e => e.severity === 'error'),
        warnings: pr.errors.filter(e => e.severity === 'warning'),
      });
      continue;
    }

    // Cross-file duplicate slug detection
    const slug = typeof (pr.data as Record<string, unknown>)?.slug === 'string'
      ? ((pr.data as Record<string, unknown>).slug as string)
      : undefined;

    if (slug) {
      const existing = slugToFile.get(slug);
      if (existing) {
        const dupError: ValidationError = {
          filePath,
          module: 'loader',
          severity: 'error',
          message: `Duplicate slug '${slug}' — also defined in ${existing}`,
        };
        dc.addComponentResult({ filePath, slug, status: 'failed', errors: [dupError], warnings: [] });
        dc.recordDuplicateSlug();
        continue;
      }
      slugToFile.set(slug, filePath);
    }

    parsed.push({ filePath, data: pr.data as SeedComponent });
  }

  // ── Stage 3: validate each component via the pluggable pipeline ───────────────

  for (const { filePath, data } of parsed) {
    const component = data as SeedComponent;
    const stageTimes = new Map<string, number>();

    const allErrors = runValidatorPipeline(component, filePath, validators, stageTimes);

    // Record stage timings and component size
    for (const [stage, dt] of stageTimes) dc.recordStage(stage, dt);
    dc.recordComponentSize(component.slug, component.params.length);

    // If schema gate fired, skip template loading.
    // The gate stops the pipeline, so schema errors mean the component shape is unknown.
    const schemaHalted = allErrors.some(e => e.module === 'schema' && e.severity === 'error');

    if (schemaHalted) {
      dc.addComponentResult({
        filePath,
        slug: typeof component.slug === 'string' ? component.slug : undefined,
        status: 'failed',
        errors:   allErrors.filter(e => e.severity === 'error'),
        warnings: allErrors.filter(e => e.severity === 'warning'),
      });
      continue;
    }

    // Load DSL template
    const templateResult = loadTemplate(component, seedDir, filePath);
    allErrors.push(...templateResult.errors);

    const errors   = allErrors.filter(e => e.severity === 'error');
    const warnings = allErrors.filter(e => e.severity === 'warning');

    dc.addComponentResult({
      filePath,
      slug: component.slug,
      status: errors.length === 0 ? 'loaded' : 'failed',
      errors,
      warnings,
    });

    if (errors.length === 0 && templateResult.template) {
      definitions.push({
        filePath,
        component: Object.freeze(component),
        template:  Object.freeze(templateResult.template),
        loadedAt:  new Date().toISOString(),
      });
    }
  }

  // ── Stage 4: build registry + diagnostics ─────────────────────────────────────

  const registry = buildRegistry(definitions);

  const totalParams       = definitions.reduce((n, d) => n + d.component.params.length,        0);
  const totalConstraints  = definitions.reduce((n, d) => n + d.component.constraints.length,   0);
  const totalFeatureNodes = definitions.reduce((n, d) => n + d.component.feature_nodes.length, 0);

  // Count duplicate templates by contentHash and emit a stable-coded warning per duplicate.
  const hashToSlug = new Map<string, string>();
  let duplicateTemplates = 0;
  for (const def of definitions) {
    const existing = hashToSlug.get(def.template.contentHash);
    if (existing !== undefined) {
      duplicateTemplates++;
      dc.add({
        filePath: def.filePath,
        componentSlug: def.component.slug,
        module: 'loader',
        severity: 'warning',
        code: 'DUPLICATE_TEMPLATE',
        message: `Template content is identical to '${existing}' (same contentHash)`,
      });
    } else {
      hashToSlug.set(def.template.contentHash, def.component.slug);
    }
  }

  return {
    registry,
    diagnostics: dc.build(
      files.length,
      definitions.length,
      duplicateTemplates,
      totalParams,
      totalConstraints,
      totalFeatureNodes,
    ),
  };
}

// Convenience: load from the standard seed location relative to a base directory.
export function loadFromSeedDir(backendRoot: string): LoadResult {
  const seedDir = path.join(backendRoot, 'seed', 'cfl');
  return loadComponents(seedDir);
}
