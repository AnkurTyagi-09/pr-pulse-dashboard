import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

type Params = { params: { projectId: string } }

/**
 * GET /api/projects/:projectId/health
 *
 * Computes the status badges shown on the Projects grid:
 *   - "Setup incomplete"  -> no keywords yet, or no sources assigned
 *   - "Source attention"  -> at least one assigned source is in 'error' status
 *   - "Monitoring active" -> otherwise, when monitoring_enabled is true
 *   - "Paused"            -> monitoring_enabled is false
 */
export async function GET(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const [keywordsRes, sourcesRes, monitoringRes, todayMatchesRes, savedRes] = await Promise.all([
      supabase.from('project_keywords').select('id', { count: 'exact', head: true }).eq('project_id', params.projectId),
      supabase.from('project_sources').select('feed_sources(id, status, last_success_at)').eq('project_id', params.projectId),
      supabase.from('project_monitoring_settings').select('monitoring_enabled').eq('project_id', params.projectId).maybeSingle(),
      supabase
        .from('article_matches')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', params.projectId)
        .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()),
      supabase.from('saved_items').select('id', { count: 'exact', head: true }).eq('project_id', params.projectId),
    ])

    const sources = (sourcesRes.data ?? []).map((s: any) => s.feed_sources).filter(Boolean)
    const lastSuccessfulSync = sources
      .map((s) => s.last_success_at)
      .filter(Boolean)
      .sort()
      .at(-1) ?? null
    const activeSourceCount = sources.filter((s) => s.status === 'active').length
    const sourcesNeedingAttention = sources.filter((s) => s.status === 'error').length
    const hasKeywords = (keywordsRes.count ?? 0) > 0
    const hasSources = sources.length > 0
    const monitoringEnabled = monitoringRes.data?.monitoring_enabled ?? true

    let status: 'setup_incomplete' | 'source_attention' | 'active' | 'paused' = 'active'
    if (!hasKeywords || !hasSources) status = 'setup_incomplete'
    else if (sourcesNeedingAttention > 0) status = 'source_attention'
    else if (!monitoringEnabled) status = 'paused'

    return NextResponse.json({
      status,
      activeSourceCount,
      totalSourceCount: sources.length,
      sourcesNeedingAttention,
      matchesToday: todayMatchesRes.count ?? 0,
      savedOpportunities: savedRes.count ?? 0,
      lastSuccessfulSync,
    })
  })
}
