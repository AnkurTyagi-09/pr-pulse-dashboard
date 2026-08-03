import { NextResponse } from 'next/server'
import { z } from 'zod'
import Parser from 'rss-parser'
import {
  createSupabaseServerClient,
  requireUser,
  withErrorHandling,
  ApiError,
} from '@/lib/auth'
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

    return NextResponse.json({ sources: data })
  })
}

/**
 * POST /api/feeds
 *
 * Validates that the supplied URL is an RSS/Atom feed, saves it, immediately
 * syncs current items, and then runs article matching.
 */
export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const body = createSchema.parse(await request.json())

    const { data: existing, error: existingError } = await supabase
      .from('feed_sources')
      .select('*')
      .eq('workspace_id', body.workspaceId)
      .eq('url', body.url)
      .maybeSingle()

    if (existingError) throw existingError

    if (existing) {
      return NextResponse.json({
        source: existing,
        alreadyExisted: true,
      })
    }

    const parser = new Parser()
    let feedTitle: string | null = null

    try {
      const feed = await parser.parseURL(body.url)
      feedTitle = feed.title ?? null
    } catch {
      throw new ApiError(
        422,
        'That URL does not look like a valid RSS or Atom feed.',
      )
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