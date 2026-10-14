-- CFL Templates, Feature Nodes, Industry Tags
-- ──────────────────────────────────────────────────────────────────────────────

-- Versioned DSL templates.
-- content uses {{param_name}} and {{arithmetic_expression}} placeholders.
-- content_hash (SHA-256) guards against silent edits after test_score is recorded.
-- Only one template per (component_id, version) pair is active at a time.
CREATE TABLE IF NOT EXISTS cfl_templates (
    id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    component_id UUID        NOT NULL REFERENCES cfl_components(id) ON DELETE CASCADE,
    version      TEXT        NOT NULL,
    slug         TEXT        NOT NULL UNIQUE,   -- "bearing-seat-single-row@1.0.0"
    content      TEXT        NOT NULL,
    content_hash TEXT        NOT NULL,          -- SHA-256 hex of content
    param_refs   TEXT[]      NOT NULL DEFAULT '{}',
    is_active    BOOLEAN     NOT NULL DEFAULT TRUE,
    authored_by  TEXT        NOT NULL DEFAULT 'seed_v1',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    tested_at    TIMESTAMPTZ,
    test_score   REAL        CHECK (test_score IS NULL OR
                                   (test_score >= 0.0 AND test_score <= 1.0)),

    UNIQUE (component_id, version)
);

-- Ordered feature tree nodes within a component.
-- param_bindings maps node parameters to {{expression}} strings or literal values.
-- build_index defines the strict evaluation order within this component.
CREATE TABLE IF NOT EXISTS cfl_feature_nodes (
    id                   UUID    PRIMARY KEY DEFAULT uuid_generate_v4(),
    component_id         UUID    NOT NULL REFERENCES cfl_components(id) ON DELETE CASCADE,
    node_id              TEXT    NOT NULL,   -- local ID within component: "bore_cylinder"
    operation            TEXT    NOT NULL,
    purpose              TEXT    NOT NULL,
    param_bindings       JSONB   NOT NULL DEFAULT '{}',
    dependency_node_ids  TEXT[]  NOT NULL DEFAULT '{}',
    build_index          INTEGER NOT NULL CHECK (build_index >= 0),
    manufacturing_notes  TEXT[]  NOT NULL DEFAULT '{}',
    is_critical          BOOLEAN NOT NULL DEFAULT FALSE,

    UNIQUE (component_id, node_id),
    UNIQUE (component_id, build_index)
);

-- Industry classification.
-- priority=1 means this industry is the primary target for this component.
-- priority=2 means it applies but is secondary (lower retrieval rank boost).
CREATE TABLE IF NOT EXISTS cfl_industry_tags (
    component_id UUID    NOT NULL REFERENCES cfl_components(id) ON DELETE CASCADE,
    industry     TEXT    NOT NULL CHECK (industry IN (
                             'automotive', 'ev', 'consumer_electronics', 'industrial',
                             'medical', 'robotics', 'power_tools', 'aerospace', 'general')),
    priority     INTEGER NOT NULL DEFAULT 2 CHECK (priority IN (1, 2)),

    PRIMARY KEY (component_id, industry)
);
