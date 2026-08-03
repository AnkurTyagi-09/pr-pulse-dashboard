-- ============================================================================
-- 002_projects.sql
-- Projects and everything a project owns: keywords, exclusions, entities,
-- spokespeople, proof points, membership
-- ============================================================================

create type project_monitoring_status as enum ('setup_incomplete', 'active', 'paused', 'archived');
create type project_entity_type as enum ('client', 'competitor');

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  name text not null,
  client_description text,
  sector text,
  geography text,
  product_names text[] not null default '{}',
  priority_publications text[] not null default '{}',
  monitoring_status project_monitoring_status not null default 'setup_incomplete',
  icon text not null default 'hub',
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_workspace on projects (workspace_id);
create index if not exists idx_projects_status on projects (monitoring_status);

-- ---------------------------------------------------------------------------
create table if not exists project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  role workspace_role not null default 'member',
  created_at timestamptz not null default now(),
  unique (project_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Positive keywords that make a story match a project
create table if not exists project_keywords (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  keyword text not null,
  weight int not null default 1,
  created_at timestamptz not null default now(),
  unique (project_id, keyword)
);

create index if not exists idx_project_keywords_project on project_keywords (project_id);

-- ---------------------------------------------------------------------------
-- Keywords/phrases that should suppress an otherwise-matching story
create table if not exists project_exclusions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  keyword text not null,
  created_at timestamptz not null default now(),
  unique (project_id, keyword)
);

-- ---------------------------------------------------------------------------
-- Client / competitor entity names tracked for a project
create table if not exists project_entities (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  name text not null,
  type project_entity_type not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_project_entities_project on project_entities (project_id);

-- ---------------------------------------------------------------------------
create table if not exists project_spokespersons (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  name text not null,
  title text,
  bio text,
  is_approved boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
create table if not exists project_proof_points (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  content text not null,
  is_approved boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Claims the project explicitly does NOT want made in generated content
create table if not exists project_claims_to_avoid (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  claim text not null,
  created_at timestamptz not null default now()
);
