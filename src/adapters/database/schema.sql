-- Kiko Travel Books persistence schema (Neon Postgres).
--
-- Apply against a database/branch:
--   psql "$DATABASE_URL" -f src/adapters/database/schema.sql
--
-- Integration tests (tests/integration/database) apply this file themselves;
-- create a dedicated Neon branch and point DATABASE_URL at it before running:
--   neonctl branches create --name kiko-tests
--   DATABASE_URL="<branch connection string>" npm test
--
-- Keep this file idempotent (IF NOT EXISTS everywhere); statements are
-- semicolon-separated with comments on their own lines so test tooling can
-- split and execute it.

CREATE TABLE IF NOT EXISTS guide_jobs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  request JSONB NOT NULL,
  status TEXT NOT NULL,
  phase TEXT NOT NULL,
  version INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  eve_session_id TEXT,
  eve_run_id TEXT,
  pending_input_request_id TEXT
);

CREATE INDEX IF NOT EXISTS guide_jobs_owner_idx ON guide_jobs (owner_id);

CREATE TABLE IF NOT EXISTS artifact_manifests (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size BIGINT NOT NULL,
  status TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  replacement_id TEXT,
  dependency_ids JSONB,
  step_key TEXT,
  expires_at TIMESTAMPTZ,
  CONSTRAINT artifact_manifests_idempotency_key UNIQUE (owner_id, job_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS artifact_manifests_job_idx ON artifact_manifests (job_id);

CREATE TABLE IF NOT EXISTS job_events (
  job_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  event_id TEXT NOT NULL,
  type TEXT NOT NULL,
  public_status TEXT NOT NULL,
  phase TEXT NOT NULL,
  progress DOUBLE PRECISION,
  requires_action BOOLEAN,
  payload JSONB,
  CONSTRAINT job_events_job_sequence_key UNIQUE (job_id, sequence),
  CONSTRAINT job_events_event_id_key UNIQUE (event_id)
);

CREATE TABLE IF NOT EXISTS command_results (
  owner_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT command_results_owner_idempotency_key UNIQUE (owner_id, idempotency_key)
);

-- Task 9: per-job budget metering counters (UsageMetrics as a jsonb document,
-- see src/ports/metering.ts); ALTER keeps pre-existing databases idempotent.
ALTER TABLE guide_jobs ADD COLUMN IF NOT EXISTS usage_metrics JSONB NOT NULL DEFAULT '{}'::jsonb;

