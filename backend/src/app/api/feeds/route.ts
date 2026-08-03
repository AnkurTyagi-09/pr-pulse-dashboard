import { NextResponse } from 'next/server'
import { z } from 'zod'
import Parser from 'rss-parser'
import { createSupabaseServerClient, requireUser, withErrorHandling, ApiError } from '@/lib/auth'
import { syncFeedSource } from '@/jobs/feedSync'
import { runArticleMatching } from '@/jobs/matchArticles'

const createSchema = z.object({
  workspaceId: z.string().uuid(),
  url: z.string().url(),
  category: z.string().optional(),
  syncFrequencyMinutes: z.number().int().min(5).optional(),
})

/** GET /api/feeds?workspaceId=... — every feed this workspace has ever added. */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const { searchParams } = new URL(request.url)
    const workspaceId = searchParams.get('workspaceId')
    if (!workspaceId) throw new ApiError(400, 'workspaceId is required')

    const { data, error } = await supabase
      .from('feed_sources')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })

    if (error) throw error
    return NextResponse.json({ sources: data })
  })
}

/**
 * POST /api/feeds — validates the URL is a real RSS/Atom feed, saves it,
 * then immediately syncs it (fetches its current items) and runs article
 * matching before responding — so the feed's stories show up right away
 * instead of waiting for the next cron tick (up to 30 min later).
 *
 * If it's already been added to this workspace, returns the existing row
 * instead of erroring (a feed is stored once and shared across projects
 * via /api/projects/:id/sources).
 */
export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const body = createSchema.parse(await request.json())

    const { data: existing } = await supabase
      .from('feed_sources')
      .select('*')
      .eq('workspace_id', body.workspaceId)
      .eq('url', body.url)
      .maybeSingle()

    if (existing) {
      return NextResponse.json({ source: existing, alreadyExisted: true })
    }

    const parser = new Parser()
    let feedTitle: string | null = null
    try {
      const feed = await parser.parseURL(body.url)
      feedTitle = feed.title ?? null
    } catch {
      throw new ApiError(422, 'That URL does not look like a valid RSS or Atom feed.')
    }

    const { data, error } = await supabase
      .from('feed_sources')
      .insert({
        workspace_id: body.workspaceId,
        url: body.url,
        title: feedTitle,
        category: body.category,
        sync_frequency_minutes: body.syncFrequencyMinutes ?? 60,
        status: 'active',
      })
      .select()
      .single()

    if (error) throw error

    // Sync immediately rather than waiting for the next cron tick, so the
    // person adding this feed sees results right away. Best-effort — if
    // this fails, the feed still exists and the regular cron will retry it.
    let syncResult = null
    try {
      syncResult = await syncFeedSource(data)
      await runArticleMatching()
    } catch (err) {
      console.error('Immediate sync after adding feed failed:', err)
    }

    return NextResponse.json({ source: data, alreadyExisted: false, syncResult }, { status: 201 })
  })
}
