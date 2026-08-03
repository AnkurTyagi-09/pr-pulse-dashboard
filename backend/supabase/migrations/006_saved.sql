-- ============================================================================
-- 006_saved.sql
-- Saved: the central library. Every row references an original record —
-- nothing here duplicates content.
-- ============================================================================

create type saved_item_type as enum ('story', 'opportunity', 'pr_direction');

create table if not exists saved_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  project_id uuid references projects (id) on delete cascade,
  item_type saved_item_type not null,
  original_record_id uuid not null,
  status text not null,
  saved_at timestamptz not null default now(),
  notes text
);

create index if not exists idx_saved_items_workspace on saved_items (workspace_id);
create index if not exists idx_saved_items_user on saved_items (user_id);
create index if not exists idx_saved_items_project on saved_items (project_id);
create index if not exists idx_saved_items_type on saved_items (item_type);

-- Recommended statuses (enforced in application code, not a DB enum, since
-- valid values differ per item_type):
--   story        -> unread | reviewed | archived
--   opportunity  -> saved | developing | dismissed
--   pr_direction -> draft | ready | used | archived

-- ---------------------------------------------------------------------------
create table if not exists saved_item_tags (
  id uuid primary key default gen_random_uuid(),
  saved_item_id uuid not null references saved_items (id) on delete cascade,
  tag text not null,
  unique (saved_item_id, tag)
);

-- ---------------------------------------------------------------------------
create table if not exists saved_item_notes (
  id uuid primary key default gen_random_uuid(),
  saved_item_id uuid not null references saved_items (id) on delete cascade,
  user_id uuid not null references profiles (id),
  note text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
create table if not exists item_status_history (
  id uuid primary key default gen_random_uuid(),
  saved_item_id uuid not null references saved_items (id) on delete cascade,
  old_status text,
  new_status text not null,
  changed_by uuid references profiles (id),
  changed_at timestamptz not null default now()
);
