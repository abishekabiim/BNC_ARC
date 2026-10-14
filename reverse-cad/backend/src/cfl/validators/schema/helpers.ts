import type { ValidationError } from '../../errors';

export type Obj = Record<string, unknown>;
export const isObj  = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isStrA = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');

export function push(errors: ValidationError[], filePath: string, field: string, msg: string): void {
  errors.push({ filePath, module: 'schema', severity: 'error', field, message: msg });
}

export function unknownFields(
  obj: Obj, allowed: Set<string>, prefix: string,
  errors: ValidationError[], fp: string,
): void {
  for (const k of Object.keys(obj)) {
    if (!allowed.has(k)) push(errors, fp, `${prefix}.${k}`, `Unknown field '${k}' in ${prefix}`);
  }
}

export function reqStr(obj: Obj, f: string, p: string, errors: ValidationError[], fp: string): void {
  if (typeof obj[f] !== 'string' || !(obj[f] as string).trim())
    push(errors, fp, `${p}.${f}`, `'${p}.${f}' must be a non-empty string`);
}
export function reqBool(obj: Obj, f: string, p: string, errors: ValidationError[], fp: string): void {
  if (typeof obj[f] !== 'boolean')
    push(errors, fp, `${p}.${f}`, `'${p}.${f}' must be a boolean`);
}
export function reqNum(obj: Obj, f: string, p: string, errors: ValidationError[], fp: string): void {
  if (typeof obj[f] !== 'number')
    push(errors, fp, `${p}.${f}`, `'${p}.${f}' must be a number`);
}
export function optNullNum(obj: Obj, f: string, p: string, errors: ValidationError[], fp: string): void {
  if (obj[f] !== null && obj[f] !== undefined && typeof obj[f] !== 'number')
    push(errors, fp, `${p}.${f}`, `'${p}.${f}' must be a number or null`);
}
export function optNullStr(obj: Obj, f: string, p: string, errors: ValidationError[], fp: string): void {
  if (obj[f] !== null && obj[f] !== undefined && typeof obj[f] !== 'string')
    push(errors, fp, `${p}.${f}`, `'${p}.${f}' must be a string or null`);
}
