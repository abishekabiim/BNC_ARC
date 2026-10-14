import type { ValidationError } from '../../errors';
import { isObj, isStrA, push, unknownFields, reqNum, reqStr, optNullNum, optNullStr } from './helpers';

const DEP_FIELDS = new Set([
  'parent_type', 'parent_min_area_mm2', 'parent_min_diameter_mm', 'parent_material_family',
  'requires_feature', 'conflicts_with', 'count_default', 'count_max', 'placement_rule',
]);

export function validateDependencySchema(v: unknown, e: ValidationError[], fp: string): void {
  const p = 'dependencies';
  if (!isObj(v)) { push(e, fp, p, `${p} must be an object`); return; }
  unknownFields(v, DEP_FIELDS, p, e, fp);
  optNullStr(v, 'parent_type', p, e, fp);
  optNullNum(v, 'parent_min_area_mm2', p, e, fp);
  optNullNum(v, 'parent_min_diameter_mm', p, e, fp);
  optNullStr(v, 'parent_material_family', p, e, fp);
  optNullStr(v, 'requires_feature', p, e, fp);
  if (!isStrA(v.conflicts_with))
    push(e, fp, `${p}.conflicts_with`, `'${p}.conflicts_with' must be a string array`);
  reqNum(v, 'count_default', p, e, fp);
  reqNum(v, 'count_max', p, e, fp);
  reqStr(v, 'placement_rule', p, e, fp);
}
