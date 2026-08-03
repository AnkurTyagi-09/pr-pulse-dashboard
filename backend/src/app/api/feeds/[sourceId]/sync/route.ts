import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, withErrorHandling, ApiError } from '@/lib/auth'
import { syncFeedSource } from '@/jobs/feedSync'
import { runArticleMatching } from '@/jobs/matchArticles'

type Params = { params: { sourceId: string } }

/**
 * POST /api/feeds/:sourceId/sync — the "Sync now" button in Feeds & Sources.
 * Fetches this one feed immediately (bypassing its normal polling
 * schedule) and runs matching right after, so new stories and any
 * resulting opportunities appear without waiting for the next cron tick.
 */
export async function POST(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    // Confirm the user can actually see this feed (RLS-scoped read) before
    // handing off to the admin client to do the actual sync work.
    const { data: feed, error } = await supabase
      .from('feed_sources')
      .select('id, url, title, consecutive_failures, status')
      .eq('id', params.sourceId)
      .maybeSingle()

    if (error) throw error
    if (!feed) throw new ApiError(404, 'Feed not found')

    const syncResult = await syncFeedSource(feed)
    const matchResult = await runArticleMatching()

    return NextResponse.json({ syncResult, matchResult })
  })
}
