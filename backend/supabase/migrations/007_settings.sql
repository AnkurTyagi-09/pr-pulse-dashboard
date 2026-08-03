-- ============================================================================
-- 007_settings.sql
-- Settings at the personal, project, and workspace level
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Personal settings
create table if not exists user_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  default_dashboard_period text not null default '7d', -- '24h' | '7d' | '30d' | 'qtd'
  timezone text not null default 'UTC',
  notification_prefs jsonb not null default '{"email_digest": true, "urgent_alerts": true}',
  display_prefs jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  unique (user_id)
);

-- ---------------------------------------------------------------------------
-- Project-level monitoring behavior
create table if not exists project_monitoring_settings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  relevance_threshold int not null default 60,
  monitoring_enabled boolean not null default true,
  auto_classification boolean not null default true,
  default_target_media text[] not null default '{}',
  updated_at timestamptz not null default now(),
  unique (project_id)
);

-- ---------------------------------------------------------------------------
-- Workspace-level behavior
create table if not exists workspace_settings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  feed_collection_frequency_minutes int not null default 60,
  ai_usage_limit_per_week int not null default 50,
  data_retention_days int not null default 365,
  updated_at timestamptz not null default now(),
  unique (workspace_id)
);

-- ---------------------------------------------------------------------------
create table if not exists subscription_limits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  plan text not null default 'pilot',
  max_projects int not null default 10,
  max_sources int not null default 150,
  max_ai_generations_per_week int not null default 50,
  updated_at timestamptz not null default now(),
  unique (workspace_id)
);

-- ---------------------------------------------------------------------------
-- Every settings change is logged so admins can see who changed what.
create table if not exists settings_audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  user_id uuid references profiles (id),
  setting_key text not null,
  old_value jsonb,
  new_value jsonb,
  changed_at timestamptz not null default now()
);

create index if not exists idx_settings_audit_workspace on settings_audit_logs (workspace_id, changed_at desc);
