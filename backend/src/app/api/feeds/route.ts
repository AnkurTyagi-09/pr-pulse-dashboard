import { NextResponse } from 'next/server'
import { z } from 'zod'
import {
  createSupabaseServerClient,
  requireUser,
  withErrorHandling,
  ApiError,
} from '@/lib/auth'
import { discoverFeed } from '@/lib/feedDiscovery'
import { syncFeedSource } from '@/jobs/feedSync'
import { runArticleMatching } from '@/jobs/matchArticles'

/**
 * Transformers.js uses onnxruntime-node, so this route must run in the
 * Node.js runtime rather than the Edge runtime.
 */
export const runtime = 'nodejs'

const createSchema = z.object({
  workspaceId: z.string().uuid(),
  url: z.string().url(),
  title: z.string().trim().min(1).max(160).optional(),
  category: z.string().optional(),
  syncFrequencyMinutes: z.number().int().min(5).optional(),
})

/** GET /api/feeds?workspaceId=... — every feed this workspace has added. */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const { searchParams } = new URL(request.url)
    const workspaceId = searchParams.get('workspaceId')

    if (!workspaceId) {
      throw new ApiError(400, 'workspaceId is required')
    }

    const { data, error } = await supabase
      .from('feed_sources')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })

    if (error) throw error

    const feeds = data ?? []

    if (feeds.length === 0) {
      return NextResponse.json({ sources: [] })
    }

    // Feed/project links live in project_sources, not feed_sources.
    // Fetch them here so the frontend can show the real number of
    // projects connected to each RSS source instead of falling back to 0.
    const feedIds = feeds.map((feed) => feed.id)

    const { data: links, error: linksError } = await supabase
      .from('project_sources')
      .select('feed_source_id, project_id')
      .in('feed_source_id', feedIds)

    if (linksError) throw linksError

    const projectCountByFeed = new Map<string, number>()

    for (const link of links ?? []) {
      projectCountByFeed.set(
        link.feed_source_id,
        (projectCountByFeed.get(link.feed_source_id) ?? 0) + 1,
      )
    }

    const sources = feeds.map((feed) => ({
      ...feed,
      project_count: projectCountByFeed.get(feed.id) ?? 0,
    }))

    return NextResponse.json({ sources })
  })
}

/**
 * POST /api/feeds
 *
 * Accepts either a direct RSS/Atom feed URL OR a plain website URL (e.g.
 * https://economictimes.indiatimes.com/). The real feed is auto-discovered
 * via discoverFeed(), then saved, synced immediately, and matched.
 */
export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const body = createSchema.parse(await request.json())

    const discovered = await discoverFeed(body.url)

    if (!discovered) {
      throw new ApiError(
        422,
        'No RSS or Atom feed could be found for that URL.',
      )
    }

    // Always store the resolved feed URL, not the homepage the user typed —
    // otherwise scheduled syncs would keep failing the same way validation
    // used to.
    const feedUrl = discovered.feedUrl

    const { data: existing, error: existingError } = await supabase
      .from('feed_sources')
      .select('*')
      .eq('workspace_id', body.workspaceId)
      .eq('url', feedUrl)
      .maybeSingle()

    if (existingError) throw existingError

    if (existing) {
      return NextResponse.json({
        source: existing,
        alreadyExisted: true,
      })
    }

    const { data, error } = await supabase
      .from('feed_sources')
      .insert({
        workspace_id: body.workspaceId,
        url: feedUrl,
        title: body.title ?? discovered.title,
        category: body.category,
        sync_frequency_minutes: body.syncFrequencyMinutes ?? 60,
        status: 'active',
      })
      .select()
      .single()

    if (error) throw error

    /**
     * Best-effort immediate sync. The feed remains saved if this step fails,
     * allowing the normal scheduled sync process to retry it later.
     */
    let syncResult = null

    try {
      syncResult = await syncFeedSource(data)
      await runArticleMatching()
    } catch (error) {
      console.error('Immediate sync after adding feed failed:', error)
    }

    return NextResponse.json(
      {
        source: data,
        alreadyExisted: false,
        syncResult,
      },
      { status: 201 },
    )
  })
}