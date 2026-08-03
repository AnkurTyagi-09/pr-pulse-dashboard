import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, withErrorHandling, ApiError } from '@/lib/auth'

const PERIOD_TO_HOURS: Record<string, number> = {
  '24h': 24,
  '7d': 24 * 7,
  '30d': 24 * 30,
  qtd: 24 * 92,
}

/**
 * GET /api/dashboard?workspaceId=...&projectId=all|<uuid>&period=24h|7d|30d|qtd
 *
 * The Dashboard page must not maintain its own copies of data — every
 * number here is computed live from projects / article_matches /
 * opportunities / saved_items / ai_usage.
 */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)

    const { searchParams } = new URL(request.url)
    const workspaceId = searchParams.get('workspaceId')
    const projectId = searchParams.get('projectId') ?? 'all'
    const period = searchParams.get('period') ?? '7d'

    if (!workspaceId) throw new ApiError(400, 'workspaceId is required')

    const sinceIso = new Date(Date.now() - (PERIOD_TO_HOURS[period] ?? PERIOD_TO_HOURS['7d']) * 60 * 60 * 1000).toISOString()

    // Resolve which project ids are in scope (RLS still enforces workspace access).
    let projectIds: string[]
    if (projectId === 'all') {
      const { data: projects, error } = await supabase.from('projects').select('id').eq('workspace_id', workspaceId)
      if (error) throw error
      projectIds = projects.map((p) => p.id)
    } else {
      projectIds = [projectId]
    }

    if (projectIds.length === 0) {
      const { data: feeds } = await supabase.from('feed_sources').select('id').eq('workspace_id', workspaceId)
      const feedIds = (feeds ?? []).map((f) => f.id)
      const { data: recentArticles } = feedIds.length
        ? await supabase
            .from('articles')
            .select('id, headline, excerpt, publication, published_at, original_url, feed_source_id')
            .in('feed_source_id', feedIds)
            .order('published_at', { ascending: false, nullsFirst: false })
            .limit(20)
        : { data: [] }

      return NextResponse.json({
        newStories: 0,
        relevantMatches: 0,
        prOpportunities: 0,
        savedCount: 0,
        signalFeed: [],
        recentArticles: recentArticles ?? [],
        monitoringStatus: 'no_projects',
        aiAllowance: null,
      })
    }

    const [newArticlesRes, matchesRes, opportunitiesRes, savedRes, aiUsageRes, workspaceSettingsRes, recentArticlesRes] =
      await Promise.all([
        supabase
          .from('article_matches')
          .select('id', { count: 'exact', head: true })
          .in('project_id', projectIds)
          .gte('created_at', sinceIso),

        supabase
          .from('article_matches')
          .select(
            'id, relevance_score, is_time_sensitive, matched_keywords, project_id, projects(name), opportunities(id, status), articles(headline, excerpt, publication, published_at, original_url)',
          )
          .in('project_id', projectIds)
          .gte('created_at', sinceIso)
          .gte('relevance_score', 60)
          .order('relevance_score', { ascending: false })
          .limit(25),

        supabase
          .from('opportunities')
          .select('id', { count: 'exact', head: true })
          .in('project_id', projectIds)
          .gte('created_at', sinceIso),

        supabase
          .from('saved_items')
          .select('id', { count: 'exact', head: true })
          .eq('workspace_id', workspaceId)
          .gte('saved_at', sinceIso),

        supabase
          .from('ai_usage')
          .select('generations_count')
          .eq('workspace_id', workspaceId)
          .eq('user_id', user.id)
          .order('week_start', { ascending: false })
          .limit(1)
          .maybeSingle(),

        supabase.from('workspace_settings').select('ai_usage_limit_per_week').eq('workspace_id', workspaceId).maybeSingle(),

        // Every article collected from the feeds in scope, regardless of
        // whether it matched a project's keywords — so a feed with no
        // keyword hits yet still shows something on the Dashboard instead
        // of looking dead. Scoped to the selected project's feeds when one
        // is chosen, or every feed in the workspace when viewing "all".
        (projectId === 'all'
          ? supabase.from('feed_sources').select('id').eq('workspace_id', workspaceId)
          : supabase.from('project_sources').select('feed_source_id').eq('project_id', projectId)
        ).then(async ({ data: rows }) => {
          const feedIds = (rows ?? []).map((r: any) => r.id ?? r.feed_source_id)
          if (feedIds.length === 0) return { data: [] as any[] }
          return supabase
            .from('articles')
            .select('id, headline, excerpt, publication, published_at, original_url, feed_source_id')
            .in('feed_source_id', feedIds)
            .order('published_at', { ascending: false, nullsFirst: false })
            .limit(20)
        }),
      ])

    if (matchesRes.error) throw matchesRes.error

    const relevantMatches = (matchesRes.data ?? []).filter((m) => m.relevance_score >= 60).length
    const prOpportunitiesFromScore = (matchesRes.data ?? []).filter((m) => m.relevance_score >= 85).length

    const usedGenerations = aiUsageRes.data?.generations_count ?? 0
    const weeklyLimit = workspaceSettingsRes.data?.ai_usage_limit_per_week ?? 50

    return NextResponse.json({
      newStories: newArticlesRes.count ?? 0,
      relevantMatches,
      prOpportunities: opportunitiesRes.count ?? prOpportunitiesFromScore,
      savedCount: savedRes.count ?? 0,
      signalFeed: matchesRes.data,
      recentArticles: recentArticlesRes.data ?? [],
      monitoringStatus: 'active',
      aiAllowance: {
        used: usedGenerations,
        limit: weeklyLimit,
        remaining: Math.max(0, weeklyLimit - usedGenerations),
      },
    })
  })
}
