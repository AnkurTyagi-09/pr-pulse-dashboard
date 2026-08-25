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
  timeout: 8000,
})

export type FeedSyncResult = {
  feedSourceId: string
  status: 'success' | 'failed'
  itemsFound: number
  newItems: number
  errorMessage?: string
}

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
    const items = (parsed.items ?? []).filter((item) => item.link ?? item.guid)
    itemsFound = items.length

    // IMPORTANT PERFORMANCE FIX:
    // Check what already exists BEFORE creating embeddings. Previously every
    // article was embedded on every sync, even when it was already in the DB.
    const canonicalUrls = Array.from(
      new Set(items.map((item) => item.link ?? item.guid).filter((url): url is string => Boolean(url))),
    )

    let existingUrls = new Set<string>()

    if (canonicalUrls.length > 0) {
      const { data: existingArticles, error: existingError } = await supabase
        .from('articles')
        .select('canonical_url')
        .in('canonical_url', canonicalUrls)

      if (existingError) throw existingError
      existingUrls = new Set((existingArticles ?? []).map((article) => article.canonical_url))
    }

    const newItems = items.filter((item) => {
      const canonicalUrl = item.link ?? item.guid
      return canonicalUrl && !existingUrls.has(canonicalUrl)
    })

    // Prepare only genuinely new articles.
    const rows = []

    for (const item of newItems) {
      const canonicalUrl = item.link ?? item.guid
      if (!canonicalUrl) continue

      const headline = item.title ?? '(untitled)'
      const excerpt = item.contentSnippet ?? item.content ?? ''
      const embedding = await embedText(`${headline} ${excerpt}`)

      rows.push({
        feed_source_id: feed.id,
        headline,
        excerpt: excerpt || null,
        publication: parsed.title ?? feed.title ?? null,
        author: item.creator ?? item.author ?? null,
        published_at: item.isoDate ?? null,
        original_url: item.link ?? canonicalUrl,
        canonical_url: canonicalUrl,
        embedding: toPgVector(embedding),
      })
    }

    // One DB write instead of one upsert request per article.
    if (rows.length > 0) {
      const { error: insertError, data: inserted } = await supabase
        .from('articles')
        .upsert(rows, { onConflict: 'canonical_url', ignoreDuplicates: true })
        .select('id')

      if (insertError) throw insertError
      newItemCount = inserted?.length ?? 0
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

  return {
    feedSourceId: feed.id,
    status,
    itemsFound,
    newItems: newItemCount,
    errorMessage: errorMessage ?? undefined,
  }
}

export async function runFeedSync() {
  const supabase = createSupabaseAdminClient()

  const { data: dueFeeds, error } = await supabase
    .from('feed_sources')
    .select('*')
    .eq('status', 'active')
    .or(
      `last_fetched_at.is.null,last_fetched_at.lt.${new Date(
        Date.now() - 5 * 60 * 1000,
      ).toISOString()}`,
    )

  if (error) throw error

  const results: FeedSyncResult[] = []

  for (const feed of dueFeeds ?? []) {
    if (feed.last_fetched_at) {
      const minutesSinceLastFetch = (Date.now() - new Date(feed.last_fetched_at).getTime()) / 60000
      if (minutesSinceLastFetch < feed.sync_frequency_minutes) continue
    }

    results.push(await syncFeedSource(feed, supabase))
  }

  return results
}