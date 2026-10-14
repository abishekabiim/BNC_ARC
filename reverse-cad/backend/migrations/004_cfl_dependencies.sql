-- CFL Dependencies, Process/Material Compatibility, Examples, Feedback
-- ──────────────────────────────────────────────────────────────────────────────

-- Placement and parent-body requirements.
-- Each component has at most one dependency record (ONE-TO-ONE via UNIQUE on component_id).
-- parent_type = NULL means the component is standalone (no parent face required).
CREATE TABLE IF NOT EXISTS cfl_dependencies (
    id                       UUID    PRIMARY KEY DEFAULT uuid_generate_v4(),
    component_id             UUID    NOT NULL REFERENCES cfl_components(id) ON DELETE CASCADE UNIQUE,
    parent_type              TEXT,          -- "flat_face" | "cylindrical_bore" | NULL
    parent_min_area_mm2      REAL,
    parent_min_diameter_mm   REAL,
    parent_material_family   TEXT,
    requires_feature         TEXT,          -- "shell" — must follow this feature type
    conflicts_with           TEXT[]  NOT NULL DEFAULT '{}',
    count_default            INTEGER NOT NULL DEFAULT 1 CHECK (count_default >= 1),
    count_max                INTEGER NOT NULL DEFAULT 8,
    placement_rule           TEXT    NOT NULL DEFAULT 'any_flat_face',

    CHECK (count_max >= count_default)
);

-- Compatible manufacturing processes.
-- A component may be produced by multiple processes with different tolerances.
CREATE TABLE IF NOT EXISTS cfl_process_compatibility (
    id              UUID    PRIMARY KEY DEFAULT uuid_generate_v4(),
    component_id    UUID    NOT NULL REFERENCES cfl_components(id) ON DELETE CASCADE,
    process         TEXT    NOT NULL,
    tolerance_class TEXT,           -- "IT6", "IT7", "IT8", "IT9"
    notes           TEXT,

    UNIQUE (component_id, process)
);

-- Compatible material families.
-- wall_thickness bounds are material-specific — e.g. thermoplastic needs >= 2.5 mm,
-- metal wrought can go down to 1.5 mm.
CREATE TABLE IF NOT EXISTS cfl_material_compatibility (
    id                    UUID    PRIMARY KEY DEFAULT uuid_generate_v4(),
    component_id          UUID    NOT NULL REFERENCES cfl_components(id) ON DELETE CASCADE,
    material_family       TEXT    NOT NULL,
    wall_thickness_min_mm REAL,
    wall_thickness_max_mm REAL,
    notes                 TEXT,

    UNIQUE (component_id, material_family)
);

-- Named example instantiations for documentation and regression testing.
-- params is a JSON object of {param_name: resolved_value} pairs.
CREATE TABLE IF NOT EXISTS cfl_examples (
    id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    component_id UUID        NOT NULL REFERENCES cfl_components(id) ON DELETE CASCADE,
    name         TEXT        NOT NULL,
    params       JSONB       NOT NULL,
    description  TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Generation outcome feedback — feeds quality_score updates and constraint learning.
-- generation_id is a forward reference to PKS generation_records (not yet created).
CREATE TABLE IF NOT EXISTS cfl_feedback (
    id                   UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    component_id         UUID        REFERENCES cfl_components(id) ON DELETE SET NULL,
    generation_id        UUID,
    instantiation_params JSONB       NOT NULL,
    reviewer_score       REAL        CHECK (reviewer_score IS NULL OR
                                           (reviewer_score >= 0.0 AND reviewer_score <= 1.0)),
    qa_score             REAL        CHECK (qa_score IS NULL OR
                                           (qa_score >= 0.0 AND qa_score <= 1.0)),
    user_outcome         TEXT        CHECK (user_outcome IS NULL OR
                                           user_outcome IN ('success', 'partial', 'failure')),
    occt_error           TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
