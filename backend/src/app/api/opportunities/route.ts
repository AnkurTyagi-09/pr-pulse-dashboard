import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, withErrorHandling, ApiError } from '@/lib/auth'

/** GET /api/opportunities?projectId=... — opportunities for a project (or its full pipeline). */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const { searchParams } = new URL(request.url)
    const projectId = searchParams.get('projectId')
    const status = searchParams.get('status') // optional: new | saved | developing | dismissed
    if (!projectId) throw new ApiError(400, 'projectId is required')

    let query = supabase
      .from('opportunities')
      .select(
        'id, status, why_it_matters, pr_opportunity_note, created_at, article_matches(relevance_score, matched_keywords, articles(headline, excerpt, publication, original_url, published_at))',
      )
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })

    if (status) query = query.eq('status', status)

    const { data, error } = await query
    if (error) throw error

    return NextResponse.json({ opportunities: data })
  })
}
