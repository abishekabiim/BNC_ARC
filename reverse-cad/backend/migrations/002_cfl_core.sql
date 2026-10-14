-- CFL Core Tables: components, parameters, constraints
-- ──────────────────────────────────────────────────────────────────────────────

-- Master component registry.
-- One row per component slug. version_current tracks the active semver.
CREATE TABLE IF NOT EXISTS cfl_components (
    id               UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    name             TEXT         NOT NULL,
    slug             TEXT         NOT NULL UNIQUE,
    category         TEXT         NOT NULL CHECK (category IN (
                                      'mechanical', 'thermal', 'electrical', 'optical',
                                      'ergonomic', 'structural', 'fastening', 'sealing')),
    subcategory      TEXT         NOT NULL,
    description      TEXT         NOT NULL,
    assembly_role    TEXT         NOT NULL,
    geometry_class   TEXT         NOT NULL CHECK (geometry_class IN (
                                      'prismatic', 'rotational', 'thin_shell', 'lattice', 'freeform')),
    version_current  TEXT         NOT NULL DEFAULT '1.0.0',
    is_active        BOOLEAN      NOT NULL DEFAULT TRUE,
    deprecated_at    TIMESTAMPTZ,
    replacement_slug TEXT,
    quality_score    REAL         NOT NULL DEFAULT 0.5
                                  CHECK (quality_score >= 0.0 AND quality_score <= 1.0),
    use_count        INTEGER      NOT NULL DEFAULT 0 CHECK (use_count >= 0),
    -- 1536-dim embedding for voyage-3 / text-embedding-3-small.
    -- NULL until the component is embedded by the indexing job.
    embedding        vector(1536),
    engineering_notes TEXT[]      NOT NULL DEFAULT '{}',
    reviewed_by      TEXT,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT replacement_requires_deprecated
        CHECK (replacement_slug IS NULL OR deprecated_at IS NOT NULL)
);

-- Typed parameter definitions for each component.
-- One row per (component, param_name) pair.
CREATE TABLE IF NOT EXISTS cfl_parameters (
    id               UUID     PRIMARY KEY DEFAULT uuid_generate_v4(),
    component_id     UUID     NOT NULL REFERENCES cfl_components(id) ON DELETE CASCADE,
    param_name       TEXT     NOT NULL,
    param_type       TEXT     NOT NULL CHECK (param_type IN (
                                  'number', 'string', 'enum', 'boolean', 'count')),
    unit             TEXT     CHECK (unit IN ('mm', 'deg', 'ratio', 'count', 'mm2')),
    default_value    JSONB    NOT NULL,
    min_value        REAL,
    max_value        REAL,
    enum_options     TEXT[],
    description      TEXT     NOT NULL,
    is_required      BOOLEAN  NOT NULL DEFAULT FALSE,
    affects_mfg      BOOLEAN  NOT NULL DEFAULT FALSE,
    affects_strength BOOLEAN  NOT NULL DEFAULT FALSE,
    display_order    INTEGER  NOT NULL DEFAULT 0,

    UNIQUE (component_id, param_name),
    CONSTRAINT number_needs_bounds CHECK (
        param_type != 'number' OR (min_value IS NOT NULL AND max_value IS NOT NULL)
    ),
    CONSTRAINT enum_needs_options CHECK (
        param_type != 'enum' OR (enum_options IS NOT NULL AND array_length(enum_options, 1) >= 2)
    )
);

-- Symbolic constraint expressions — evaluated by the Constraint Expression Evaluator (Phase 3).
-- Expressions are plain math: "wall_thickness_mm >= bore_diameter_mm * 0.15"
-- They are never eval()'d — a dedicated parser evaluates them.
CREATE TABLE IF NOT EXISTS cfl_constraints (
    id                UUID    PRIMARY KEY DEFAULT uuid_generate_v4(),
    component_id      UUID    NOT NULL REFERENCES cfl_components(id) ON DELETE CASCADE,
    params_involved   TEXT[]  NOT NULL DEFAULT '{}',
    constraint_type   TEXT    NOT NULL CHECK (constraint_type IN (
                                  'min', 'max', 'ratio', 'relationship',
                                  'process_rule', 'material_rule')),
    expression        TEXT    NOT NULL,
    severity          TEXT    NOT NULL CHECK (severity IN ('critical', 'warning')),
    failure_condition TEXT    NOT NULL,
    repair_suggestion TEXT    NOT NULL,
    standard_ref      TEXT
);
