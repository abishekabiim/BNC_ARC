import type { ValidationError } from '../../errors';
import { COMPONENT_CATEGORIES, GEOMETRY_CLASSES } from '../../types';
import { isObj, push, unknownFields, reqStr, reqBool } from './helpers';

const TOP_FIELDS = new Set([
  'name', 'slug', 'category', 'subcategory', 'description', 'assembly_role',
  'geometry_class', 'version', 'is_active', 'industries', 'params', 'constraints',
  'dependencies', 'processes', 'materials', 'feature_nodes', 'template', 'examples',
  'engineering_notes', 'reviewed_by',
]);

export function validateComponentTopLevel(data: unknown, filePath: string, errors: ValidationError[]): boolean {
  if (!isObj(data)) {
    push(errors, filePath, 'root', 'Root value must be an object');
    return false;
  }

  unknownFields(data, TOP_FIELDS, 'root', errors, filePath);

  for (const f of ['name', 'slug', 'category', 'subcategory', 'description',
                    'assembly_role', 'geometry_class', 'version', 'reviewed_by'] as const) {
    reqStr(data, f, 'root', errors, filePath);
  }
  reqBool(data, 'is_active', 'root', errors, filePath);

  if (typeof data.category === 'string' &&
      !COMPONENT_CATEGORIES.includes(data.category as typeof COMPONENT_CATEGORIES[number]))
    push(errors, filePath, 'root.category',
      `Invalid category '${data.category}'. Must be one of: ${COMPONENT_CATEGORIES.join(', ')}`);

  if (typeof data.geometry_class === 'string' &&
      !GEOMETRY_CLASSES.includes(data.geometry_class as typeof GEOMETRY_CLASSES[number]))
    push(errors, filePath, 'root.geometry_class',
      `Invalid geometry_class '${data.geometry_class}'. Must be one of: ${GEOMETRY_CLASSES.join(', ')}`);

  return true;
}
