import { NextResponse } from 'next/server'
import {
  createSupabaseServerClient,
  requireUser,
  withErrorHandling,
  ApiError,
} from '@/lib/auth'

/**
 * GET /api/matches
 *
 * For one project:
 * - If minScore is provided, use it.
 * - Otherwise use project_monitoring_settings.relevance_threshold.
 *
 * Creative Lab should call this route WITHOUT minScore so the user's
 * Relevance filter controls what is shown.
 */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const { searchParams } = new URL(request.url)

    const workspaceId = searchParams.get('workspaceId')
    const projectId = searchParams.get('projectId') ?? 'all'
    const explicitMinScore = searchParams.get('minScore')

    const rawLimit = Number(searchParams.get('limit') ?? '25')
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 100)
      : 25

    if (!workspaceId) {
      throw new ApiError(400, 'workspaceId is required')
    }

    if (projectId !== 'all') {
      const { data: project, error: projectError } = await supabase
        .from('projects')
        .select('id, workspace_id, monitoring_status')
        .eq('id', projectId)
        .eq('workspace_id', workspaceId)
        .maybeSingle()

      if (projectError) throw projectError

      if (!project) {
        throw new ApiError(404, 'Project not found in this workspace')
      }

      const {
        data: monitoringSettings,
        error: monitoringError,
      } = await supabase
        .from('project_monitoring_settings')
        .select(`
          relevance_threshold,
          monitoring_enabled,
          auto_classification
        `)
        .eq('project_id', projectId)
        .maybeSingle()

      if (monitoringError) throw monitoringError

      if (monitoringSettings?.monitoring_enabled === false) {
        return NextResponse.json({
          matches: [],
          relevanceThreshold:
            monitoringSettings.relevance_threshold ?? 60,
          monitoringEnabled: false,
        })
      }

      let minScore =
        monitoringSettings?.relevance_threshold ?? 60

      if (explicitMinScore !== null) {
        const parsed = Number(explicitMinScore)

        if (Number.isFinite(parsed)) {
          minScore = Math.min(Math.max(parsed, 0), 100)
        }
      }

      const { data: matches, error: matchesError } = await supabase
        .from('article_matches')
        .select(`
          id,
          project_id,
          relevance_score,
          matched_keywords,
          matched_entities,
          is_priority_publication,
          is_time_sensitive,
          created_at,
          articles(
            id,
            headline,
            excerpt,
            publication,
            original_url,
            published_at
          )
        `)
        .eq('project_id', projectId)
        .gte('relevance_score', minScore)
        .order('relevance_score', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(limit)

      if (matchesError) throw matchesError

      return NextResponse.json({
        matches: matches ?? [],
        relevanceThreshold: minScore,
        monitoringEnabled: true,
      })
    }

    const {
      data: workspaceProjects,
      error: workspaceProjectsError,
    } = await supabase
      .from('projects')
      .select('id')
      .eq('workspace_id', workspaceId)

    if (workspaceProjectsError) throw workspaceProjectsError

    const projectIds = (workspaceProjects ?? []).map(
      (project) => project.id,
    )

    if (!projectIds.length) {
      return NextResponse.json({
        matches: [],
      })
    }

    let minScore = 60

    if (explicitMinScore !== null) {
      const parsed = Number(explicitMinScore)

      if (Number.isFinite(parsed)) {
        minScore = Math.min(Math.max(parsed, 0), 100)
      }
    }

    const { data: matches, error: matchesError } = await supabase
      .from('article_matches')
      .select(`
        id,
        project_id,
        relevance_score,
        matched_keywords,
        matched_entities,
        is_priority_publication,
        is_time_sensitive,
        created_at,
        projects(
          id,
          name
        ),
        articles(
          id,
          headline,
          excerpt,
          publication,
          original_url,
          published_at
        )
      `)
      .in('project_id', projectIds)
      .gte('relevance_score', minScore)
      .order('relevance_score', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit)

    if (matchesError) throw matchesError

    return NextResponse.json({
      matches: matches ?? [],
      relevanceThreshold: minScore,
    })
  })
}
