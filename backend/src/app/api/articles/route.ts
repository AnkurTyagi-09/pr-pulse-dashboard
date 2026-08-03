import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, withErrorHandling, ApiError } from '@/lib/auth'

/**
 * GET /api/articles?workspaceId=...&limit=20
 *
 * Every article collected from a feed this workspace subscribes to
 * (via any project's project_sources), regardless of whether it matched
 * any project's keywords. This is what makes a newly-added feed with no
 * keyword hits yet still show something — the Signal Feed
 * (article_matches, from /api/dashboard or /api/matches) only shows
 * scored matches; this endpoint shows raw collection activity.
 */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const { searchParams } = new URL(request.url)
    const workspaceId = searchParams.get('workspaceId')
    const limit = Math.min(Number(searchParams.get('limit') ?? '20'), 100)
    if (!workspaceId) throw new ApiError(400, 'workspaceId is required')

    // Feeds this workspace owns, whether or not they're assigned to a
    // project yet — a freshly-added feed has no project_sources row until
    // the user assigns it, but its articles should still be visible.
    const { data: feeds, error: feedsError } = await supabase
      .from('feed_sources')
      .select('id')
      .eq('workspace_id', workspaceId)

    if (feedsError) throw feedsError
    const feedIds = (feeds ?? []).map((f) => f.id)

    if (feedIds.length === 0) {
      return NextResponse.json({ articles: [] })
    }

    const { data, error } = await supabase
      .from('articles')
      .select('id, headline, excerpt, publication, author, published_at, original_url, feed_source_id, created_at')
      .in('feed_source_id', feedIds)
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(limit)

    if (error) throw error
    return NextResponse.json({ articles: data })
  })
}
