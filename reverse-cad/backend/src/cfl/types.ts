// ─── Discriminated union constants ────────────────────────────────────────────

export const COMPONENT_CATEGORIES = [
  'mechanical', 'thermal', 'electrical', 'optical',
  'ergonomic', 'structural', 'fastening', 'sealing',
] as const;
export type ComponentCategory = typeof COMPONENT_CATEGORIES[number];

export const GEOMETRY_CLASSES = [
  'prismatic', 'rotational', 'thin_shell', 'lattice', 'freeform',
] as const;
export type GeometryClass = typeof GEOMETRY_CLASSES[number];

export const INDUSTRY_NAMES = [
  'automotive', 'ev', 'consumer_electronics', 'industrial',
  'medical', 'robotics', 'power_tools', 'aerospace', 'general',
] as const;
export type IndustryName = typeof INDUSTRY_NAMES[number];

export const PARAM_TYPES = ['number', 'string', 'enum', 'boolean', 'count'] as const;
export type ParamType = typeof PARAM_TYPES[number];

export const PARAM_UNITS = ['mm', 'deg', 'ratio', 'count', 'mm2'] as const;
export type ParamUnit = typeof PARAM_UNITS[number];

export const CONSTRAINT_TYPES = [
  'min', 'max', 'ratio', 'relationship', 'process_rule', 'material_rule',
] as const;
export type ConstraintType = typeof CONSTRAINT_TYPES[number];

export const SEVERITIES = ['critical', 'warning'] as const;
export type Severity = typeof SEVERITIES[number];

// ─── Seed JSON shapes (as parsed from file, before TypeScript cast) ───────────

export interface SeedIndustryTag {
  industry: IndustryName;
  priority: 1 | 2;
}

export interface SeedParam {
  param_name: string;
  param_type: ParamType;
  unit?: ParamUnit;
  default_value: number | string | boolean;
  min_value?: number;
  max_value?: number;
  enum_options?: string[];
  description: string;
  is_required: boolean;
  affects_mfg: boolean;
  affects_strength: boolean;
  display_order: number;
}

export interface SeedConstraint {
  params_involved: string[];
  constraint_type: ConstraintType;
  expression: string;
  severity: Severity;
  failure_condition: string;
  repair_suggestion: string;
  standard_ref: string | null;
}

export interface SeedDependency {
  parent_type: string | null;
  parent_min_area_mm2: number | null;
  parent_min_diameter_mm: number | null;
  parent_material_family: string | null;
  requires_feature: string | null;
  conflicts_with: string[];
  count_default: number;
  count_max: number;
  placement_rule: string;
}

export interface SeedProcess {
  process: string;
  tolerance_class: string | null;
  notes: string | null;
}

export interface SeedMaterial {
  material_family: string;
  wall_thickness_min_mm: number | null;
  wall_thickness_max_mm: number | null;
  notes: string | null;
}

export interface SeedFeatureNode {
  node_id: string;
  operation: string;
  purpose: string;
  param_bindings: Record<string, string>;
  dependency_node_ids: string[];
  build_index: number;
  manufacturing_notes: string[];
  is_critical: boolean;
}

export interface SeedTemplateRef {
  version: string;
  slug: string;
  content_file: string;
  param_refs: string[];
}

export interface SeedExample {
  name: string;
  params: Record<string, number | string | boolean>;
  description: string | null;
}

export interface SeedComponent {
  name: string;
  slug: string;
  category: ComponentCategory;
  subcategory: string;
  description: string;
  assembly_role: string;
  geometry_class: GeometryClass;
  version: string;
  is_active: boolean;
  industries: SeedIndustryTag[];
  params: SeedParam[];
  constraints: SeedConstraint[];
  dependencies: SeedDependency;
  processes: SeedProcess[];
  materials: SeedMaterial[];
  feature_nodes: SeedFeatureNode[];
  template: SeedTemplateRef;
  examples: SeedExample[];
  engineering_notes: string[];
  reviewed_by: string;
}

// ─── Resolved template content (after loading .dsl file) ──────────────────────

export interface TemplateContent {
  slug: string;
  version: string;
  content: string;
  contentHash: string;  // SHA-256 hex of raw content
  paramRefs: string[];  // as declared in SeedTemplateRef.param_refs
  filePath: string;
}

// ─── Final immutable component definition (output of loader) ──────────────────

export interface ComponentDefinition {
  readonly filePath: string;
  readonly component: Readonly<SeedComponent>;
  readonly template: Readonly<TemplateContent>;
  readonly loadedAt: string;  // ISO timestamp
}
