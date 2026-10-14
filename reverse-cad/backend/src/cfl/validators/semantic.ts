import type { ValidationError } from '../errors';
import type { SeedComponent, SeedFeatureNode } from '../types';

function push(
  e: ValidationError[], fp: string, slug: string, field: string,
  severity: 'error' | 'warning', msg: string,
): void {
  e.push({ filePath: fp, componentSlug: slug, module: 'semantic', severity, field, message: msg });
}

// ─── Cycle detection via DFS ───────────────────────────────────────────────────

function detectCycle(nodes: SeedFeatureNode[]): string | null {
  const nodeSet = new Set(nodes.map(n => n.node_id));
  const visited = new Set<string>();
  const inStack = new Set<string>();
  const depMap = new Map(nodes.map(n => [n.node_id, n.dependency_node_ids]));

  function dfs(id: string): string | null {
    if (!nodeSet.has(id)) return null;
    if (inStack.has(id)) return id;
    if (visited.has(id)) return null;
    inStack.add(id);
    visited.add(id);
    for (const dep of depMap.get(id) ?? []) {
      const cycle = dfs(dep);
      if (cycle) return cycle;
    }
    inStack.delete(id);
    return null;
  }

  for (const n of nodes) {
    const cycle = dfs(n.node_id);
    if (cycle) return cycle;
  }
  return null;
}

// ─── Main semantic validator ───────────────────────────────────────────────────

export function validateSemantic(c: SeedComponent, filePath: string): ValidationError[] {
  const e: ValidationError[] = [];
  const s = c.slug;

  // ── params ──────────────────────────────────────────────────────────────────

  const paramNames = new Set<string>();
  const seenParamNames = new Set<string>();

  for (let i = 0; i < c.params.length; i++) {
    const p = c.params[i];
    const pfx = `params[${i}]`;

    // Duplicate param names
    if (seenParamNames.has(p.param_name)) {
      e.push({ filePath, componentSlug: s, module: 'semantic', severity: 'error',
        field: pfx, code: 'DUPLICATE_PARAM',
        message: `Duplicate param_name '${p.param_name}'` });
    }
    seenParamNames.add(p.param_name);
    paramNames.add(p.param_name);

    // number / count: min <= max
    if ((p.param_type === 'number' || p.param_type === 'count') &&
        p.min_value !== undefined && p.max_value !== undefined) {
      if (p.min_value > p.max_value)
        push(e, filePath, s, `${pfx}.min_value`, 'error',
          `min_value (${p.min_value}) must be <= max_value (${p.max_value})`);
    }

    // default within [min, max]
    if ((p.param_type === 'number' || p.param_type === 'count') &&
        typeof p.default_value === 'number') {
      if (p.min_value !== undefined && p.default_value < p.min_value)
        push(e, filePath, s, `${pfx}.default_value`, 'error',
          `default_value (${p.default_value}) is below min_value (${p.min_value})`);
      if (p.max_value !== undefined && p.default_value > p.max_value)
        push(e, filePath, s, `${pfx}.default_value`, 'error',
          `default_value (${p.default_value}) exceeds max_value (${p.max_value})`);
    }

    // enum: default must exist in options
    if (p.param_type === 'enum') {
      if (!p.enum_options || p.enum_options.length < 2)
        push(e, filePath, s, `${pfx}.enum_options`, 'error',
          `'enum' param must have at least 2 enum_options`);
      else if (!p.enum_options.includes(String(p.default_value)))
        push(e, filePath, s, `${pfx}.default_value`, 'error',
          `default_value '${p.default_value}' is not in enum_options [${p.enum_options.join(', ')}]`);
    }

    // count: default should be a positive integer
    if (p.param_type === 'count' && typeof p.default_value === 'number' &&
        (!Number.isInteger(p.default_value) || p.default_value < 1))
      push(e, filePath, s, `${pfx}.default_value`, 'warning',
        `'count' param default_value should be a positive integer; got ${p.default_value}`);
  }

  // ── feature nodes ────────────────────────────────────────────────────────────

  const seenNodeIds = new Set<string>();
  const seenBuildIndexes = new Set<number>();
  const nodeIds = new Set(c.feature_nodes.map(n => n.node_id));

  for (let i = 0; i < c.feature_nodes.length; i++) {
    const n = c.feature_nodes[i];
    const pfx = `feature_nodes[${i}]`;

    // Unique node_id
    if (seenNodeIds.has(n.node_id))
      e.push({ filePath, componentSlug: s, module: 'semantic', severity: 'error',
        field: `${pfx}.node_id`, code: 'DUPLICATE_NODE_ID',
        message: `Duplicate node_id '${n.node_id}'` });
    seenNodeIds.add(n.node_id);

    // Unique build_index
    if (seenBuildIndexes.has(n.build_index))
      push(e, filePath, s, `${pfx}.build_index`, 'error', `Duplicate build_index ${n.build_index}`);
    seenBuildIndexes.add(n.build_index);

    // dependency_node_ids reference existing nodes
    for (const depId of n.dependency_node_ids) {
      if (!nodeIds.has(depId))
        push(e, filePath, s, `${pfx}.dependency_node_ids`, 'error',
          `dependency_node_id '${depId}' does not reference an existing node_id`);
    }

    // dependency build_index must be lower
    for (const depId of n.dependency_node_ids) {
      const dep = c.feature_nodes.find(x => x.node_id === depId);
      if (dep && dep.build_index >= n.build_index)
        push(e, filePath, s, `${pfx}.dependency_node_ids`, 'error',
          `Node '${n.node_id}' (index ${n.build_index}) depends on '${depId}' (index ${dep.build_index}): dependency must have lower build_index`);
    }
  }

  // Cycle detection
  if (c.feature_nodes.length > 0) {
    const cycle = detectCycle(c.feature_nodes);
    if (cycle)
      push(e, filePath, s, 'feature_nodes', 'error',
        `Cycle detected in feature node dependencies involving node '${cycle}'`);
  }

  // ── dependencies ─────────────────────────────────────────────────────────────

  if (c.dependencies.count_default > c.dependencies.count_max)
    push(e, filePath, s, 'dependencies.count_default', 'error',
      `count_default (${c.dependencies.count_default}) must be <= count_max (${c.dependencies.count_max})`);

  // ── template version must match component version ────────────────────────────

  if (c.template.version !== c.version)
    push(e, filePath, s, 'template.version', 'error',
      `template.version '${c.template.version}' must match component version '${c.version}'`);

  // ── template slug format ──────────────────────────────────────────────────────

  const expectedSlug = `${c.slug}@${c.template.version}`;
  if (c.template.slug !== expectedSlug)
    push(e, filePath, s, 'template.slug', 'error',
      `template.slug must be '${expectedSlug}'; got '${c.template.slug}'`);

  // ── non-empty required arrays ─────────────────────────────────────────────────

  if (c.industries.length === 0)
    push(e, filePath, s, 'industries', 'warning', 'Component has no industry tags — it will not appear in industry-filtered searches');

  if (c.processes.length === 0)
    push(e, filePath, s, 'processes', 'warning', 'Component has no compatible manufacturing processes defined');

  if (c.materials.length === 0)
    push(e, filePath, s, 'materials', 'warning', 'Component has no compatible materials defined');

  return e;
}
