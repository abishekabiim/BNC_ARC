import type { ValidationError } from '../../errors';
import { PARAM_TYPES, PARAM_UNITS } from '../../types';
import { isObj, isStrA, push, unknownFields, reqStr, reqBool, reqNum, optNullNum } from './helpers';

const PARAM_FIELDS = new Set([
  'param_name', 'param_type', 'unit', 'default_value', 'min_value', 'max_value',
  'enum_options', 'description', 'is_required', 'affects_mfg', 'affects_strength', 'display_order',
]);

export function validateParamSchema(v: unknown, i: number, e: ValidationError[], fp: string): void {
  const p = `params[${i}]`;
  if (!isObj(v)) { push(e, fp, p, `${p} must be an object`); return; }
  unknownFields(v, PARAM_FIELDS, p, e, fp);
  reqStr(v, 'param_name', p, e, fp);
  if (!PARAM_TYPES.includes(v.param_type as typeof PARAM_TYPES[number]))
    push(e, fp, `${p}.param_type`, `Invalid param_type '${v.param_type}'. Must be one of: ${PARAM_TYPES.join(', ')}`);
  if (v.unit !== undefined && v.unit !== null && !PARAM_UNITS.includes(v.unit as typeof PARAM_UNITS[number]))
    push(e, fp, `${p}.unit`, `Invalid unit '${v.unit}'. Must be one of: ${PARAM_UNITS.join(', ')}`);
  if (v.default_value === undefined || v.default_value === null)
    push(e, fp, `${p}.default_value`, `'${p}.default_value' is required`);
  optNullNum(v, 'min_value', p, e, fp);
  optNullNum(v, 'max_value', p, e, fp);
  if (v.enum_options !== undefined && !isStrA(v.enum_options))
    push(e, fp, `${p}.enum_options`, `'${p}.enum_options' must be a string array`);
  reqStr(v, 'description', p, e, fp);
  reqBool(v, 'is_required', p, e, fp);
  reqBool(v, 'affects_mfg', p, e, fp);
  reqBool(v, 'affects_strength', p, e, fp);
  reqNum(v, 'display_order', p, e, fp);
}
