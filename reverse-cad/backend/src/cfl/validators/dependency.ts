import type { ValidationError } from '../errors';
import type { SeedComponent } from '../types';

function push(
  e: ValidationError[], fp: string, slug: string, field: string,
  severity: 'error' | 'warning', msg: string,
): void {
  e.push({ filePath: fp, componentSlug: slug, module: 'dependency', severity, field, message: msg });
}

// ─── Slug format: lowercase letters, digits, hyphens; no leading/trailing hyphen ─

const SLUG_RE = /^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/;

function looksLikeSlug(s: string): boolean {
  return SLUG_RE.test(s);
}

// ─── Dependency validator ─────────────────────────────────────────────────────
// Independent of semantic.ts. Validates the dependencies object's:
//   • count bounds (count_default >= 1, count_max >= 1, default <= max)
//   • placement_rule non-empty
//   • positive spatial constraints (area, diameter > 0)
//   • no empty-string optional fields
//   • no duplicate conflicts_with entries
//   • self-conflict detection
//   • geometric consistency of parent_min_area and parent_min_diameter
//   • missing spatial context when parent_type is declared

export function validateDependency(c: SeedComponent, filePath: string): ValidationError[] {
  const e: ValidationError[] = [];
  const s = c.slug;
  const dep = c.dependencies;
  const pfx = 'dependencies';

  // ── count bounds ─────────────────────────────────────────────────────────────

  if (typeof dep.count_default === 'number' && dep.count_default < 1)
    push(e, filePath, s, `${pfx}.count_default`, 'error',
      `count_default (${dep.count_default}) must be >= 1`);

  if (typeof dep.count_max === 'number' && dep.count_max < 1)
    push(e, filePath, s, `${pfx}.count_max`, 'error',
      `count_max (${dep.count_max}) must be >= 1`);

  if (typeof dep.count_default === 'number' && typeof dep.count_max === 'number' &&
      dep.count_default > dep.count_max)
    push(e, filePath, s, `${pfx}.count_default`, 'error',
      `count_default (${dep.count_default}) must be <= count_max (${dep.count_max})`);

  // ── placement_rule ────────────────────────────────────────────────────────────

  if (typeof dep.placement_rule === 'string' && !dep.placement_rule.trim())
    push(e, filePath, s, `${pfx}.placement_rule`, 'error',
      'placement_rule must not be empty');

  // ── positive spatial constraints ──────────────────────────────────────────────

  if (dep.parent_min_area_mm2 !== null && dep.parent_min_area_mm2 !== undefined &&
      dep.parent_min_area_mm2 <= 0)
    push(e, filePath, s, `${pfx}.parent_min_area_mm2`, 'error',
      `parent_min_area_mm2 (${dep.parent_min_area_mm2}) must be > 0`);

  if (dep.parent_min_diameter_mm !== null && dep.parent_min_diameter_mm !== undefined &&
      dep.parent_min_diameter_mm <= 0)
    push(e, filePath, s, `${pfx}.parent_min_diameter_mm`, 'error',
      `parent_min_diameter_mm (${dep.parent_min_diameter_mm}) must be > 0`);

  // ── empty optional string fields ──────────────────────────────────────────────

  if (dep.requires_feature !== null && dep.requires_feature !== undefined &&
      typeof dep.requires_feature === 'string' && !dep.requires_feature.trim())
    push(e, filePath, s, `${pfx}.requires_feature`, 'error',
      'requires_feature must not be an empty string');

  if (dep.parent_material_family !== null && dep.parent_material_family !== undefined &&
      typeof dep.parent_material_family === 'string' && !dep.parent_material_family.trim())
    push(e, filePath, s, `${pfx}.parent_material_family`, 'error',
      'parent_material_family must not be an empty string');

  if (dep.parent_type !== null && dep.parent_type !== undefined &&
      typeof dep.parent_type === 'string' && !dep.parent_type.trim())
    push(e, filePath, s, `${pfx}.parent_type`, 'error',
      'parent_type must not be an empty string');

  // ── conflicts_with: duplicate entries ─────────────────────────────────────────

  const seen = new Set<string>();
  for (let i = 0; i < dep.conflicts_with.length; i++) {
    const ct = dep.conflicts_with[i];
    if (!ct.trim())
      push(e, filePath, s, `${pfx}.conflicts_with[${i}]`, 'error',
        `conflicts_with[${i}] must not be an empty string`);
    if (seen.has(ct))
      push(e, filePath, s, `${pfx}.conflicts_with[${i}]`, 'error',
        `Duplicate entry '${ct}' in conflicts_with at index ${i}`);
    seen.add(ct);
  }

  // ── self-conflict ─────────────────────────────────────────────────────────────

  if (dep.conflicts_with.includes(c.slug))
    push(e, filePath, s, `${pfx}.conflicts_with`, 'error',
      `Component '${c.slug}' cannot conflict_with itself`);

  // ── conflicts_with: slug format ───────────────────────────────────────────────

  for (let i = 0; i < dep.conflicts_with.length; i++) {
    const ct = dep.conflicts_with[i];
    if (ct.trim() && !looksLikeSlug(ct))
      push(e, filePath, s, `${pfx}.conflicts_with[${i}]`, 'warning',
        `conflicts_with entry '${ct}' does not look like a valid component slug (expected lowercase letters, digits, hyphens)`);
  }

  // ── geometric consistency ─────────────────────────────────────────────────────

  if (dep.parent_min_area_mm2 !== null && dep.parent_min_area_mm2 !== undefined &&
      dep.parent_min_diameter_mm !== null && dep.parent_min_diameter_mm !== undefined &&
      dep.parent_min_diameter_mm > 0) {
    const minAreaFromDiameter = Math.PI * (dep.parent_min_diameter_mm / 2) ** 2;
    if (dep.parent_min_area_mm2 < minAreaFromDiameter * 0.99)
      push(e, filePath, s, `${pfx}.parent_min_area_mm2`, 'warning',
        `parent_min_area_mm2 (${dep.parent_min_area_mm2.toFixed(1)} mm²) is smaller than the circle area for parent_min_diameter_mm=${dep.parent_min_diameter_mm} (${minAreaFromDiameter.toFixed(1)} mm²)`);
  }

  // ── parent_type without spatial context ───────────────────────────────────────

  if (dep.parent_type !== null && dep.parent_type !== undefined &&
      dep.parent_min_area_mm2 === null && dep.parent_min_diameter_mm === null)
    push(e, filePath, s, `${pfx}.parent_type`, 'warning',
      `parent_type '${dep.parent_type}' is declared but no spatial constraints (parent_min_area_mm2 or parent_min_diameter_mm) are defined — the parent surface fit cannot be validated`);

  return e;
}
