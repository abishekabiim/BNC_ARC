import type { ValidationError } from '../../errors';
import { CONSTRAINT_TYPES, SEVERITIES } from '../../types';
import { isObj, isStrA, push, unknownFields, reqStr, optNullStr } from './helpers';

const CONSTRAINT_FIELDS = new Set([
  'params_involved', 'constraint_type', 'expression', 'severity',
  'failure_condition', 'repair_suggestion', 'standard_ref',
]);

export function validateConstraintSchema(v: unknown, i: number, e: ValidationError[], fp: string): void {
  const p = `constraints[${i}]`;
  if (!isObj(v)) { push(e, fp, p, `${p} must be an object`); return; }
  unknownFields(v, CONSTRAINT_FIELDS, p, e, fp);
  if (!isStrA(v.params_involved))
    push(e, fp, `${p}.params_involved`, `'${p}.params_involved' must be a string array`);
  if (!CONSTRAINT_TYPES.includes(v.constraint_type as typeof CONSTRAINT_TYPES[number]))
    push(e, fp, `${p}.constraint_type`, `Invalid constraint_type '${v.constraint_type}'`);
  reqStr(v, 'expression', p, e, fp);
  if (!SEVERITIES.includes(v.severity as typeof SEVERITIES[number]))
    push(e, fp, `${p}.severity`, `Invalid severity '${v.severity}'. Must be 'critical' or 'warning'`);
  reqStr(v, 'failure_condition', p, e, fp);
  reqStr(v, 'repair_suggestion', p, e, fp);
  optNullStr(v, 'standard_ref', p, e, fp);
}
