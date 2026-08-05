import { NextResponse } from 'next/server'
import { runFeedSync } from '@/jobs/feedSync'
import { runArticleMatching } from '@/jobs/matchArticles'

/**
 * GET /api/cron/feed-sync
 *
 * Triggered by Vercel Cron (see vercel.json) every 30 minutes. Protected by
 * CRON_SECRET so nobody else can trigger it by hitting the URL — Vercel
 * automatically sends this as a Bearer token on scheduled invocations.
 *
 * Runs steps 1-7 of the feed-processing workflow: collect due feeds ->
 * dedupe -> save articles -> score against active projects -> create
 * opportunities for strong matches.
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const syncResults = await runFeedSync()
    const matchResults = await runArticleMatching()

    // Keep this response small — cron-job.org (and similar schedulers) cap
    // response size and will mark the run "failed" if it's exceeded, even
    // though the sync itself already completed successfully by this point.
    // Full per-feed detail already lives in feed_sync_logs / article_matches,
    // so there's no need to echo it back here.
    return NextResponse.json({
      ok: true,
      feedsSynced: syncResults.length,
      feedsFailed: syncResults.filter((r) => r.status === 'failed').length,
      newItems: syncResults.reduce((sum, r) => sum + r.newItems, 0),
      ...matchResults,
    })
  } catch (err) {
    console.error('Cron feed-sync failed:', err)
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 })
  }
}