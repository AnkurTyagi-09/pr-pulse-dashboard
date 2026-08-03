// Hand-written types mirroring supabase/migrations/*.sql.
// If you add the Supabase CLI locally, prefer generating these with
// `supabase gen types typescript` and replacing this file.

export type WorkspaceRole = 'owner' | 'admin' | 'member'
export type ProjectMonitoringStatus = 'setup_incomplete' | 'active' | 'paused' | 'archived'
export type ProjectEntityType = 'client' | 'competitor'
export type FeedSourceStatus = 'active' | 'paused' | 'error'
export type FeedSyncStatus = 'success' | 'failed'
export type ProcessingJobStatus = 'pending' | 'running' | 'completed' | 'failed'
export type OpportunityStatus = 'new' | 'saved' | 'developing' | 'dismissed'
export type FeedbackValue = 'relevant' | 'not_relevant'
export type PrDirectionStatus = 'draft' | 'ready' | 'used' | 'archived'
export type SavedItemType = 'story' | 'opportunity' | 'pr_direction'

export interface Profile {
  id: string
  email: string
  full_name: string | null
  avatar_url: string | null
  created_at: string
  updated_at: string
}

export interface Workspace {
  id: string
  name: string
  slug: string
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface WorkspaceMember {
  id: string
  workspace_id: string
  user_id: string
  role: WorkspaceRole
  created_at: string
}

export interface Project {
  id: string
  workspace_id: string
  name: string
  client_description: string | null
  sector: string | null
  geography: string | null
  product_names: string[]
  priority_publications: string[]
  monitoring_status: ProjectMonitoringStatus
  icon: string
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface ProjectKeyword {
  id: string
  project_id: string
  keyword: string
  weight: number
  created_at: string
}

export interface ProjectExclusion {
  id: string
  project_id: string
  keyword: string
  created_at: string
}

export interface ProjectEntity {
  id: string
  project_id: string
  name: string
  type: ProjectEntityType
  created_at: string
}

export interface ProjectSpokesperson {
  id: string
  project_id: string
  name: string
  title: string | null
  bio: string | null
  is_approved: boolean
  created_at: string
}

export interface ProjectProofPoint {
  id: string
  project_id: string
  content: string
  is_approved: boolean
  created_at: string
}

export interface FeedSource {
  id: string
  workspace_id: string
  url: string
  title: string | null
  category: string | null
  sync_frequency_minutes: number
  status: FeedSourceStatus
  last_fetched_at: string | null
  last_success_at: string | null
  consecutive_failures: number
  created_at: string
}

export interface ProjectSource {
  id: string
  project_id: string
  feed_source_id: string
  created_at: string
}

export interface Article {
  id: string
  feed_source_id: string
  headline: string
  excerpt: string | null
  publication: string | null
  author: string | null
  published_at: string | null
  original_url: string
  canonical_url: string
  created_at: string
}

export interface ArticleMatch {
  id: string
  article_id: string
  project_id: string
  matched_keywords: string[]
  matched_entities: string[]
  is_priority_publication: boolean
  relevance_score: number
  is_time_sensitive: boolean
  created_at: string
}

export interface Opportunity {
  id: string
  article_match_id: string
  project_id: string
  status: OpportunityStatus
  why_it_matters: string | null
  pr_opportunity_note: string | null
  created_at: string
  updated_at: string
}

export interface PrDirection {
  id: string
  opportunity_id: string
  project_id: string
  created_by: string | null
  status: PrDirectionStatus
  current_version_id: string | null
  created_at: string
  updated_at: string
}

export interface PrDirectionVersion {
  id: string
  pr_direction_id: string
  version_number: number
  content: {
    angle: string
    whyRelevantNow: string
    reactiveCommentary: string
    proactivePitch: string
    suggestedSpokesperson: string
    targetMedia: string[]
    talkingPoints: string[]
    supportingProofPoints: string[]
    sourceReferences: string[]
    claimsNeedingVerification: string[]
  }
  created_by: string | null
  created_at: string
}

export interface SavedItem {
  id: string
  workspace_id: string
  user_id: string
  project_id: string | null
  item_type: SavedItemType
  original_record_id: string
  status: string
  saved_at: string
  notes: string | null
}

export interface UserPreferences {
  id: string
  user_id: string
  default_dashboard_period: '24h' | '7d' | '30d' | 'qtd'
  timezone: string
  notification_prefs: Record<string, unknown>
  display_prefs: Record<string, unknown>
  updated_at: string
}

export interface ProjectMonitoringSettings {
  id: string
  project_id: string
  relevance_threshold: number
  monitoring_enabled: boolean
  auto_classification: boolean
  default_target_media: string[]
  updated_at: string
}

export interface WorkspaceSettings {
  id: string
  workspace_id: string
  feed_collection_frequency_minutes: number
  ai_usage_limit_per_week: number
  data_retention_days: number
  updated_at: string
}
