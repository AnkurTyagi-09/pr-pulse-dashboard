import Parser from 'rss-parser'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { embedText, toPgVector } from '@/lib/embeddings'

const RSS_FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'application/rss+xml,application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
}

const parser = new Parser({
  headers: RSS_FETCH_HEADERS,
  timeout: 10000,
})

export type FeedSyncResult = { feedSourceId: string; status: 'success' | 'failed'; itemsFound: number; newItems: number; errorMessage?: string }

/**
 * Fetches ONE feed, saves any new articles, and logs the attempt. Shared by:
 *   - runFeedSync() below (the batch cron job)
 *   - POST /api/feeds (immediate sync right after a feed is added)
 *   - POST /api/feeds/:sourceId/sync (manual "sync now" from the UI)
 *
 * Always uses the admin client — articles has no INSERT policy for regular
 * users (see 008_rls.sql), since population is a system action, not a
 * direct user write, even when a user's own action triggered it.
 */
export async function syncFeedSource(
  feed: { id: string; url: string; title: string | null; consecutive_failures: number; status: string },
  supabase: SupabaseClient = createSupabaseAdminClient(),
): Promise<FeedSyncResult> {
  const startedAt = new Date().toISOString()
  let newItemCount = 0
  let itemsFound = 0
  let status: 'success' | 'failed' = 'success'
  let errorMessage: string | null = null

  try {
    const parsed = await parser.parseURL(feed.url)
    itemsFound = parsed.items?.length ?? 0

    for (const item of parsed.items ?? []) {
      const canonicalUrl = item.link ?? item.guid
      if (!canonicalUrl) continue

      // Computed once here, at insert time, and reused by matchArticles.ts
      // for every project it gets tested against — cheaper than
      // re-embedding the same article once per project per cron run.
      const headline = item.title ?? '(untitled)'
      const excerpt = item.contentSnippet ?? item.content ?? ''
      const embedding = await embedText(`${headline} ${excerpt}`)

      const { error: insertError, data: inserted } = await supabase
        .from('articles')
        .upsert(
          {
            feed_source_id: feed.id,
            headline,
            excerpt: excerpt || null,
            publication: parsed.title ?? feed.title ?? null,
            author: item.creator ?? item.author ?? null,
            published_at: item.isoDate ?? null,
            original_url: item.link ?? canonicalUrl,
            canonical_url: canonicalUrl,
            embedding: toPgVector(embedding),
          },
          { onConflict: 'canonical_url', ignoreDuplicates: true },
        )
        .select('id')

      if (!insertError && inserted && inserted.length > 0) newItemCount += 1
    }

    await supabase
      .from('feed_sources')
      .update({
        last_fetched_at: new Date().toISOString(),
        last_success_at: new Date().toISOString(),
        consecutive_failures: 0,
        status: 'active',
      })
      .eq('id', feed.id)
  } catch (err) {
    status = 'failed'
    errorMessage = err instanceof Error ? err.message : 'Unknown error'

    const failures = (feed.consecutive_failures ?? 0) + 1
    await supabase
      .from('feed_sources')
      .update({
        last_fetched_at: new Date().toISOString(),
        consecutive_failures: failures,
        // Mark as 'error' after 3 consecutive failures so the UI can
        // surface "needs attention" state.
        status: failures >= 3 ? 'error' : feed.status,
      })
      .eq('id', feed.id)
  }

  await supabase.from('feed_sync_logs').insert({
    feed_source_id: feed.id,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    status,
    items_found: itemsFound,
    new_items: newItemCount,
    error_message: errorMessage,
  })

  return { feedSourceId: feed.id, status, itemsFound, newItems: newItemCount, errorMessage: errorMessage ?? undefined }
}

/**
 * Steps 1-5 of the feed-processing workflow, for every feed that's due:
 *   1. Find feeds due for collection
 *   2-5. Fetch, validate, dedupe, save (via syncFeedSource above)
 *
 * Steps 6-7 (test against projects, surface matches) happen in
 * src/jobs/matchArticles.ts, called right after this from the cron route.
 */
export async function runFeedSync() {
  const supabase = createSupabaseAdminClient()

  const { data: dueFeeds, error } = await supabase
    .from('feed_sources')
    .select('*')
    .eq('status', 'active')
    .or(
      `last_fetched_at.is.null,last_fetched_at.lt.${new Date(
        Date.now() - 5 * 60 * 1000,
      ).toISOString()}`, // safety floor: never re-check more than once per 5 minutes
    )

  if (error) throw error

  const results: FeedSyncResult[] = []

  for (const feed of dueFeeds ?? []) {
    // Respect the feed's own configured frequency.
    if (feed.last_fetched_at) {
      const minutesSinceLastFetch = (Date.now() - new Date(feed.last_fetched_at).getTime()) / 60000
      if (minutesSinceLastFetch < feed.sync_frequency_minutes) continue
    }

    results.push(await syncFeedSource(feed, supabase))
  }

  return results
}