-- ============================================================================
-- 008_rls.sql
-- Row Level Security. Every sensitive table is scoped to workspace_id
-- (directly or via a join through projects/opportunities/etc.), so one
-- workspace can never see another's projects, sources, or output.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Helper: is the current user a member of this workspace?
create or replace function is_workspace_member(target_workspace_id uuid)
returns boolean as $$
  select exists (
    select 1 from workspace_members
    where workspace_id = target_workspace_id
      and user_id = auth.uid()
  );
$$ language sql security definer stable;

-- Helper: is the current user a member of the workspace that owns this project?
create or replace function can_access_project(target_project_id uuid)
returns boolean as $$
  select exists (
    select 1 from projects p
    where p.id = target_project_id
      and is_workspace_member(p.workspace_id)
  );
$$ language sql security definer stable;

-- Helper: workspace role of the current user ('owner' | 'admin' | 'member' | null)
create or replace function current_workspace_role(target_workspace_id uuid)
returns workspace_role as $$
  select role from workspace_members
  where workspace_id = target_workspace_id
    and user_id = auth.uid()
  limit 1;
$$ language sql security definer stable;

-- ============================================================================
-- profiles / workspaces / workspace_members
-- ============================================================================
alter table profiles enable row level security;
create policy "profiles: read own" on profiles for select using (id = auth.uid());
create policy "profiles: update own" on profiles for update using (id = auth.uid());

alter table workspaces enable row level security;
create policy "workspaces: members can read" on workspaces
  for select using (is_workspace_member(id));
create policy "workspaces: owners/admins can update" on workspaces
  for update using (current_workspace_role(id) in ('owner', 'admin'));

alter table workspace_members enable row level security;
create policy "workspace_members: members can read roster" on workspace_members
  for select using (is_workspace_member(workspace_id));
create policy "workspace_members: owners/admins manage" on workspace_members
  for all using (current_workspace_role(workspace_id) in ('owner', 'admin'));

-- ============================================================================
-- projects + project-scoped tables
-- ============================================================================
alter table projects enable row level security;
create policy "projects: workspace members can read" on projects
  for select using (is_workspace_member(workspace_id));
create policy "projects: workspace members can write" on projects
  for all using (is_workspace_member(workspace_id));

do $$
declare
  t text;
begin
  foreach t in array array[
    'project_members', 'project_keywords', 'project_exclusions',
    'project_entities', 'project_spokespersons', 'project_proof_points',
    'project_claims_to_avoid', 'project_monitoring_settings'
  ]
  loop
    execute format('alter table %I enable row level security;', t);
    execute format(
      'create policy "%1$s: access via project" on %1$s for all using (can_access_project(project_id));',
      t
    );
  end loop;
end $$;

-- ============================================================================
-- feeds
-- ============================================================================
alter table feed_sources enable row level security;
create policy "feed_sources: workspace members" on feed_sources
  for all using (is_workspace_member(workspace_id));

alter table project_sources enable row level security;
create policy "project_sources: access via project" on project_sources
  for all using (can_access_project(project_id));

alter table feed_sync_logs enable row level security;
create policy "feed_sync_logs: via feed's workspace" on feed_sync_logs
  for select using (
    exists (
      select 1 from feed_sources fs
      where fs.id = feed_sync_logs.feed_source_id
        and is_workspace_member(fs.workspace_id)
    )
  );

-- processing_jobs is service-role only (background workers) — no public RLS policy.
alter table processing_jobs enable row level security;

-- ============================================================================
-- articles / matches / opportunities
-- ============================================================================
-- Articles aren't workspace-owned directly (a feed can be shared), but you
-- can only read one if you can see a match for it in one of your projects,
-- OR you belong to the workspace that owns the source feed.
alter table articles enable row level security;
create policy "articles: via owning feed workspace" on articles
  for select using (
    exists (
      select 1 from feed_sources fs
      where fs.id = articles.feed_source_id
        and is_workspace_member(fs.workspace_id)
    )
  );

alter table article_matches enable row level security;
create policy "article_matches: access via project" on article_matches
  for all using (can_access_project(project_id));

alter table opportunities enable row level security;
create policy "opportunities: access via project" on opportunities
  for all using (can_access_project(project_id));

alter table opportunity_feedback enable row level security;
create policy "opportunity_feedback: access via opportunity's project" on opportunity_feedback
  for all using (
    exists (
      select 1 from opportunities o
      where o.id = opportunity_feedback.opportunity_id
        and can_access_project(o.project_id)
    )
  );

-- ============================================================================
-- Creative Lab
-- ============================================================================
alter table pr_directions enable row level security;
create policy "pr_directions: access via project" on pr_directions
  for all using (can_access_project(project_id));

alter table pr_direction_versions enable row level security;
create policy "pr_direction_versions: via direction's project" on pr_direction_versions
  for all using (
    exists (
      select 1 from pr_directions d
      where d.id = pr_direction_versions.pr_direction_id
        and can_access_project(d.project_id)
    )
  );

alter table generation_sources enable row level security;
create policy "generation_sources: via version's project" on generation_sources
  for all using (
    exists (
      select 1 from pr_direction_versions v
      join pr_directions d on d.id = v.pr_direction_id
      where v.id = generation_sources.pr_direction_version_id
        and can_access_project(d.project_id)
    )
  );

alter table ai_usage enable row level security;
create policy "ai_usage: workspace members can read" on ai_usage
  for select using (is_workspace_member(workspace_id));

alter table user_feedback enable row level security;
create policy "user_feedback: own feedback" on user_feedback
  for all using (user_id = auth.uid());

-- ============================================================================
-- Saved
-- ============================================================================
alter table saved_items enable row level security;
create policy "saved_items: workspace members" on saved_items
  for all using (is_workspace_member(workspace_id));

alter table saved_item_tags enable row level security;
create policy "saved_item_tags: via saved item's workspace" on saved_item_tags
  for all using (
    exists (
      select 1 from saved_items s
      where s.id = saved_item_tags.saved_item_id
        and is_workspace_member(s.workspace_id)
    )
  );

alter table saved_item_notes enable row level security;
create policy "saved_item_notes: via saved item's workspace" on saved_item_notes
  for all using (
    exists (
      select 1 from saved_items s
      where s.id = saved_item_notes.saved_item_id
        and is_workspace_member(s.workspace_id)
    )
  );

alter table item_status_history enable row level security;
create policy "item_status_history: via saved item's workspace" on item_status_history
  for select using (
    exists (
      select 1 from saved_items s
      where s.id = item_status_history.saved_item_id
        and is_workspace_member(s.workspace_id)
    )
  );

-- ============================================================================
-- Settings
-- ============================================================================
alter table user_preferences enable row level security;
create policy "user_preferences: own row" on user_preferences
  for all using (user_id = auth.uid());

alter table workspace_settings enable row level security;
create policy "workspace_settings: members read, admins write" on workspace_settings
  for select using (is_workspace_member(workspace_id));
create policy "workspace_settings: admins update" on workspace_settings
  for all using (current_workspace_role(workspace_id) in ('owner', 'admin'));

alter table subscription_limits enable row level security;
create policy "subscription_limits: workspace members can read" on subscription_limits
  for select using (is_workspace_member(workspace_id));

alter table settings_audit_logs enable row level security;
create policy "settings_audit_logs: workspace members can read" on settings_audit_logs
  for select using (is_workspace_member(workspace_id));
