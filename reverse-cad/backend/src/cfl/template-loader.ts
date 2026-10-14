import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { ValidationError } from './errors';
import type { SeedComponent, TemplateContent } from './types';
// extractIdentifiers now lives in the DSL layer (OI-005 resolved).
import { extractIdentifiers } from '../dsl/expressions';

// ─── Placeholder extraction ────────────────────────────────────────────────────
// Extract {{...}} placeholder bodies from a DSL template.

const PLACEHOLDER_RE = /\{\{([^}]+)\}\}/g;

// Functions that are valid inside {{...}} expressions and are not param names.
const ALLOWED_EXPR_FUNCS = new Set([
  'floor', 'ceil', 'round', 'abs', 'min', 'max', 'sqrt',
]);

export function extractPlaceholders(content: string): string[] {
  const bodies: string[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(PLACEHOLDER_RE.source, 'g');
  while ((m = re.exec(content)) !== null) bodies.push(m[1]!.trim());
  return bodies;
}

// ─── Public loader ─────────────────────────────────────────────────────────────

export interface TemplateLoadResult {
  template: TemplateContent | null;
  errors: ValidationError[];
}

export function loadTemplate(
  component: SeedComponent,
  seedDir: string,
  filePath: string,
): TemplateLoadResult {
  const errors: ValidationError[] = [];
  const ref = component.template;
  const paramNames = new Set(component.params.map(p => p.param_name));

  // ── Verify expected slug format ──────────────────────────────────────────────
  const expectedSlug = `${component.slug}@${ref.version}`;
  if (ref.slug !== expectedSlug)
    errors.push({
      filePath, componentSlug: component.slug,
      module: 'template-loader', severity: 'error', field: 'template.slug',
      message: `template.slug '${ref.slug}' must be '${expectedSlug}'`,
    });

  // ── Locate file ───────────────────────────────────────────────────────────────
  const templatePath = path.join(seedDir, 'templates', ref.content_file);
  if (!fs.existsSync(templatePath)) {
    errors.push({
      filePath, componentSlug: component.slug,
      module: 'template-loader', severity: 'error', field: 'template.content_file',
      message: `Template file not found: ${templatePath}`,
    });
    return { template: null, errors };
  }

  // ── Read content ──────────────────────────────────────────────────────────────
  let content: string;
  try {
    content = fs.readFileSync(templatePath, 'utf8');
  } catch (err) {
    errors.push({
      filePath, componentSlug: component.slug,
      module: 'template-loader', severity: 'error',
      message: `Cannot read template file: ${(err as Error).message}`,
    });
    return { template: null, errors };
  }

  // ── Verify version in slug appears in content (comment check) ─────────────────
  // Warn if the version comment line is missing — template may be stale.
  if (!content.includes(ref.version))
    errors.push({
      filePath, componentSlug: component.slug,
      module: 'template-loader', severity: 'warning', field: 'template.content_file',
      message: `Template file '${ref.content_file}' does not contain version '${ref.version}' — may be stale`,
    });

  // ── Extract and validate placeholders ─────────────────────────────────────────
  const placeholders = extractPlaceholders(content);

  // Collect all variable references inside placeholders
  const referencedVars = new Set<string>();
  for (const ph of placeholders) {
    for (const ident of extractIdentifiers(ph)) {
      if (!ALLOWED_EXPR_FUNCS.has(ident)) referencedVars.add(ident);
    }
  }

  // Unknown placeholders (variables not in paramNames)
  for (const varName of referencedVars) {
    if (!paramNames.has(varName))
      errors.push({
        filePath, componentSlug: component.slug,
        module: 'template-loader', severity: 'error', field: 'template.content_file',
        message: `Template placeholder '{{...}}' references unknown variable '${varName}' — not a declared param`,
      });
  }

  // param_refs declared but never used in template
  for (const ref_param of ref.param_refs) {
    if (!referencedVars.has(ref_param))
      errors.push({
        filePath, componentSlug: component.slug,
        module: 'template-loader', severity: 'warning', field: 'template.param_refs',
        message: `param_ref '${ref_param}' is declared but not referenced in the template content`,
      });
  }

  // ── Compute SHA-256 ───────────────────────────────────────────────────────────
  const contentHash = crypto.createHash('sha256').update(content, 'utf8').digest('hex');

  return {
    template: {
      slug: ref.slug,
      version: ref.version,
      content,
      contentHash,
      paramRefs: ref.param_refs,
      filePath: templatePath,
    },
    errors,
  };
}
