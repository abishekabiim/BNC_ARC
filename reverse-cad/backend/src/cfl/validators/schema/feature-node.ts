import type { ValidationError } from '../../errors';
import { isObj, isStrA, push, unknownFields, reqStr, reqNum, reqBool } from './helpers';

const FNODE_FIELDS = new Set([
  'node_id', 'operation', 'purpose', 'param_bindings',
  'dependency_node_ids', 'build_index', 'manufacturing_notes', 'is_critical',
]);

export function validateFeatureNodeSchema(v: unknown, i: number, e: ValidationError[], fp: string): void {
  const p = `feature_nodes[${i}]`;
  if (!isObj(v)) { push(e, fp, p, `${p} must be an object`); return; }
  unknownFields(v, FNODE_FIELDS, p, e, fp);
  reqStr(v, 'node_id', p, e, fp);
  reqStr(v, 'operation', p, e, fp);
  reqStr(v, 'purpose', p, e, fp);
  if (!isObj(v.param_bindings) || Array.isArray(v.param_bindings)) {
    push(e, fp, `${p}.param_bindings`, `'${p}.param_bindings' must be an object`);
  } else {
    for (const [k, val] of Object.entries(v.param_bindings)) {
      if (typeof val !== 'string')
        push(e, fp, `${p}.param_bindings.${k}`, `param_bindings['${k}'] must be a string expression`);
    }
  }
  if (!isStrA(v.dependency_node_ids))
    push(e, fp, `${p}.dependency_node_ids`, `'${p}.dependency_node_ids' must be a string array`);
  reqNum(v, 'build_index', p, e, fp);
  if (!isStrA(v.manufacturing_notes))
    push(e, fp, `${p}.manufacturing_notes`, `'${p}.manufacturing_notes' must be a string array`);
  reqBool(v, 'is_critical', p, e, fp);
}
