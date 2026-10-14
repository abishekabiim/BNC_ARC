import type { ValidationError } from '../../errors';
import { isObj, push, unknownFields, reqStr, optNullNum, optNullStr } from './helpers';

const MATERIAL_FIELDS = new Set(['material_family', 'wall_thickness_min_mm', 'wall_thickness_max_mm', 'notes']);

export function validateMaterialSchema(v: unknown, i: number, e: ValidationError[], fp: string): void {
  const p = `materials[${i}]`;
  if (!isObj(v)) { push(e, fp, p, `${p} must be an object`); return; }
  unknownFields(v, MATERIAL_FIELDS, p, e, fp);
  reqStr(v, 'material_family', p, e, fp);
  optNullNum(v, 'wall_thickness_min_mm', p, e, fp);
  optNullNum(v, 'wall_thickness_max_mm', p, e, fp);
  optNullStr(v, 'notes', p, e, fp);
}
