import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling, ApiError } from '@/lib/auth'

const createSchema = z.object({
  workspaceId: z.string().uuid(),
  projectId: z.string().uuid().optional(),
  itemType: z.enum(['story', 'opportunity', 'pr_direction']),
  originalRecordId: z.string().uuid(),
  status: z.string(),
  notes: z.string().optional(),
})

/**
 * GET /api/saved?workspaceId=...&itemType=story|opportunity|pr_direction
 * Backs the Saved page's filter tabs (All / Stories / Opportunities / PR Directions).
 *
 * Each row only stores a reference (original_record_id) per the spec's
 * "reference the original record instead of duplicating its content" rule,
 * so this handler enriches each item with a small preview of that
 * underlying record for display.
 */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const { searchParams } = new URL(request.url)
    const workspaceId = searchParams.get('workspaceId')
    const itemType = searchParams.get('itemType')
    if (!workspaceId) throw new ApiError(400, 'workspaceId is required')

    let query = supabase
      .from('saved_items')
      .select('*, saved_item_tags(tag)')
      .eq('workspace_id', workspaceId)
      .order('saved_at', { ascending: false })

    if (itemType) query = query.eq('item_type', itemType)

    const { data: items, error } = await query
    if (error) throw error

    const opportunityIds = (items ?? []).filter((i) => i.item_type === 'opportunity').map((i) => i.original_record_id)
    const directionIds = (items ?? []).filter((i) => i.item_type === 'pr_direction').map((i) => i.original_record_id)
    const storyIds = (items ?? []).filter((i) => i.item_type === 'story').map((i) => i.original_record_id)

    const [opportunities, directions, storyMatches] = await Promise.all([
      opportunityIds.length
        ? supabase
            .from('opportunities')
            .select('id, article_matches(articles(headline, excerpt, publication))')
            .in('id', opportunityIds)
        : { data: [] },
      // Deliberately NOT joining through pr_directions.current_version_id —
      // that column can be null (e.g. if the update that sets it after
      // insert fails for any reason), which would silently break every
      // preview. Instead, fetch every version for these directions ordered
      // newest-first; the reduce below keeps only the first (i.e. latest)
      // version seen per direction. This only ever depends on
      // pr_direction_versions rows existing, which they always do once
      // generation succeeds.
      directionIds.length
        ? supabase
            .from('pr_direction_versions')
            .select('pr_direction_id, content, version_number')
            .in('pr_direction_id', directionIds)
            .order('version_number', { ascending: false })
        : { data: [] },
      storyIds.length
        ? supabase.from('article_matches').select('id, articles(headline, excerpt, publication)').in('id', storyIds)
        : { data: [] },
    ])

    const opportunityMap = new Map((opportunities.data ?? []).map((o: any) => [o.id, o]))
    const directionMap = new Map<string, any>()
    for (const d of directions.data ?? []) {
      // First row wins per pr_direction_id — since results are ordered by
      // version_number descending, that's always the latest version.
      if (!directionMap.has((d as any).pr_direction_id)) {
        directionMap.set((d as any).pr_direction_id, d)
      }
    }
    const storyMatchMap = new Map((storyMatches.data ?? []).map((m: any) => [m.id, m]))

    const enriched = (items ?? []).map((item) => {
      let preview: { title: string; description: string | null } | null = null

      if (item.item_type === 'opportunity') {
        const opp = opportunityMap.get(item.original_record_id)
        const article = Array.isArray(opp?.article_matches) ? opp.article_matches[0]?.articles : opp?.article_matches?.articles
        preview = article ? { title: article.headline, description: article.excerpt } : null
      } else if (item.item_type === 'pr_direction') {
        const version = directionMap.get(item.original_record_id)
        preview = version ? { title: version.content?.angle ?? 'PR Direction', description: version.content?.whyRelevantNow } : null
      } else if (item.item_type === 'story') {
        const match = storyMatchMap.get(item.original_record_id)
        const article = Array.isArray(match?.articles) ? match.articles[0] : match?.articles
        preview = article ? { title: article.headline, description: article.excerpt } : null
      }

      return { ...item, preview }
    })

    return NextResponse.json({ savedItems: enriched })
  })
}

/**
 * POST /api/saved — bookmark a story/opportunity/pr_direction directly
 * (the dedicated /api/opportunities/:id/save route does this automatically
 * for opportunities; use this one for saving a raw story from the Signal
 * Feed, or a PR direction from Creative Lab).
 */
export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)
    const body = createSchema.parse(await request.json())

    const { data, error } = await supabase
      .from('saved_items')
      .insert({
        workspace_id: body.workspaceId,
        user_id: user.id,
        project_id: body.projectId,
        item_type: body.itemType,
        original_record_id: body.originalRecordId,
        status: body.status,
        notes: body.notes,
      })
      .select()
      .single()

    if (error) throw error
    return NextResponse.json({ savedItem: data }, { status: 201 })
  })
}