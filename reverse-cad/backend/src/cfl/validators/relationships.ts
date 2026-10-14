import type { ValidationError } from '../errors';
import type { SeedComponent } from '../types';
// extractIdentifiers now lives in the DSL layer (OI-005 resolved).
import { extractIdentifiers } from '../../dsl/expressions';

function push(
  e: ValidationError[], fp: string, slug: string, field: string,
  severity: 'error' | 'warning', msg: string,
): void {
  e.push({ filePath: fp, componentSlug: slug, module: 'relationships', severity, field, message: msg });
}

// Slug format: lowercase letters, digits, hyphens; no leading/trailing hyphen
const SLUG_RE = /^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/;
const DSL_EXT_RE = /\.dsl$/i;

// ─── Relationships validator ───────────────────────────────────────────────────
// Validates cross-field references within a single component.

export function validateRelationships(c: SeedComponent, filePath: string): ValidationError[] {
  const e: ValidationError[] = [];
  const s = c.slug;
  const paramNames = new Set(c.params.map(p => p.param_name));

  // ── constraints: params_involved must reference real params ─────────────────

  for (let i = 0; i < c.constraints.length; i++) {
    const con = c.constraints[i];
    for (const pName of con.params_involved) {
      if (!paramNames.has(pName))
        push(e, filePath, s, `constraints[${i}].params_involved`, 'error',
          `params_involved references unknown param '${pName}'`);
    }
    if (con.params_involved.length === 0 && con.expression.trim())
      push(e, filePath, s, `constraints[${i}].params_involved`, 'warning',
        `params_involved is empty but expression references variables`);
  }

  // ── template.param_refs must reference real params ───────────────────────────

  for (const ref of c.template.param_refs) {
    if (!paramNames.has(ref))
      push(e, filePath, s, 'template.param_refs', 'error',
        `template.param_refs references unknown param '${ref}'`);
  }

  // ── template.content_file must end in .dsl ────────────────────────────────────

  if (typeof c.template.content_file === 'string' && !DSL_EXT_RE.test(c.template.content_file))
    push(e, filePath, s, 'template.content_file', 'error',
      `template.content_file must end with '.dsl'; got '${c.template.content_file}'`);

  // ── template.slug must follow {component-slug}@{version} format ──────────────

  const expectedSlugPrefix = `${c.slug}@`;
  if (typeof c.template.slug === 'string' && !c.template.slug.startsWith(expectedSlugPrefix))
    push(e, filePath, s, 'template.slug', 'error',
      `template.slug must start with '${expectedSlugPrefix}'; got '${c.template.slug}'`);

  // ── feature_nodes: param_bindings values reference real params ────────────────

  for (let i = 0; i < c.feature_nodes.length; i++) {
    const n = c.feature_nodes[i];
    for (const [key, expr] of Object.entries(n.param_bindings)) {
      for (const ident of extractIdentifiers(expr)) {
        if (!paramNames.has(ident))
          push(e, filePath, s, `feature_nodes[${i}].param_bindings.${key}`, 'warning',
            `param_bindings['${key}'] in node '${n.node_id}' references unknown param '${ident}'`);
      }
    }
  }

  // ── examples: param keys must reference real params ──────────────────────────

  for (let i = 0; i < c.examples.length; i++) {
    const ex = c.examples[i];
    for (const key of Object.keys(ex.params)) {
      if (!paramNames.has(key))
        push(e, filePath, s, `examples[${i}].params`, 'error',
          `Example '${ex.name}' references unknown param '${key}'`);
    }
  }

  // ── duplicate process names ───────────────────────────────────────────────────

  const seenProcesses = new Set<string>();
  for (let i = 0; i < c.processes.length; i++) {
    const proc = c.processes[i].process;
    if (seenProcesses.has(proc))
      push(e, filePath, s, `processes[${i}].process`, 'error',
        `Duplicate process '${proc}' at index ${i}`);
    seenProcesses.add(proc);
  }

  // ── duplicate material families ───────────────────────────────────────────────

  const seenMaterials = new Set<string>();
  for (let i = 0; i < c.materials.length; i++) {
    const fam = c.materials[i].material_family;
    if (seenMaterials.has(fam))
      push(e, filePath, s, `materials[${i}].material_family`, 'error',
        `Duplicate material_family '${fam}' at index ${i}`);
    seenMaterials.add(fam);
    const mat = c.materials[i];
    if (mat.wall_thickness_min_mm !== null && mat.wall_thickness_max_mm !== null &&
        mat.wall_thickness_min_mm > mat.wall_thickness_max_mm)
      push(e, filePath, s, `materials[${i}].wall_thickness_min_mm`, 'error',
        `wall_thickness_min_mm (${mat.wall_thickness_min_mm}) > wall_thickness_max_mm (${mat.wall_thickness_max_mm})`);
  }

  // ── duplicate industry tags ───────────────────────────────────────────────────

  const seenIndustries = new Set<string>();
  for (let i = 0; i < c.industries.length; i++) {
    const ind = c.industries[i].industry;
    if (seenIndustries.has(ind))
      push(e, filePath, s, `industries[${i}].industry`, 'error',
        `Duplicate industry tag '${ind}' at index ${i}`);
    seenIndustries.add(ind);
  }

  // ── conflicts_with: slug format and cross-component reference ─────────────────

  for (let i = 0; i < c.dependencies.conflicts_with.length; i++) {
    const ct = c.dependencies.conflicts_with[i];
    if (ct.trim() && !SLUG_RE.test(ct))
      push(e, filePath, s, `dependencies.conflicts_with[${i}]`, 'warning',
        `conflicts_with entry '${ct}' does not match expected component slug format`);
  }

  // ── assembly compatibility: parent_type + placement_rule ──────────────────────

  if (c.dependencies.parent_type !== null && typeof c.dependencies.parent_type === 'string') {
    if (c.geometry_class === 'rotational' &&
        typeof c.dependencies.placement_rule === 'string' &&
        c.dependencies.placement_rule.includes('flat_face'))
      push(e, filePath, s, 'dependencies.placement_rule', 'warning',
        `Rotational geometry class '${c.geometry_class}' with placement_rule '${c.dependencies.placement_rule}' — rotational parts are typically axis-mounted, not face-mounted`);
  }

  return e;
}
