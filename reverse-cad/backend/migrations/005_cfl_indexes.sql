-- CFL Indexes
-- Run after initial data load for best ivfflat build quality.
-- All CREATE INDEX calls use IF NOT EXISTS — safe to re-run.
-- ──────────────────────────────────────────────────────────────────────────────

-- ── cfl_components ────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_cfl_components_category
    ON cfl_components (category);

CREATE INDEX IF NOT EXISTS idx_cfl_components_active_quality
    ON cfl_components (quality_score DESC)
    WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_cfl_components_geometry_class
    ON cfl_components (geometry_class);

-- Semantic retrieval: ivfflat cosine distance.
-- lists=100 is appropriate for up to ~1M rows.
-- Requires pgvector (migration 001). Only rows with non-NULL embeddings are indexed.
CREATE INDEX IF NOT EXISTS idx_cfl_components_embedding
    ON cfl_components USING ivfflat (embedding vector_cosine_ops)
    WITH (lists = 100);

-- ── cfl_parameters ────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_cfl_parameters_component
    ON cfl_parameters (component_id, display_order);

-- ── cfl_constraints ───────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_cfl_constraints_component
    ON cfl_constraints (component_id);

CREATE INDEX IF NOT EXISTS idx_cfl_constraints_severity
    ON cfl_constraints (component_id, severity);

-- GIN index for array containment queries: WHERE 'wall_thickness_mm' = ANY(params_involved)
CREATE INDEX IF NOT EXISTS idx_cfl_constraints_params_gin
    ON cfl_constraints USING GIN (params_involved);

-- ── cfl_templates ─────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_cfl_templates_component_active
    ON cfl_templates (component_id)
    WHERE is_active = TRUE;

-- ── cfl_feature_nodes ─────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_cfl_feature_nodes_component_order
    ON cfl_feature_nodes (component_id, build_index);

-- ── cfl_industry_tags ─────────────────────────────────────────────────────────

-- Retrieval: find components by industry + priority rank
CREATE INDEX IF NOT EXISTS idx_cfl_industry_tags_industry_priority
    ON cfl_industry_tags (industry, priority, component_id);

-- ── cfl_process_compatibility ─────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_cfl_process_compat_component
    ON cfl_process_compatibility (component_id);

CREATE INDEX IF NOT EXISTS idx_cfl_process_compat_process
    ON cfl_process_compatibility (process);

-- ── cfl_material_compatibility ────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_cfl_material_compat_component
    ON cfl_material_compatibility (component_id);

CREATE INDEX IF NOT EXISTS idx_cfl_material_compat_family
    ON cfl_material_compatibility (material_family);

-- ── cfl_dependencies ──────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_cfl_dependencies_parent_type
    ON cfl_dependencies (parent_type)
    WHERE parent_type IS NOT NULL;

-- GIN index for conflicts_with array lookups
CREATE INDEX IF NOT EXISTS idx_cfl_dependencies_conflicts_gin
    ON cfl_dependencies USING GIN (conflicts_with);

-- ── cfl_feedback ──────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_cfl_feedback_component_time
    ON cfl_feedback (component_id, created_at DESC)
    WHERE component_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cfl_feedback_generation
    ON cfl_feedback (generation_id)
    WHERE generation_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cfl_feedback_outcome
    ON cfl_feedback (user_outcome)
    WHERE user_outcome IS NOT NULL;
