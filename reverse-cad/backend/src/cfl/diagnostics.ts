import type { ValidationError } from './errors';

export interface ComponentLoadResult {
  filePath: string;
  slug?: string;
  status: 'loaded' | 'failed';
  errors: ValidationError[];
  warnings: ValidationError[];
}

export interface LoaderDiagnostics {
  // ─── Core timing ─────────────────────────────────────────────────────────────
  startedAt: string;
  completedAt: string;
  durationMs: number;

  // ─── File & component counts ──────────────────────────────────────────────────
  filesDiscovered: number;
  componentsLoaded: number;
  componentsFailed: number;
  templatesLoaded: number;

  // ─── Totals ───────────────────────────────────────────────────────────────────
  totalParams: number;
  totalConstraints: number;
  totalFeatureNodes: number;

  // ─── Issues ───────────────────────────────────────────────────────────────────
  errors: ValidationError[];
  warnings: ValidationError[];
  componentResults: ComponentLoadResult[];

  // ─── Extended metrics ─────────────────────────────────────────────────────────
  duplicateSlugs: number;
  duplicateTemplates: number;
  duplicateParams: number;
  duplicateFeatureNodes: number;
  averageValidationTimeMs: number;
  totalValidationTimeMs: number;
  memoryUsageMb: number;
  largestComponent: { slug: string; paramCount: number } | null;
  slowestValidationStage: { stage: string; durationMs: number } | null;
}

// ─── Diagnostics collector ─────────────────────────────────────────────────────

export class DiagnosticsCollector {
  private readonly startedAt = new Date().toISOString();
  private readonly allErrors: ValidationError[] = [];
  private readonly results: ComponentLoadResult[] = [];
  private dupSlugs = 0;
  private readonly stageTimes = new Map<string, number>();
  private largestComp: { slug: string; paramCount: number } | null = null;

  add(error: ValidationError): void {
    this.allErrors.push(error);
  }

  addAll(errors: ValidationError[]): void {
    this.allErrors.push(...errors);
  }

  addComponentResult(result: ComponentLoadResult): void {
    this.results.push(result);
    for (const e of result.errors)   this.allErrors.push(e);
    for (const w of result.warnings) this.allErrors.push(w);
  }

  recordDuplicateSlug(): void {
    this.dupSlugs++;
  }

  recordStage(stage: string, durationMs: number): void {
    this.stageTimes.set(stage, (this.stageTimes.get(stage) ?? 0) + durationMs);
  }

  recordComponentSize(slug: string, paramCount: number): void {
    if (!this.largestComp || paramCount > this.largestComp.paramCount)
      this.largestComp = { slug, paramCount };
  }

  build(
    filesDiscovered: number,
    templatesLoaded: number,
    duplicateTemplates: number,
    totalParams: number,
    totalConstraints: number,
    totalFeatureNodes: number,
  ): LoaderDiagnostics {
    const completedAt = new Date().toISOString();
    const durationMs  = Date.parse(completedAt) - Date.parse(this.startedAt);
    const errors   = this.allErrors.filter(e => e.severity === 'error');
    const warnings = this.allErrors.filter(e => e.severity === 'warning');

    // Stage timings
    const totalValidationTimeMs = [...this.stageTimes.values()].reduce((a, b) => a + b, 0);
    const numComponents = this.results.length;
    const averageValidationTimeMs = numComponents > 0
      ? totalValidationTimeMs / numComponents
      : 0;

    let slowestStage: { stage: string; durationMs: number } | null = null;
    for (const [stage, dt] of this.stageTimes) {
      if (!slowestStage || dt > slowestStage.durationMs)
        slowestStage = { stage, durationMs: dt };
    }

    // Derive duplicate-param / duplicate-node counts from stable error codes.
    const duplicateParams = this.allErrors.filter(
      e => e.severity === 'error' && e.code === 'DUPLICATE_PARAM',
    ).length;
    const duplicateFeatureNodes = this.allErrors.filter(
      e => e.severity === 'error' && e.code === 'DUPLICATE_NODE_ID',
    ).length;

    // Memory snapshot at report time
    const memoryUsageMb = process.memoryUsage().heapUsed / 1024 / 1024;

    return {
      startedAt: this.startedAt,
      completedAt,
      durationMs,
      filesDiscovered,
      componentsLoaded:   this.results.filter(r => r.status === 'loaded').length,
      componentsFailed:   this.results.filter(r => r.status === 'failed').length,
      templatesLoaded,
      totalParams,
      totalConstraints,
      totalFeatureNodes,
      errors,
      warnings,
      componentResults: [...this.results],
      duplicateSlugs:       this.dupSlugs,
      duplicateTemplates,
      duplicateParams,
      duplicateFeatureNodes,
      averageValidationTimeMs,
      totalValidationTimeMs,
      memoryUsageMb,
      largestComponent:       this.largestComp,
      slowestValidationStage: slowestStage,
    };
  }
}

// ─── Human-readable report ─────────────────────────────────────────────────────

export function formatDiagnostics(d: LoaderDiagnostics): string {
  const lines: string[] = [];
  const ok   = (s: string) => `  ✓ ${s}`;
  const warn = (s: string) => `  ⚠ ${s}`;
  const fail = (s: string) => `  ✗ ${s}`;

  lines.push('CFL Component Loader — Diagnostics');
  lines.push('─'.repeat(50));
  lines.push(`  Started:    ${d.startedAt}`);
  lines.push(`  Completed:  ${d.completedAt}`);
  lines.push(`  Duration:   ${d.durationMs}ms`);
  lines.push('');

  lines.push('Files');
  lines.push(ok(`Discovered: ${d.filesDiscovered} JSON files`));
  lines.push(d.componentsFailed === 0
    ? ok(`Loaded: ${d.componentsLoaded} components`)
    : fail(`Loaded: ${d.componentsLoaded} components (${d.componentsFailed} failed)`));
  lines.push(ok(`Templates:  ${d.templatesLoaded}`));
  lines.push('');

  lines.push('Totals');
  lines.push(ok(`Parameters:    ${d.totalParams}`));
  lines.push(ok(`Constraints:   ${d.totalConstraints}`));
  lines.push(ok(`Feature nodes: ${d.totalFeatureNodes}`));
  lines.push('');

  lines.push('Duplicates');
  lines.push(d.duplicateSlugs       > 0 ? fail(`Duplicate slugs: ${d.duplicateSlugs}`)          : ok(`Duplicate slugs: 0`));
  lines.push(d.duplicateTemplates   > 0 ? warn(`Duplicate templates: ${d.duplicateTemplates}`)   : ok(`Duplicate templates: 0`));
  lines.push(d.duplicateParams      > 0 ? fail(`Duplicate params: ${d.duplicateParams}`)         : ok(`Duplicate params: 0`));
  lines.push(d.duplicateFeatureNodes > 0 ? fail(`Duplicate feature nodes: ${d.duplicateFeatureNodes}`) : ok(`Duplicate feature nodes: 0`));
  lines.push('');

  lines.push('Performance');
  lines.push(ok(`Total validation time: ${d.totalValidationTimeMs.toFixed(1)}ms`));
  lines.push(ok(`Avg per component:     ${d.averageValidationTimeMs.toFixed(2)}ms`));
  lines.push(ok(`Memory (heap):         ${d.memoryUsageMb.toFixed(1)} MB`));
  if (d.slowestValidationStage)
    lines.push(ok(`Slowest stage: '${d.slowestValidationStage.stage}' (${d.slowestValidationStage.durationMs}ms total)`));
  if (d.largestComponent)
    lines.push(ok(`Largest component: '${d.largestComponent.slug}' (${d.largestComponent.paramCount} params)`));
  lines.push('');

  if (d.errors.length > 0) {
    lines.push(`Errors (${d.errors.length})`);
    for (const e of d.errors) {
      const loc = e.componentSlug ? ` [${e.componentSlug}]` : '';
      lines.push(fail(`[${e.module}]${loc} ${e.message}`));
    }
    lines.push('');
  }

  if (d.warnings.length > 0) {
    lines.push(`Warnings (${d.warnings.length})`);
    for (const w of d.warnings) {
      const loc = w.componentSlug ? ` [${w.componentSlug}]` : '';
      lines.push(warn(`[${w.module}]${loc} ${w.message}`));
    }
    lines.push('');
  }

  if (d.errors.length === 0 && d.warnings.length === 0)
    lines.push(ok('No issues found'));

  return lines.join('\n');
}
