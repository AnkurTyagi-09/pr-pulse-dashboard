import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, withErrorHandling, ApiError } from '@/lib/auth'

/**
 * GET /api/matches?projectId=all|<uuid>&workspaceId=...&minScore=60&limit=25
 * Backs the Dashboard's Signal Feed and the "View all matches" page.
 */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const { searchParams } = new URL(request.url)
    const workspaceId = searchParams.get('workspaceId')
    const projectId = searchParams.get('projectId') ?? 'all'
    const minScore = Number(searchParams.get('minScore') ?? '60')
    const limit = Math.min(Number(searchParams.get('limit') ?? '25'), 100)

    if (!workspaceId) throw new ApiError(400, 'workspaceId is required')

    let query = supabase
      .from('article_matches')
      .select(
        'id, relevance_score, is_time_sensitive, matched_keywords, matched_entities, project_id, projects(name), articles(id, headline, excerpt, publication, published_at, original_url)',
      )
      .gte('relevance_score', minScore)
      .order('relevance_score', { ascending: false })
      .limit(limit)

    if (projectId !== 'all') {
      query = query.eq('project_id', projectId)
    } else {
      // Restrict to projects within this workspace.
      const { data: projects } = await supabase.from('projects').select('id').eq('workspace_id', workspaceId)
      query = query.in('project_id', (projects ?? []).map((p) => p.id))
    }

    const { data, error } = await query
    if (error) throw error

    return NextResponse.json({ matches: data })
  })
}
