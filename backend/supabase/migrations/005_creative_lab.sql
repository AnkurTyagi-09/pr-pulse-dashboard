-- ============================================================================
-- 005_creative_lab.sql
-- Creative Lab: turning a verified opportunity into a PR direction
-- ============================================================================

create type pr_direction_status as enum ('draft', 'ready', 'used', 'archived');

create table if not exists pr_directions (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references opportunities (id) on delete cascade,
  project_id uuid not null references projects (id) on delete cascade,
  created_by uuid references profiles (id),
  status pr_direction_status not null default 'draft',
  current_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pr_directions_project on pr_directions (project_id, status);
create index if not exists idx_pr_directions_opportunity on pr_directions (opportunity_id);

-- ---------------------------------------------------------------------------
-- Each generation or edit creates a new version rather than overwriting.
-- `content` holds the full structured AI output — see
-- src/lib/ai/prompt.ts for the expected shape.
create table if not exists pr_direction_versions (
  id uuid primary key default gen_random_uuid(),
  pr_direction_id uuid not null references pr_directions (id) on delete cascade,
  version_number int not null,
  content jsonb not null,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  unique (pr_direction_id, version_number)
);

alter table pr_directions
  add constraint fk_pr_directions_current_version
  foreign key (current_version_id) references pr_direction_versions (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Every claim/fact the AI cites should trace back to something concrete.
create table if not exists generation_sources (
  id uuid primary key default gen_random_uuid(),
  pr_direction_version_id uuid not null references pr_direction_versions (id) on delete cascade,
  source_type text not null, -- 'article' | 'proof_point' | 'project_context'
  reference text not null,   -- article id, proof point id, or free text
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Weekly AI usage per workspace/user — enforced server-side, not by the UI.
create table if not exists ai_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  week_start date not null,
  tokens_used bigint not null default 0,
  generations_count int not null default 0,
  estimated_cost_usd numeric(10, 4) not null default 0,
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id, week_start)
);

-- ---------------------------------------------------------------------------
-- Freeform user feedback on a specific PR direction (separate from the
-- lightweight relevant/not_relevant opportunity_feedback).
create table if not exists user_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id),
  pr_direction_id uuid references pr_directions (id) on delete cascade,
  rating int check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);
