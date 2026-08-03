-- ============================================================================
-- 003_feeds.sql
-- Feeds & Sources: the RSS/Atom feeds PR Pulse polls, shared across projects
-- ============================================================================

create type feed_source_status as enum ('active', 'paused', 'error');
create type feed_sync_status as enum ('success', 'failed');
create type processing_job_status as enum ('pending', 'running', 'completed', 'failed');

-- ---------------------------------------------------------------------------
-- A feed is stored once even if many projects subscribe to it.
create table if not exists feed_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  url text not null,
  title text,
  category text,
  sync_frequency_minutes int not null default 60,
  status feed_source_status not null default 'active',
  last_fetched_at timestamptz,
  last_success_at timestamptz,
  consecutive_failures int not null default 0,
  created_at timestamptz not null default now(),
  unique (workspace_id, url)
);

create index if not exists idx_feed_sources_workspace on feed_sources (workspace_id);
create index if not exists idx_feed_sources_status on feed_sources (status);

-- ---------------------------------------------------------------------------
-- Many-to-many: which projects care about which feeds
create table if not exists project_sources (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  feed_source_id uuid not null references feed_sources (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (project_id, feed_source_id)
);

create index if not exists idx_project_sources_project on project_sources (project_id);
create index if not exists idx_project_sources_feed on project_sources (feed_source_id);

-- ---------------------------------------------------------------------------
create table if not exists feed_sync_logs (
  id uuid primary key default gen_random_uuid(),
  feed_source_id uuid not null references feed_sources (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status feed_sync_status,
  items_found int not null default 0,
  new_items int not null default 0,
  error_message text
);

create index if not exists idx_feed_sync_logs_source on feed_sync_logs (feed_source_id, started_at desc);

-- ---------------------------------------------------------------------------
-- Generic background job queue (feed collection, article matching, etc.)
create table if not exists processing_jobs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null,
  status processing_job_status not null default 'pending',
  payload jsonb not null default '{}',
  error_message text,
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_processing_jobs_status on processing_jobs (status, job_type);
