import type { ValidationError } from '../../errors';
import { isObj, isStrA, push, unknownFields, reqStr } from './helpers';

const TEMPLATE_FIELDS = new Set(['version', 'slug', 'content_file', 'param_refs']);

export function validateTemplateRefSchema(v: unknown, e: ValidationError[], fp: string): void {
  const p = 'template';
  if (!isObj(v)) { push(e, fp, p, `${p} must be an object`); return; }
  unknownFields(v, TEMPLATE_FIELDS, p, e, fp);
  reqStr(v, 'version', p, e, fp);
  reqStr(v, 'slug', p, e, fp);
  reqStr(v, 'content_file', p, e, fp);
  if (!isStrA(v.param_refs))
    push(e, fp, `${p}.param_refs`, `'${p}.param_refs' must be a string array`);
}
