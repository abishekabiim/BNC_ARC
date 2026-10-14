import type { ValidationError } from '../errors';
import type { SeedComponent } from '../types';

// Strict semver: digits only, no pre-release or build metadata.
const SEMVER_RE = /^\d+\.\d+\.\d+$/;

export function isValidSemver(v: string): boolean {
  return SEMVER_RE.test(v);
}

export function validateVersion(c: SeedComponent, filePath: string): ValidationError[] {
  const e: ValidationError[] = [];

  if (!isValidSemver(c.version))
    e.push({
      filePath,
      componentSlug: c.slug,
      module: 'version',
      severity: 'error',
      field: 'root.version',
      message: `Invalid version '${c.version}'. Must be MAJOR.MINOR.PATCH (e.g. 1.0.0, 2.3.14). Got: '${c.version}'`,
    });

  if (!isValidSemver(c.template.version))
    e.push({
      filePath,
      componentSlug: c.slug,
      module: 'version',
      severity: 'error',
      field: 'template.version',
      message: `Invalid template version '${c.template.version}'. Must be MAJOR.MINOR.PATCH`,
    });

  if (isValidSemver(c.version) && isValidSemver(c.template.version) &&
      c.version !== c.template.version)
    e.push({
      filePath,
      componentSlug: c.slug,
      module: 'version',
      severity: 'error',
      field: 'template.version',
      message: `Template version '${c.template.version}' does not match component version '${c.version}'. They must be identical.`,
    });

  return e;
}
