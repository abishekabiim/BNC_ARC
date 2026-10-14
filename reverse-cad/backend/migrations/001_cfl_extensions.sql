-- Prerequisites:
--   pgvector:  apt install postgresql-15-pgvector
--              OR use Docker image: pgvector/pgvector:pg16
--              OR: CREATE EXTENSION vector; from a superuser session
--   uuid-ossp: ships with standard PostgreSQL
--
-- This migration will fail if pgvector is not installed in the PostgreSQL instance.
-- That is intentional — the CFL embedding search column requires it.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
