import type { ValidationError } from '../../errors';
import { isObj, push, unknownFields, reqStr, optNullStr } from './helpers';

const PROCESS_FIELDS = new Set(['process', 'tolerance_class', 'notes']);

export function validateProcessSchema(v: unknown, i: number, e: ValidationError[], fp: string): void {
  const p = `processes[${i}]`;
  if (!isObj(v)) { push(e, fp, p, `${p} must be an object`); return; }
  unknownFields(v, PROCESS_FIELDS, p, e, fp);
  reqStr(v, 'process', p, e, fp);
  optNullStr(v, 'tolerance_class', p, e, fp);
  optNullStr(v, 'notes', p, e, fp);
}
