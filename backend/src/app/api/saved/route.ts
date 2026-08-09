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
      // Resolve pr_direction previews via each direction's *current* version
      // (current_version_id), not by an unordered scan of all of that
      // direction's versions. Fetching by pr_direction_id alone is
      // non-deterministic once a direction has more than one version (e.g.
      // after a regenerate) — whichever row Postgres happens to return last
      // wins the Map, which isn't necessarily the current one. Joining
      // through current_version_id is always correct and matches what that
      // column exists for.
      directionIds.length
        ? supabase
            .from('pr_directions')
            .select('id, pr_direction_versions!pr_directions_current_version_id_fkey(content)')
            .in('id', directionIds)
        : { data: [] },
      storyIds.length
        ? supabase.from('article_matches').select('id, articles(headline, excerpt, publication)').in('id', storyIds)
        : { data: [] },
    ])

    const opportunityMap = new Map((opportunities.data ?? []).map((o: any) => [o.id, o]))
    const directionMap = new Map(
      (directions.data ?? []).map((d: any) => [
        d.id,
        Array.isArray(d.pr_direction_versions) ? d.pr_direction_versions[0] : d.pr_direction_versions,
      ]),
    )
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