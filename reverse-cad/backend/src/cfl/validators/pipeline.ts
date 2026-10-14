import type { ValidationError } from '../errors';
import type { SeedComponent } from '../types';
import { validateSchema } from './schema';
import { validateSemantic } from './semantic';
import { validateVersion } from './version';
import { validateDependency } from './dependency';
import { validateConstraintSyntax } from './constraint-syntax';
import { validateRelationships } from './relationships';
import { validateEngineering } from './engineering';

// ─── Validator plugin interface ────────────────────────────────────────────────

export interface ComponentValidator {
  /** Unique name used for stage tracking and diagnostics */
  readonly name: string;
  /** When true: if this validator produces severity:'error', subsequent validators are skipped */
  readonly isGate?: boolean;
  validate(component: SeedComponent, filePath: string): ValidationError[];
}

// ─── Canonical validator instances ────────────────────────────────────────────

export const schemaValidator: ComponentValidator = {
  name: 'schema',
  isGate: true,
  validate: validateSchema,
};

export const versionValidator: ComponentValidator = {
  name: 'version',
  validate: validateVersion,
};

export const semanticValidator: ComponentValidator = {
  name: 'semantic',
  validate: validateSemantic,
};

export const dependencyValidator: ComponentValidator = {
  name: 'dependency',
  validate: validateDependency,
};

export const constraintValidator: ComponentValidator = {
  name: 'constraint-syntax',
  validate: validateConstraintSyntax,
};

export const relationshipValidator: ComponentValidator = {
  name: 'relationships',
  validate: validateRelationships,
};

export const engineeringValidator: ComponentValidator = {
  name: 'engineering',
  validate: validateEngineering,
};

// ─── Default pipeline ──────────────────────────────────────────────────────────
// Add new validators here — loader.ts does not need to change.

export const DEFAULT_VALIDATORS: readonly ComponentValidator[] = Object.freeze([
  schemaValidator,    // gate — stops pipeline on schema errors
  versionValidator,
  semanticValidator,
  dependencyValidator,
  constraintValidator,
  relationshipValidator,
  engineeringValidator,
]);

// ─── Pipeline runner ───────────────────────────────────────────────────────────

/**
 * Run a validator pipeline against a single component.
 * - Never halts on the first error within a validator (all validators return their full list).
 * - Gate validators (isGate: true) halt the pipeline when they produce severity:'error' results.
 * - stageTimes (optional) is populated with accumulated ms per validator name.
 */
export function runValidatorPipeline(
  component: SeedComponent,
  filePath: string,
  validators: readonly ComponentValidator[] = DEFAULT_VALIDATORS,
  stageTimes?: Map<string, number>,
): ValidationError[] {
  const all: ValidationError[] = [];
  for (const v of validators) {
    const t0 = Date.now();
    const errors = v.validate(component, filePath);
    if (stageTimes) {
      stageTimes.set(v.name, (stageTimes.get(v.name) ?? 0) + (Date.now() - t0));
    }
    all.push(...errors);
    if (v.isGate && errors.some(e => e.severity === 'error')) break;
  }
  return all;
}
