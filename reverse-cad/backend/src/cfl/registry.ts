import type {
  ComponentDefinition, ComponentCategory, GeometryClass, IndustryName,
} from './types';

export interface ComponentRegistry {
  readonly all: ReadonlyArray<ComponentDefinition>;
  bySlug(slug: string): ComponentDefinition | undefined;
  byCategory(category: ComponentCategory): ReadonlyArray<ComponentDefinition>;
  byIndustry(industry: IndustryName): ReadonlyArray<ComponentDefinition>;
  byGeometryClass(gc: GeometryClass): ReadonlyArray<ComponentDefinition>;
  byProcess(process: string): ReadonlyArray<ComponentDefinition>;
  byMaterial(materialFamily: string): ReadonlyArray<ComponentDefinition>;
}

const EMPTY: ReadonlyArray<ComponentDefinition> = Object.freeze([]);

export function buildRegistry(definitions: ComponentDefinition[]): ComponentRegistry {
  // Build mutable maps first, then freeze all stored arrays.
  const bySlugMap   = new Map<string, ComponentDefinition>();
  const byCatMut    = new Map<string, ComponentDefinition[]>();
  const byIndMut    = new Map<string, ComponentDefinition[]>();
  const byGcMut     = new Map<string, ComponentDefinition[]>();
  const byProcMut   = new Map<string, ComponentDefinition[]>();
  const byMatMut    = new Map<string, ComponentDefinition[]>();

  function append(map: Map<string, ComponentDefinition[]>, key: string, def: ComponentDefinition): void {
    const list = map.get(key);
    if (list) list.push(def);
    else map.set(key, [def]);
  }

  for (const def of definitions) {
    // Freeze the wrapper so filePath and loadedAt are not mutable via the registry.
    // component and template are already frozen by the loader before insertion.
    const frozenDef = Object.freeze(def) as ComponentDefinition;
    const c = frozenDef.component;
    bySlugMap.set(c.slug, frozenDef);
    append(byCatMut,  c.category,         frozenDef);
    append(byGcMut,   c.geometry_class,   frozenDef);
    for (const tag  of c.industries) append(byIndMut,  tag.industry,        frozenDef);
    for (const proc of c.processes)  append(byProcMut, proc.process,        frozenDef);
    for (const mat  of c.materials)  append(byMatMut,  mat.material_family, frozenDef);
  }

  // Freeze all stored arrays → immutable lookups
  const freeze = (map: Map<string, ComponentDefinition[]>): ReadonlyMap<string, ReadonlyArray<ComponentDefinition>> =>
    new Map([...map].map(([k, v]) => [k, Object.freeze(v) as ReadonlyArray<ComponentDefinition>]));

  const byCategoryMap  = freeze(byCatMut);
  const byIndustryMap  = freeze(byIndMut);
  const byGcMap        = freeze(byGcMut);
  const byProcessMap   = freeze(byProcMut);
  const byMaterialMap  = freeze(byMatMut);

  return {
    all: Object.freeze([...definitions]) as ReadonlyArray<ComponentDefinition>,
    bySlug:          (slug) => bySlugMap.get(slug),
    byCategory:      (cat)  => byCategoryMap.get(cat)  ?? EMPTY,
    byIndustry:      (ind)  => byIndustryMap.get(ind)  ?? EMPTY,
    byGeometryClass: (gc)   => byGcMap.get(gc)         ?? EMPTY,
    byProcess:       (proc) => byProcessMap.get(proc)  ?? EMPTY,
    byMaterial:      (mat)  => byMaterialMap.get(mat)  ?? EMPTY,
  };
}
