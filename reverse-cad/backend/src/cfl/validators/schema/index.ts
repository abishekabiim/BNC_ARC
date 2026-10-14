import type { ValidationError } from '../../errors';
import { INDUSTRY_NAMES } from '../../types';
import { isObj, push, unknownFields, optNullStr } from './helpers';
import { validateComponentTopLevel } from './component';
import { validateParamSchema } from './parameter';
import { validateConstraintSchema } from './constraint';
import { validateDependencySchema } from './dependency';
import { validateFeatureNodeSchema } from './feature-node';
import { validateTemplateRefSchema } from './template';
import { validateMaterialSchema } from './material';
import { validateProcessSchema } from './process';

const INDUSTRY_FIELDS = new Set(['industry', 'priority']);
const EXAMPLE_FIELDS  = new Set(['name', 'params', 'description']);

function validateIndustryTag(v: unknown, i: number, e: ValidationError[], fp: string): void {
  const p = `industries[${i}]`;
  if (!isObj(v)) { push(e, fp, p, `${p} must be an object`); return; }
  unknownFields(v, INDUSTRY_FIELDS, p, e, fp);
  if (!INDUSTRY_NAMES.includes(v.industry as typeof INDUSTRY_NAMES[number]))
    push(e, fp, `${p}.industry`,
      `Invalid industry '${v.industry}'. Must be one of: ${INDUSTRY_NAMES.join(', ')}`);
  if (v.priority !== 1 && v.priority !== 2)
    push(e, fp, `${p}.priority`, `'${p}.priority' must be 1 or 2`);
}

function validateExample(v: unknown, i: number, e: ValidationError[], fp: string): void {
  const p = `examples[${i}]`;
  if (!isObj(v)) { push(e, fp, p, `${p} must be an object`); return; }
  unknownFields(v, EXAMPLE_FIELDS, p, e, fp);
  if (typeof v.name !== 'string' || !v.name.trim())
    push(e, fp, `${p}.name`, `'${p}.name' must be a non-empty string`);
  if (typeof v.params !== 'object' || v.params === null || Array.isArray(v.params))
    push(e, fp, `${p}.params`, `'${p}.params' must be an object`);
  optNullStr(v, 'description', p, e, fp);
}

export function validateSchema(data: unknown, filePath: string): ValidationError[] {
  const e: ValidationError[] = [];

  if (!validateComponentTopLevel(data, filePath, e)) return e;

  // At this point data is an object — safe to cast
  const d = data as Record<string, unknown>;

  if (!Array.isArray(d.industries))
    push(e, filePath, 'root.industries', "'industries' must be an array");
  else (d.industries as unknown[]).forEach((t, i) => validateIndustryTag(t, i, e, filePath));

  if (!Array.isArray(d.params))
    push(e, filePath, 'root.params', "'params' must be an array");
  else (d.params as unknown[]).forEach((p, i) => validateParamSchema(p, i, e, filePath));

  if (!Array.isArray(d.constraints))
    push(e, filePath, 'root.constraints', "'constraints' must be an array");
  else (d.constraints as unknown[]).forEach((c, i) => validateConstraintSchema(c, i, e, filePath));

  validateDependencySchema(d.dependencies, e, filePath);

  if (!Array.isArray(d.processes))
    push(e, filePath, 'root.processes', "'processes' must be an array");
  else (d.processes as unknown[]).forEach((p, i) => validateProcessSchema(p, i, e, filePath));

  if (!Array.isArray(d.materials))
    push(e, filePath, 'root.materials', "'materials' must be an array");
  else (d.materials as unknown[]).forEach((m, i) => validateMaterialSchema(m, i, e, filePath));

  if (!Array.isArray(d.feature_nodes))
    push(e, filePath, 'root.feature_nodes', "'feature_nodes' must be an array");
  else (d.feature_nodes as unknown[]).forEach((n, i) => validateFeatureNodeSchema(n, i, e, filePath));

  validateTemplateRefSchema(d.template, e, filePath);

  if (!Array.isArray(d.examples))
    push(e, filePath, 'root.examples', "'examples' must be an array");
  else (d.examples as unknown[]).forEach((ex, i) => validateExample(ex, i, e, filePath));

  if (!Array.isArray(d.engineering_notes) ||
      !(d.engineering_notes as unknown[]).every(n => typeof n === 'string'))
    push(e, filePath, 'root.engineering_notes', "'engineering_notes' must be a string array");

  return e;
}

// Re-export sub-validators for direct use by other modules
export {
  validateComponentTopLevel,
  validateParamSchema,
  validateConstraintSchema,
  validateDependencySchema,
  validateFeatureNodeSchema,
  validateTemplateRefSchema,
  validateMaterialSchema,
  validateProcessSchema,
};
