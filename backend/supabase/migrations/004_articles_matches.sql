-- ============================================================================
-- 004_articles_matches.sql
-- Articles collected from feeds, their project matches, and PR opportunities
-- ============================================================================

create type opportunity_status as enum ('new', 'saved', 'developing', 'dismissed');
create type feedback_value as enum ('relevant', 'not_relevant');

-- ---------------------------------------------------------------------------
-- Raw collected story. We store only metadata + a link back to the
-- publisher — never the full article body.
create table if not exists articles (
  id uuid primary key default gen_random_uuid(),
  feed_source_id uuid not null references feed_sources (id) on delete cascade,
  headline text not null,
  excerpt text,
  publication text,
  author text,
  published_at timestamptz,
  original_url text not null,
  canonical_url text not null,
  created_at timestamptz not null default now(),
  unique (canonical_url)
);

create index if not exists idx_articles_feed_source on articles (feed_source_id);
create index if not exists idx_articles_published_at on articles (published_at desc);

-- ---------------------------------------------------------------------------
-- The result of testing one article against one project's keywords/entities.
create table if not exists article_matches (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references articles (id) on delete cascade,
  project_id uuid not null references projects (id) on delete cascade,
  matched_keywords text[] not null default '{}',
  matched_entities text[] not null default '{}',
  is_priority_publication boolean not null default false,
  relevance_score int not null,
  is_time_sensitive boolean not null default false,
  created_at timestamptz not null default now(),
  unique (article_id, project_id)
);

create index if not exists idx_article_matches_project on article_matches (project_id, relevance_score desc);
create index if not exists idx_article_matches_article on article_matches (article_id);

-- ---------------------------------------------------------------------------
-- Matches that cross the "PR opportunity" relevance threshold (>= 85, see
-- src/lib/scoring.ts) get promoted into an opportunity record.
create table if not exists opportunities (
  id uuid primary key default gen_random_uuid(),
  article_match_id uuid not null references article_matches (id) on delete cascade,
  project_id uuid not null references projects (id) on delete cascade,
  status opportunity_status not null default 'new',
  why_it_matters text,
  pr_opportunity_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (article_match_id)
);

create index if not exists idx_opportunities_project on opportunities (project_id, status);

-- ---------------------------------------------------------------------------
create table if not exists opportunity_feedback (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references opportunities (id) on delete cascade,
  user_id uuid not null references profiles (id),
  feedback feedback_value not null,
  created_at timestamptz not null default now(),
  unique (opportunity_id, user_id)
);
